//! What the runs say together: which test broke, since when, and what changed just before.

use super::save::{changed_after, changed_since, shown, unsaved, with};
use super::{Kept, NotLoaded, Run, RunResult, Shelf, written};
use crate::detect::Rules;
use crate::language::say;
use crate::model::{Error, ProjectFile};
use crate::project::Project;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TestsView {
    pub suites: Vec<SuiteView>,
    /// Files with tests that no known tool runs.
    pub loose: Vec<String>,
    /// How each tool that could run them hands over its report.
    pub usual_ways: Vec<Vec<String>>,
    /// Runs that can't be read.
    pub unreadable: usize,
}

/// A folder whose tests are run together.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SuiteView {
    /// The root is the empty string.
    pub folder: String,
    pub command: Option<String>,
    /// What to run, from its folder, so that the report is kept.
    pub save: Vec<String>,
    /// The files that are only for its tests.
    pub files: Vec<String>,
    /// From the oldest to the newest.
    pub runs: Vec<RunMark>,
    pub last: Option<RunSummary>,
    /// What changed in its code after the last run. With something, what is known is about how it was before.
    pub changed: Vec<String>,
    pub tests: Vec<TestState>,
}

/// One of the runs, for whoever looks at all of them.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RunMark {
    /// Where it can be read. `None` if the tool left it and nobody has saved it.
    pub file: Option<String>,
    pub at: u64,
    pub result: RunResult,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RunSummary {
    /// Where it can be read. `None` if the tool left it and nobody has saved it.
    pub file: Option<String>,
    pub at: u64,
    pub result: RunResult,
    pub passed: usize,
    pub failed: usize,
    pub skipped: usize,
    /// How many passed without saying their name: which ones isn't known.
    pub unnamed: usize,
    pub left_out: usize,
    pub cut: bool,
    pub broken: Vec<NotLoaded>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum Signal {
    /// It fails, and it passed before.
    Broke,
    /// It fails, and it has never passed.
    Fails,
    Skipped,
    Passes,
}

/// What is known of a test, from the last run that had it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TestState {
    pub name: String,
    pub file: Option<String>,
    pub line: Option<usize>,
    pub signal: Signal,
    /// How it came out in each run of its folder, one letter for each: `p` passed, `f` failed, `s` skipped, `-` wasn't there.
    pub came: String,
    /// The first run in a row that came out like this.
    pub since: u64,
    /// The last time it passed before failing.
    pub passed_at: Option<u64>,
    /// What changed between the two.
    pub changed: Vec<String>,
    /// It passed and it failed without any change in the code.
    pub wavers: bool,
    /// It wasn't in the last run.
    pub left_out: bool,
    /// The first run that is saved already had it, so what happened before isn't known.
    pub from_start: bool,
    pub message: Option<String>,
}

pub fn view(p: &Project, personal: &Path) -> Result<TestsView, Error> {
    let rules = Rules::load()?;
    let suites = rules.suites(p);
    let shelf = Shelf::of(p, personal);
    let (runs, unreadable) = shelf.runs();
    let mut by_folder: BTreeMap<String, Vec<Kept>> = suites.iter().map(|s| (s.folder.clone(), vec![])).collect();
    for k in runs {
        by_folder.entry(k.run.folder.clone()).or_default().push(k);
    }
    let test_files: Vec<&ProjectFile> = p.files.values().filter(|f| is_test(f)).collect();
    // The deepest one: a folder with its own tests may be inside another.
    let suite_of = |f: &ProjectFile| suites.iter().filter(|s| s.covers(f)).max_by_key(|s| s.folder.len());
    // Somebody ran them, even if the project doesn't say with what.
    let mut ran: BTreeSet<&str> = BTreeSet::new();
    let mut unsure: Vec<&ProjectFile> = vec![];
    let mut list = vec![];
    for (folder, mut runs) in by_folder {
        let suite = suites.iter().find(|s| s.folder == folder);
        let last = runs.last().map_or(0, |k| k.run.at);
        runs.extend(suite.and_then(|s| unsaved(p, &rules, &shelf, s, &suites, last)).map(|run| Kept { file: None, run }));
        let mut save = suite.map(|s| s.save.clone()).unwrap_or_default();
        let mut files: Vec<&ProjectFile> = test_files.iter().copied().filter(|f| suite_of(f).is_some_and(|s| s.folder == folder)).collect();
        if suite.is_none() {
            let had: BTreeSet<&String> = runs.iter().flat_map(|k| &k.run.files).filter_map(|f| f.path.as_ref()).collect();
            files = test_files.iter().copied().filter(|f| suite_of(f).is_none() && had.contains(&f.path)).collect();
            ran.extend(files.iter().map(|f| f.path.as_str()));
            match &rules.usual_ways(&files)[..] {
                [only] => save = only.clone(),
                _ => unsure.extend(&files),
            }
        }
        list.push(SuiteView {
            command: suite.map(|s| s.line.clone()),
            save,
            files: files.iter().map(|f| f.path.clone()).collect(),
            last: runs.last().map(|k| summary(p, k)),
            changed: match runs.last() {
                None => vec![],
                Some(Kept { file: None, run }) => changed_after(p, &shelf, &folder, suite, &suites, run.at),
                Some(_) => changed_since(p, &shelf, &folder, suite, &suites).unwrap_or_default(),
            },
            tests: states(p, &runs),
            runs: runs.iter().map(|k| RunMark { file: place_of(p, k), at: k.run.at, result: k.run.result() }).collect(),
            folder,
        });
    }
    let loose: Vec<&ProjectFile> = test_files.iter().copied().filter(|f| suite_of(f).is_none() && !ran.contains(f.path.as_str())).collect();
    Ok(TestsView {
        usual_ways: rules.usual_ways(&[&loose[..], &unsure].concat()),
        loose: loose.iter().map(|f| f.path.clone()).collect(),
        suites: list,
        unreadable,
    })
}

/// A file with code that is only for tests.
pub(super) fn is_test(f: &ProjectFile) -> bool {
    f.kind == "prueba" && f.language.is_some() && f.points_to.is_none()
}

fn place_of(p: &Project, k: &Kept) -> Option<String> {
    k.file.as_ref().map(|f| shown(p, &with(f, "md")))
}

/// A run as a document, by where it is or, without that, the one that isn't saved. The `.md` that is there isn't read:
/// somebody may have changed it.
pub fn report(p: &Project, personal: &Path, folder: &str, file: Option<&str>) -> Result<String, Error> {
    let shelf = Shelf::of(p, personal);
    let (runs, _) = shelf.runs();
    let own = |k: &&Kept| k.run.folder == folder;
    let run = match file {
        Some(_) => runs.iter().filter(own).find(|k| place_of(p, k).as_deref() == file).map(|k| k.run.clone()),
        None => {
            let (rules, last) = (Rules::load()?, runs.iter().rfind(own).map_or(0, |k| k.run.at));
            let suites = rules.suites(p);
            suites.iter().find(|s| s.folder == folder).and_then(|s| unsaved(p, &rules, &shelf, s, &suites, last))
        }
    };
    let run = run.ok_or_else(|| Error::Tests(say!("Esa corrida ya no está.", "That run is no longer there.")))?;
    Ok(written::document(p, &run))
}

fn summary(p: &Project, k: &Kept) -> RunSummary {
    let r = &k.run;
    RunSummary {
        file: place_of(p, k),
        at: r.at,
        result: r.result(),
        passed: r.passed(),
        failed: r.failed(),
        skipped: r.skipped(),
        unnamed: r.unnamed,
        left_out: r.left_out,
        cut: r.cut,
        broken: r.broken.clone(),
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Came<'a> {
    Passed,
    Skipped,
    Failed { line: Option<usize>, message: &'a str },
}

impl Came<'_> {
    fn failed(&self) -> bool {
        matches!(self, Came::Failed { .. })
    }

    fn like(&self, other: &Came) -> bool {
        std::mem::discriminant(self) == std::mem::discriminant(other)
    }
}

/// How a test came out in each run that had it, by the number of the run.
type Story<'a> = Vec<(usize, Came<'a>)>;

/// The ones that failed first, and then by file.
fn states(p: &Project, runs: &[Kept]) -> Vec<TestState> {
    let mut all: BTreeMap<(&Option<String>, &str), Story> = BTreeMap::new();
    for (n, k) in runs.iter().enumerate() {
        for f in &k.run.files {
            let mut put = |name, came| all.entry((&f.path, name)).or_default().push((n, came));
            f.passed.iter().for_each(|t| put(t, Came::Passed));
            f.skipped.iter().for_each(|t| put(t, Came::Skipped));
            f.failed.iter().for_each(|t| put(&t.name, Came::Failed { line: t.line, message: &t.message }));
        }
    }
    // The last run that had any test: one that didn't compile says nothing about them.
    let last = runs.iter().rposition(|k| !k.run.files.is_empty());
    let mut texts = BTreeMap::new();
    let mut list: Vec<TestState> = vec![];
    for ((file, name), came) in all {
        let left_out = came.last().map(|(n, _)| *n) != last;
        if left_out && !still_there(p, file.as_deref(), name, &mut texts) {
            continue;
        }
        list.push(state(runs, file, name, &came, left_out));
    }
    list.sort_by(|a, b| (a.signal, &a.file, a.line, &a.name).cmp(&(b.signal, &b.file, b.line, &b.name)));
    list
}

fn state(runs: &[Kept], file: &Option<String>, name: &str, came: &Story, left_out: bool) -> TestState {
    let (_, now) = came.last().expect("a test is there because a run had it");
    let start = came.iter().rposition(|(_, c)| !c.like(now)).map_or(0, |n| n + 1);
    let first = came[start].0;
    let passed = came[..start].iter().rfind(|(_, c)| *c == Came::Passed).map(|(n, _)| *n).filter(|_| now.failed());
    let changed: BTreeSet<&String> =
        passed.map(|n| runs[n + 1..=first].iter().filter_map(|k| k.run.changed.as_ref()).flatten().collect()).unwrap_or_default();
    // From the last run where something changed, all of them were on the same code.
    let same = runs.iter().rposition(|k| k.run.changed.as_ref().is_none_or(|c| !c.is_empty())).unwrap_or(0);
    let here = |failed: bool| came.iter().any(|(n, c)| *n >= same && (if failed { c.failed() } else { *c == Came::Passed }));
    let (line, message) = match now {
        Came::Failed { line, message } => (*line, Some(message.to_string())),
        _ => (None, None),
    };
    TestState {
        name: name.into(),
        file: file.clone(),
        line,
        signal: match now {
            Came::Passed => Signal::Passes,
            Came::Skipped => Signal::Skipped,
            Came::Failed { .. } if came.iter().any(|(_, c)| *c == Came::Passed) => Signal::Broke,
            Came::Failed { .. } => Signal::Fails,
        },
        came: letters(runs.len(), came),
        since: runs[first].run.at,
        passed_at: passed.map(|n| runs[n].run.at),
        changed: changed.into_iter().cloned().collect(),
        wavers: here(true) && here(false),
        left_out,
        from_start: came[0].0 == 0,
        message,
    }
}

fn letters(runs: usize, came: &Story) -> String {
    let mut all = vec!['-'; runs];
    for (n, c) in came {
        all[*n] = match c {
            Came::Passed => 'p',
            Came::Skipped => 's',
            Came::Failed { .. } => 'f',
        };
    }
    all.into_iter().collect()
}

/// A test that isn't in the last run may have been left out, or it may not exist anymore.
pub(super) fn still_there(p: &Project, file: Option<&str>, name: &str, texts: &mut BTreeMap<String, String>) -> bool {
    let Some(file) = file else { return false };
    if !p.files.contains_key(file) {
        return false;
    }
    let text = texts.entry(file.into()).or_insert_with(|| p.read(file).map(|l| l.text).unwrap_or_default());
    let own = name.rsplit(" > ").next().unwrap_or(name).rsplit("::").next().unwrap_or(name);
    let own = own.split(['[', '(']).next().unwrap_or(own).trim();
    text.contains(own.strip_prefix("doc ").unwrap_or(own)) || own == "doc"
}

impl Run {
    /// Whether nothing in it needs to be fixed.
    pub fn is_good(&self) -> bool {
        self.result() == RunResult::Passed
    }
}
