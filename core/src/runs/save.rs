//! Keeps a run: finds the report, puts each test in its file and notes what changed since the one before.

use super::place::{Places, line_in};
use super::report::{self, Outcome, Report};
use super::{FORMAT, FailedTest, NotLoaded, PRINTS, Run, Shelf, TestFile, written};
use crate::config;
use crate::detect::{Rules, Suite};
use crate::files;
use crate::kept;
use crate::language::say;
use crate::model::{Error, ProjectFile};
use crate::paths;
use crate::personal;
use crate::project::{Project, modified, with_slashes};
use crate::secrets;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Of a report. What doesn't fit is left out, and the run says that it is cut.
pub(super) const MAX_REPORT: u64 = 32 << 20;
/// Of each folder. The oldest goes when another comes.
const MAX_KEPT: usize = 100;
/// Of what is said about a test, in characters.
const MAX_MESSAGE: usize = 2_000;
const MAX_DETAIL: usize = 6_000;
/// Of an output that can't be read.
const MAX_UNREAD: usize = 20_000;
/// Of the files that changed: with more than these, a list says nothing.
const MAX_CHANGED: usize = 200;
/// How deep the tools leave their reports.
const MAX_DEPTH: usize = 10;

/// Where the report is.
pub enum Source<'a> {
    /// It is being written in the terminal.
    Input(&'a mut dyn Read),
    /// A file, or a folder with several.
    Path(&'a Path),
    /// Where each tool leaves it by itself.
    Left,
}

pub struct SavedRun {
    pub run: Run,
    /// Where it can be read.
    pub file: PathBuf,
    /// A file that changed after the tests ran. Then the report isn't about the code as it is now.
    pub older_than: Option<String>,
}

/// `here` is the folder of the project where the tests ran.
pub fn save(p: &Project, personal: &Path, here: &str, source: Source) -> Result<Vec<SavedRun>, Error> {
    let rules = Rules::load()?;
    let suites = rules.suites(p);
    let shelf = Shelf::of(p, personal);
    let places = Places::new(p, here);
    let keep = |text: &str, cut: bool, at: u64| {
        let run = read_run(p, &places, text, cut, at).ok_or_else(|| {
            Error::Tests(say!(
                "No se corrió ninguna prueba, así que no hay nada que guardar. Revisa qué pruebas se pidieron.",
                "No test ran, so there's nothing to save. Check which tests were asked for."
            ))
        })?;
        put_away(p, &shelf, &suites, here, run)
    };
    match source {
        Source::Input(input) => {
            let (text, cut) = read_some(input, MAX_REPORT).map_err(unreadable)?;
            Ok(vec![keep(&text, cut, now())?])
        }
        Source::Path(path) => {
            let found = if path.is_dir() { reports_in(&rules, path, &["*.xml".into()])? } else { vec![(path.to_path_buf(), 0)] };
            let (text, cut, at) = together(&found)?;
            Ok(vec![keep(&text, cut, at)?])
        }
        Source::Left => {
            let above = suite_above(&suites, here);
            let inside = suites.iter().filter(|s| above.is_none_or(|a| a.leaves.is_empty()) && paths::inside(&s.folder, here));
            let chosen: Vec<&Suite> = above.into_iter().chain(inside).filter(|s| !s.leaves.is_empty()).collect();
            if chosen.is_empty() {
                return Err(Error::Tests(how_to(above.map_or(&suites[..], std::slice::from_ref))));
            }
            let (runs, _) = shelf.runs();
            let mut saved = vec![];
            for s in &chosen {
                let last = runs.iter().rev().find(|k| k.run.folder == s.folder).map_or(0, |k| k.run.at);
                let found = left_after(p, &rules, s, last)?;
                if !found.is_empty() {
                    let (text, cut, at) = together(&found)?;
                    saved.push(keep(&text, cut, at)?);
                }
            }
            if saved.is_empty() {
                let how = how_to(&chosen.into_iter().cloned().collect::<Vec<_>>());
                return Err(Error::Tests(say!(
                    "No hay ningún reporte nuevo. Si acabas de correr las pruebas, puede que el código no haya compilado o que nada cambiara desde la última vez.\n{how}",
                    "There's no new report. If you have just run the tests, the code may not have compiled, or nothing changed since the last time.\n{how}"
                )));
            }
            Ok(saved)
        }
    }
}

fn put_away(p: &Project, shelf: &Shelf, suites: &[Suite], here: &str, run: Run) -> Result<SavedRun, Error> {
    let suite = suite_of(p, suites, &run, here);
    let folder = suite.map_or(here, |s| &s.folder);
    write(p, shelf, Run { folder: folder.into(), command: suite.map(|s| s.line.clone()), ..run }, suite, suites)
}

/// What a script that ran from `here` left: in the `files` that its tools were told, in the places where some leave it by
/// themselves, and in what it wrote. None of it may be understood, and then nothing is kept: what a script writes isn't of the app.
pub(super) fn after(p: &Project, personal: &Path, here: &str, since: u64, files: &[PathBuf], wrote: &[u8]) -> Result<Vec<SavedRun>, Error> {
    let rules = Rules::load()?;
    let suites = rules.suites(p);
    let shelf = Shelf::of(p, personal);
    let places = Places::new(p, here);
    let mut runs: Vec<(&str, Run)> = vec![];
    for file in files.iter().filter(|f| f.exists()) {
        let (text, cut, at) = together(&[(file.clone(), 0)])?;
        runs.extend(read_run(p, &places, &text, cut, at).map(|r| (here, r)));
    }
    let (kept, _) = shelf.runs();
    for s in suites.iter().filter(|s| !s.leaves.is_empty()) {
        let last = kept.iter().rev().find(|k| k.run.folder == s.folder).map_or(0, |k| k.run.at);
        let found = left_after(p, &rules, s, last.max(since))?;
        if !found.is_empty() {
            let (text, cut, at) = together(&found)?;
            runs.extend(read_run(p, &Places::new(p, &s.folder), &text, cut, at).map(|r| (s.folder.as_str(), r)));
        }
    }
    let (text, cut) = read_some(&mut &wrote[..], MAX_REPORT).map_err(unreadable)?;
    runs.extend(read_run(p, &places, &text, cut, now()).map(|r| (here, r)));
    runs.retain(|(_, r)| r.unread.is_none());
    // One may say what a password is, and another only repeat it.
    let all = runs.iter().flat_map(|(_, r)| r.said()).cloned().collect::<Vec<_>>().join("\n");
    let known = secrets::values(&format!("{}\n{all}", report::without_colors(&text)));
    let mut saved = vec![];
    for (here, mut run) in runs {
        run.said_mut().for_each(|t| *t = secrets::covered_with(t, &known).0);
        saved.push(put_away(p, &shelf, &suites, here, run)?);
    }
    Ok(saved)
}

/// `None` if no test ran.
fn read_run(p: &Project, places: &Places, text: &str, cut: bool, at: u64) -> Option<Run> {
    let mut report = report::read(text);
    report.cut |= cut;
    let run = Run { at, ..run_of(p, places, report) };
    (!run.files.is_empty() || !run.broken.is_empty() || run.unnamed > 0 || run.unread.is_some()).then_some(run)
}

/// The reports that a tool left after some moment. Some leave the ones of other days there too.
fn left_after(p: &Project, rules: &Rules, suite: &Suite, last: u64) -> Result<Vec<(PathBuf, u64)>, Error> {
    let mut found = reports_in(rules, &p.root().join(&suite.folder), &suite.leaves)?;
    found.retain(|(_, at)| *at > last);
    Ok(found)
}

/// What a tool left after the last run that is saved, as the run that it would be. Nothing is written.
pub(super) fn unsaved(p: &Project, rules: &Rules, shelf: &Shelf, suite: &Suite, suites: &[Suite], last: u64) -> Option<Run> {
    if suite.leaves.is_empty() {
        return None;
    }
    let found = left_after(p, rules, suite, last).ok().filter(|f| !f.is_empty())?;
    let (text, cut, at) = together(&found).ok()?;
    let run = read_run(p, &Places::new(p, &suite.folder), &text, cut, at)?;
    let changed = known(shelf, &suite.folder).is_some().then(|| {
        let after = changed_after(p, shelf, &suite.folder, Some(suite), suites, at);
        let mut all = changed_since(p, shelf, &suite.folder, Some(suite), suites).unwrap_or_default();
        all.retain(|f| !after.contains(f));
        all.truncate(MAX_CHANGED);
        all
    });
    Some(Run { folder: suite.folder.clone(), command: Some(suite.line.clone()), changed, ..run })
}

/// The code of a folder that is newer than a run that isn't saved.
pub(super) fn changed_after(p: &Project, shelf: &Shelf, folder: &str, suite: Option<&Suite>, suites: &[Suite], at: u64) -> Vec<String> {
    let later = |f: &String| p.files.get(f).is_some_and(|f| f.modified > at);
    match changed_since(p, shelf, folder, suite, suites) {
        Some(all) => all.into_iter().filter(later).collect(),
        None => code_of(p, folder, suite, suites).map(|f| f.path.clone()).filter(later).collect(),
    }
}

/// What to run instead.
fn how_to(suites: &[Suite]) -> String {
    let one = |s: &Suite| {
        let from = if s.folder.is_empty() { String::new() } else { say!(", desde {}/", ", from {}/", s.folder) };
        format!("  {}{from}", s.save.join("\n  "))
    };
    if suites.is_empty() {
        return say!(
            "No sé con qué se prueba esta carpeta. Corre sus pruebas y pasa lo que escriban: `tu orden 2>&1 | ai-orchestra tests --save -`.",
            "How this folder is tested isn't known. Run its tests and hand over what they write: `your command 2>&1 | ai-orchestra tests --save -`."
        );
    }
    let list = suites.iter().map(one).collect::<Vec<_>>().join("\n");
    say!("Para guardar una corrida:\n{list}", "To save a run:\n{list}")
}

pub(super) fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

fn unreadable(e: std::io::Error) -> Error {
    Error::Tests(say!("No pude leer el reporte: {e}", "Couldn't read the report: {e}"))
}

/// And whether there was more. The rest is read anyway: whoever is writing it shouldn't be stopped halfway.
fn read_some(input: &mut dyn Read, limit: u64) -> std::io::Result<(String, bool)> {
    let mut data = vec![];
    input.take(limit).read_to_end(&mut data)?;
    let more = std::io::copy(input, &mut std::io::sink())? > 0;
    Ok((String::from_utf8_lossy(&data).into_owned(), more))
}

/// Several files are one report. Its date is the one of the newest.
fn together(found: &[(PathBuf, u64)]) -> Result<(String, bool, u64), Error> {
    let (mut all, mut cut, mut newest) = (String::new(), false, 0);
    for (path, _) in found {
        let mut file = fs::File::open(path).map_err(unreadable)?;
        let left = MAX_REPORT.saturating_sub(all.len() as u64);
        newest = newest.max(modified(&file.metadata().map_err(unreadable)?));
        let (text, more) = read_some(&mut file, left).map_err(unreadable)?;
        all += &text;
        all.push('\n');
        cut |= more;
    }
    Ok((all, cut, newest))
}

/// Git ignores where the tools leave them, so everything is looked at, except code from elsewhere.
fn reports_in(rules: &Rules, folder: &Path, patterns: &[String]) -> Result<Vec<(PathBuf, u64)>, Error> {
    let patterns = patterns.iter().map(|t| config::pattern(t)).collect::<Result<Vec<_>, _>>().map_err(Error::Config)?;
    let mut found = vec![];
    let mut folders = vec![(folder.to_path_buf(), 0)];
    while let Some((at, depth)) = folders.pop() {
        for e in fs::read_dir(&at).into_iter().flatten().flatten() {
            let (Ok(kind), name) = (e.file_type(), e.file_name().to_string_lossy().into_owned()) else { continue };
            let path = e.path();
            if kind.is_dir() && depth < MAX_DEPTH && !name.starts_with('.') && !rules.is_foreign(&name) {
                folders.push((path, depth + 1));
            } else if kind.is_file() && path.strip_prefix(folder).is_ok_and(|r| patterns.iter().any(|g| g.is_match(with_slashes(r)))) {
                found.push((path, e.metadata().map_or(0, |m| modified(&m))));
            }
        }
    }
    found.sort();
    Ok(found)
}

/// The tests in their files. A test that comes twice counts once, with the worst result.
fn run_of(p: &Project, places: &Places, report: Report) -> Run {
    let mut all: BTreeMap<(Option<String>, String), (Outcome, String, String)> = BTreeMap::new();
    for t in report.tests {
        let entry = all.entry(places.of(&t)).or_insert((t.outcome, String::new(), String::new()));
        if t.outcome >= entry.0 && (entry.1.is_empty() || t.outcome > entry.0) {
            *entry = (t.outcome, t.message, t.detail);
        }
    }
    let mut files: Vec<TestFile> = vec![];
    for ((path, name), (outcome, message, detail)) in all {
        if files.last().is_none_or(|f| f.path != path) {
            files.push(TestFile { path: path.clone(), ..TestFile::default() });
        }
        let file = files.last_mut().expect("it was just put there");
        match outcome {
            Outcome::Passed => file.passed.push(name),
            Outcome::Skipped => file.skipped.push(name),
            Outcome::Failed => {
                let line = path.as_deref().and_then(|f| line_in(f, &detail).or_else(|| line_in(f, &message)));
                let (message, detail) = (said(p, &message, MAX_MESSAGE), said(p, &detail, MAX_DETAIL));
                file.failed.push(FailedTest { name, line, detail: if detail == message { String::new() } else { detail }, message });
            }
        }
    }
    let broken = report.broken.iter().map(|b| {
        let path = places.broken(b);
        let line = b.line.or_else(|| line_in(path.as_deref()?, &b.message));
        NotLoaded { file: path.unwrap_or_else(|| said(p, &b.file, MAX_MESSAGE)), line, message: said(p, &b.message, MAX_DETAIL) }
    });
    Run {
        format: FORMAT,
        at: 0,
        folder: String::new(),
        command: None,
        revision: revision(p.root()),
        changed: None,
        broken: broken.collect(),
        files,
        unnamed: report.unnamed,
        left_out: report.left_out,
        cut: report.cut,
        unread: report.unread.map(|t| said(p, &t, MAX_UNREAD)),
    }
}

/// Without where the project and the personal folder are in this computer, and no longer than it should.
fn said(p: &Project, text: &str, limit: usize) -> String {
    let root = p.root().display().to_string();
    let mut text = text.replace(&format!("file://{root}/"), "").replace(&format!("{root}/"), "");
    if let Some(home) = personal::home().filter(|h| h.components().count() > 1) {
        text = text.replace(&home.display().to_string(), "~");
    }
    let count = text.chars().count();
    if count <= limit {
        return text;
    }
    // Some tools say the reason at the start and others at the end.
    let start: String = text.chars().take(limit * 2 / 3).collect();
    let end: String = text.chars().skip(count - limit / 3).collect();
    format!("{start}\n[…]\n{end}")
}

/// The one whose tests these are. If it can't be told by their files, the one of the folder where they ran.
fn suite_of<'a>(p: &Project, suites: &'a [Suite], run: &Run, here: &str) -> Option<&'a Suite> {
    let broken = run.broken.iter().map(|b| &b.file);
    let files: Vec<&ProjectFile> = run.files.iter().filter_map(|f| f.path.as_ref()).chain(broken).filter_map(|f| p.files.get(f)).collect();
    let holds = |s: &&Suite| files.iter().all(|f| s.covers(f));
    let deepest = suites.iter().filter(holds).max_by_key(|s| s.folder.len());
    deepest.filter(|_| !files.is_empty()).or_else(|| suite_above(suites, here))
}

fn suite_above<'a>(suites: &'a [Suite], here: &str) -> Option<&'a Suite> {
    suites.iter().filter(|s| s.folder == here || paths::inside(here, &s.folder)).max_by_key(|s| s.folder.len())
}

/// What a file was: its fingerprint, and its size and date to know without reading it that it is the same.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub(super) struct Print(String, u64, u64);

pub(super) type Prints = BTreeMap<String, Print>;

/// The code of a folder, without the one that has its own tests apart.
fn code_of<'a>(p: &'a Project, folder: &'a str, suite: Option<&'a Suite>, suites: &'a [Suite]) -> impl Iterator<Item = &'a ProjectFile> {
    let covers = move |f: &ProjectFile| {
        let Some(l) = &f.language else { return false };
        let known = suite.filter(|s| !s.languages.is_empty());
        let apart = || suites.iter().any(|s| s.folder != folder && paths::inside(&s.folder, folder) && paths::inside(&f.path, &s.folder));
        known.map_or_else(|| !apart(), |s| s.languages.contains(l))
    };
    p.files.values().filter(move |f| f.points_to.is_none() && paths::inside(&f.path, folder) && covers(f))
}

fn prints(p: &Project, code: impl Iterator<Item = impl std::ops::Deref<Target = ProjectFile>>, known: &Prints) -> Prints {
    let print = |f: &ProjectFile| {
        let same = known.get(&f.path).filter(|k| (k.1, k.2) == (f.size, f.modified) && !k.0.is_empty());
        let hash = || fs::read(p.root().join(&f.path)).map(|d| files::fingerprint(&d)).unwrap_or_default();
        Print(same.map_or_else(hash, |k| k.0.clone()), f.size, f.modified)
    };
    code.map(|f| (f.path.clone(), print(&f))).collect()
}

fn prints_name(folder: &str) -> String {
    format!("{PRINTS}{}.json", &files::fingerprint(folder.as_bytes())[..12])
}

/// Which files are not what they were.
fn differences(before: &Prints, now: &Prints) -> Vec<String> {
    let hash = |x: &Prints, path: &str| x.get(path).map(|f| f.0.clone());
    let mut all: Vec<&String> = before.keys().chain(now.keys()).collect();
    all.sort();
    all.dedup();
    all.into_iter().filter(|r| hash(before, r) != hash(now, r)).cloned().collect()
}

/// What changed in a folder since its last run. `None` if it has none.
pub(super) fn changed_since(p: &Project, shelf: &Shelf, folder: &str, suite: Option<&Suite>, suites: &[Suite]) -> Option<Vec<String>> {
    let before = known(shelf, folder)?;
    Some(differences(&before, &prints(p, code_of(p, folder, suite, suites), &before)))
}

fn known(shelf: &Shelf, folder: &str) -> Option<Prints> {
    let read = |f: &PathBuf| serde_json::from_slice(&fs::read(f.join(prints_name(folder))).ok()?).ok();
    shelf.folders.iter().find_map(read)
}

fn write(p: &Project, shelf: &Shelf, mut run: Run, suite: Option<&Suite>, suites: &[Suite]) -> Result<SavedRun, Error> {
    let before = known(shelf, &run.folder);
    let mut now = prints(p, code_of(p, &run.folder, suite, suites), before.as_ref().unwrap_or(&Prints::new()));
    run.changed = before.map(|b| differences(&b, &now));
    if let Some(c) = &mut run.changed {
        c.truncate(MAX_CHANGED);
    }
    // The tests ran on what these were before, and that isn't known anymore: they count as changed.
    let mut later: Vec<(&String, &mut Print)> = now.iter_mut().filter(|(_, f)| f.2 > run.at).collect();
    let older_than = later.iter().max_by_key(|(_, f)| f.2).map(|(path, _)| path.to_string());
    later.iter_mut().for_each(|(_, f)| f.0.clear());

    let folder = shelf.folder();
    let fail = |e: &dyn std::fmt::Display| Error::Tests(say!("No pude guardar la corrida: {e}", "Couldn't save the run: {e}"));
    let made = if folder.starts_with(p.root()) { kept::apart(folder) } else { fs::create_dir_all(folder) };
    made.map_err(|e| fail(&e))?;
    let data = serde_json::to_string(&run).map_err(|e| fail(&e))?;
    let name = name_of(p, &run);
    let file = (1..)
        .find_map(|n| {
            let file = folder.join(if n == 1 { name.clone() } else { format!("{name}-{n}") });
            match files::create(&with(&file, "json"), &data) {
                Err(e) if e.kind() == ErrorKind::AlreadyExists => None,
                other => Some(other.map(|()| file)),
            }
        })
        .expect("there is always a free number")
        .map_err(|e| fail(&e))?;
    let text = with(&file, "md");
    files::replace(&text, &written::document(p, &run)).map_err(|e| fail(&e))?;
    let now = serde_json::to_string(&now).map_err(|e| fail(&e))?;
    files::replace(&folder.join(prints_name(&run.folder)), &now).map_err(|e| fail(&e))?;
    forget(shelf, &run.folder);
    Ok(SavedRun { run, file: text, older_than })
}

/// A name may have dots of its own.
pub(super) fn with(file: &Path, extension: &str) -> PathBuf {
    let mut whole = file.as_os_str().to_owned();
    whole.push(".");
    whole.push(extension);
    whole.into()
}

/// `2026-12-25-1020-servicios-tarifas`
fn name_of(p: &Project, run: &Run) -> String {
    let place = if run.folder.is_empty() { p.language().of("raiz", "root").into() } else { run.folder.to_lowercase() };
    let plain: String = place.chars().map(|c| if c.is_alphanumeric() { c } else { '-' }).collect();
    let when = super::clock(run.at).replace(' ', "-").replace(':', "");
    format!("{when}-{}", plain.trim_matches('-'))
}

/// The oldest ones of a folder, when there are too many.
fn forget(shelf: &Shelf, folder: &str) {
    let (runs, _) = shelf.runs();
    let own: Vec<_> = runs.into_iter().filter(|k| k.run.folder == folder).collect();
    for old in &own[..own.len().saturating_sub(MAX_KEPT)] {
        // If one stays, the next time it goes.
        if let Some(file) = &old.file {
            let _ = fs::remove_file(with(file, "md"));
            let _ = fs::remove_file(with(file, "json"));
        }
    }
}

/// The branch and the start of the commit, as Git keeps them. Nothing is run.
fn revision(root: &Path) -> Option<String> {
    let git = root.join(".git");
    let read = |f: &str| fs::read_to_string(git.join(f)).ok();
    let head = read("HEAD")?;
    let (hash, branch) = match head.trim().strip_prefix("ref: ") {
        None => (head.trim().to_string(), None),
        Some(name) => {
            let packed = || read("packed-refs")?.lines().find_map(|l| l.strip_suffix(name)?.strip_suffix(' ').map(String::from));
            let plain = name.starts_with("refs/") && !name.contains("..");
            (read(name).filter(|_| plain).or_else(packed)?.trim().to_string(), name.strip_prefix("refs/heads/"))
        }
    };
    let short = hash.get(..7).filter(|_| hash.len() >= 40 && hash.chars().all(|c| c.is_ascii_hexdigit()))?;
    Some(branch.map_or_else(|| short.into(), |b| format!("{short} ({b})")))
}

/// From the root of the project, or whole if it is in the personal folder.
pub(super) fn shown(p: &Project, file: &Path) -> String {
    file.strip_prefix(p.root()).map_or_else(|_| file.display().to_string(), with_slashes)
}
