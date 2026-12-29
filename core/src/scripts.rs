//! The scripts that a project already has: where each one comes from, how it runs and what its file says of itself. Nothing runs
//! here, and nobody is told what a script does unless its file or a person says it. What is looked for is in `config/tecnologias.toml`.

mod agent;
mod asked;
#[cfg(unix)]
pub mod door;
mod notes;
mod reviewed;

use crate::detect::{Rules, ScriptRule, ScriptShape, package_manager};
use crate::language::say;
use crate::model::Error;
use crate::paths;
use crate::project::Project;
use crate::runs;
use crate::secrets;
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeSet;
use std::path::Path;
use ts_rs::TS;

pub(crate) use agent::end_of;
pub use agent::{AgentText, Outcome, for_agent, order_for, to_save};
pub use asked::{Allowed, Ask, Heard, Refusal, Told, asked};
pub use notes::{ScriptMark, ScriptNote, choose, forget, note};
use reviewed::Reviews;
pub use reviewed::{Order, ReviewState, ScriptReview, agents_may, allow_agents, listen, review, some_allowed, to_run};

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ScriptsView {
    pub scripts: Vec<Script>,
    /// Which files were looked for.
    pub looked_for: Vec<String>,
    /// The ones that were found and can't be understood.
    pub unread: Vec<String>,
    /// What a person says of them reaches their other computers. Otherwise, the project has no `.ai-orchestra/` to keep it.
    pub travels: bool,
    /// In this computer, the person lets the agents run the ones that they read.
    pub agents: bool,
    /// Why what a person said couldn't be read. The rest is still worth seeing.
    pub notes_error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Script {
    /// The same one while its file and its name don't change.
    pub id: String,
    /// As it is called in its file or, if the file is the script, the name of the file.
    pub name: String,
    pub file: String,
    /// What would run, as it is written in a terminal, and from which folder. The root is the empty string.
    pub command: String,
    pub folder: String,
    /// What is added to that order, if it is one of tests, so that its tools leave a report.
    pub adds: Vec<String>,
    /// What its file says of it. `None` if it says nothing.
    pub comment: Option<String>,
    /// What it runs, if its file only has that.
    pub runs: Option<String>,
    /// What a person says of it.
    pub note: ScriptNote,
    /// It wasn't found: a person chose its file.
    pub chosen: bool,
    /// A person said something of it, and it isn't in the project anymore.
    pub gone: bool,
    /// Whether a person read it in this computer, as it is now.
    pub review: ReviewState,
}

/// A part of a file, as it is.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ScriptSource {
    pub file: String,
    /// Where it starts, from 1.
    pub line: usize,
    pub text: String,
}

/// One as it is in its file.
struct Found {
    script: Script,
    source: Vec<ScriptSource>,
    /// The order, word by word.
    words: Vec<String>,
    /// All that would change what it does, if it changed.
    all: String,
}

impl Found {
    fn adds(&self, p: &Project, rules: &Rules) -> Vec<String> {
        runs::added(p, rules, &self.all)
    }
}

impl ScriptsView {
    /// Without what looks like a secret in the words of the person either.
    pub fn for_agents(mut self) -> Self {
        for s in &mut self.scripts {
            for text in [&mut s.note.title, &mut s.note.group, &mut s.note.about] {
                *text = secrets::cover(text);
            }
        }
        self
    }
}

/// All of them, the closest to the root first and each file in its own order. `personal` is the user's folder.
pub fn view(p: &Project, personal: &Path) -> Result<ScriptsView, Error> {
    let rules = Rules::load()?;
    let (found, unread) = find(p, &rules);
    let mut found = found;
    let (notes, notes_error) = match notes::all(p, personal) {
        Ok(notes) => (notes, None),
        Err(e) => (vec![], Some(e.to_string())),
    };
    let mut missing = vec![];
    for n in notes {
        if let Some(f) = found.iter_mut().find(|f| f.script.id == n.id) {
            f.script.note = n.note;
        } else if let Some(mut f) = n.chosen.then(|| by_hand(p, &rules, &n.id).ok()).flatten() {
            f.script = Script { note: n.note, chosen: true, ..f.script };
            found.push(f);
        } else {
            missing.push(Script { note: n.note, chosen: n.chosen, ..gone(&n.id, &n.file) });
        }
    }
    let reviews = Reviews::of(p, personal);
    let known = |f: Found| {
        let has = |m| f.script.note.marks.contains(&m);
        let adds = if has(ScriptMark::Tests) { f.adds(p, &rules) } else { vec![] };
        Script { review: reviews.state(&f, has(ScriptMark::Careful)), adds, ..f.script }
    };
    let mut scripts: Vec<Script> = found.into_iter().map(known).chain(missing).collect();
    // The ones of the same file are together already, and stay in their order.
    scripts.sort_by(|a, b| in_order(&a.file).cmp(&in_order(&b.file)));
    let looked_for = rules.scripts.iter().filter(|r| !r.chosen).flat_map(|r| r.files.clone()).collect();
    Ok(ScriptsView { scripts, looked_for, unread, travels: notes::travels(p), agents: agents_may(p.root(), personal), notes_error })
}

/// All that would run, to read it before: only of its own file, not of the ones that it calls.
/// Its order, word by word, and the folder where it runs.
pub(crate) fn words_of(p: &Project, id: &str) -> Result<(Vec<String>, std::path::PathBuf), Error> {
    let found = named(p, id)?;
    Ok((found.words, p.root().join(&found.script.folder)))
}

pub fn source(p: &Project, id: &str) -> Result<Vec<ScriptSource>, Error> {
    named(p, id).map(|f| f.source)
}

fn named(p: &Project, id: &str) -> Result<Found, Error> {
    let rules = Rules::load()?;
    let found = find(p, &rules).0.into_iter().find(|f| f.script.id == id);
    found.map_or_else(|| by_hand(p, &rules, id), Ok)
}

fn in_order(file: &str) -> (usize, &str) {
    (file.matches('/').count(), file)
}

/// The ones that are looked for, and the files that can't be understood.
fn find(p: &Project, rules: &Rules) -> (Vec<Found>, Vec<String>) {
    let (mut found, mut unread) = (vec![], vec![]);
    // One that leads to another file of the project would be twice.
    for f in rules.own(p).filter(|f| f.points_to.is_none()) {
        let rule = rules.scripts.iter().filter(|r| !r.chosen).find_map(|r| Some((r, r.place(&f.path)?)));
        let Some((rule, place)) = rule else { continue };
        let folder = paths::folder(&f.path);
        let there = |name: &String| p.files.contains_key(&within(folder, name));
        if rule.shape == ScriptShape::Targets && rule.files[..place].iter().any(there) {
            continue;
        }
        let Ok(file) = p.read(&f.path) else {
            unread.push(f.path.clone());
            continue;
        };
        match rule.shape {
            ScriptShape::File => found.extend(whole(p, &f.path, &file.text, Some(rule)).ok()),
            ScriptShape::Targets => found.extend(targets(&f.path, &file.text, rule)),
            ScriptShape::Declared => match declared(p, &f.path, &file.text, rule) {
                Some(all) => found.extend(all),
                None => unread.push(f.path.clone()),
            },
        }
    }
    (found, unread)
}

fn within(folder: &str, name: &str) -> String {
    if folder.is_empty() { name.into() } else { format!("{folder}/{name}") }
}

/// A file that a person chose. It has to say what runs it, or have a known ending.
fn by_hand(p: &Project, rules: &Rules, path: &str) -> Result<Found, Error> {
    let known = p.files.get(path).ok_or_else(|| Error::Unavailable(path.into()))?;
    let rule = rules.scripts.iter().find(|r| r.shape == ScriptShape::File && r.place(&known.path).is_some());
    whole(p, path, &p.read(path)?.text, rule)
}

fn gone(id: &str, file: &str) -> Script {
    Script {
        id: id.into(),
        // What follows the file is how it was called there.
        name: id.strip_prefix(file).and_then(|r| r.strip_prefix('#')).unwrap_or(paths::name(file)).into(),
        file: file.into(),
        command: String::new(),
        folder: String::new(),
        adds: vec![],
        comment: None,
        runs: None,
        note: ScriptNote::default(),
        chosen: false,
        gone: true,
        review: ReviewState::Never,
    }
}

fn made(file: &str, name: Option<&str>, command: &[&str], folder: &str, source: Vec<ScriptSource>) -> Found {
    let script = Script {
        id: name.map_or_else(|| file.to_string(), |n| format!("{file}#{n}")),
        name: name.unwrap_or(paths::name(file)).into(),
        command: command.iter().map(|w| quoted(w)).collect::<Vec<_>>().join(" "),
        folder: folder.into(),
        gone: false,
        ..gone("", file)
    };
    let all = source.iter().map(|s| s.text.as_str()).collect::<Vec<_>>().join("\n");
    Found { script, source, words: command.iter().map(|w| w.to_string()).collect(), all }
}

/// As a terminal needs it.
pub(crate) fn quoted(word: &str) -> String {
    let plain = |c: char| c.is_alphanumeric() || "_-./:@%+=,".contains(c);
    if !word.is_empty() && word.chars().all(plain) { word.into() } else { format!("'{}'", word.replace('\'', r"'\''")) }
}

/// What looks like a secret isn't shown in a list, nor told to an agent.
fn shown(text: String) -> Option<String> {
    let text = secrets::cover(text.trim());
    (!text.is_empty()).then_some(text)
}

/// The whole file is a script. It runs from the root, where a person would write it.
fn whole(p: &Project, path: &str, text: &str, rule: Option<&ScriptRule>) -> Result<Found, Error> {
    let says = interpreter(text);
    let with: Vec<&str> = says.clone().unwrap_or_else(|| rule.map(|r| r.with.split(' ').collect()).unwrap_or_default());
    if with.is_empty() || with[0].is_empty() {
        return Err(Error::Script(say!(
            "No sé con qué se corre «{path}». Dilo en su primer renglón, por ejemplo `#!/usr/bin/env bash`.",
            "It isn't known what runs `{path}`. Say it in its first line, such as `#!/usr/bin/env bash`."
        )));
    }
    // One that starts with a hyphen would be taken for an option.
    let alone = format!("./{path}");
    let command = if says.is_some() && may_run(p, path) {
        vec![alone.as_str()]
    } else {
        [&with[..], &[if path.starts_with('-') { &alone } else { path }]].concat()
    };
    let mark = rule.map_or("#", |r| r.comment.as_str());
    let mut found = made(path, None, &command, "", vec![ScriptSource { file: path.into(), line: 1, text: text.into() }]);
    found.script.comment = shown(first_comment(text, mark));
    Ok(found)
}

#[cfg(unix)]
fn may_run(p: &Project, path: &str) -> bool {
    use std::os::unix::fs::PermissionsExt;
    p.root().join(path).metadata().is_ok_and(|m| m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn may_run(_: &Project, _: &str) -> bool {
    false
}

/// What the first line of a file says that runs it, without the folder where it is.
fn interpreter(text: &str) -> Option<Vec<&str>> {
    let mut words = text.lines().next()?.strip_prefix("#!")?.split_whitespace();
    let first = paths::name(words.next()?);
    let rest: Vec<&str> = words.collect();
    let all = if first == "env" { rest.into_iter().skip_while(|w| *w == "-S").collect() } else { [&[first][..], &rest].concat() };
    (!all.is_empty()).then_some(all)
}

/// The one that a file starts with. The lines that only draw, and the ones for other tools, are left out.
fn first_comment(text: &str, mark: &str) -> String {
    let lines = text.lines().skip_while(|l| l.starts_with("#!") || l.trim().is_empty());
    let comment = lines.map_while(|l| l.trim_start().strip_prefix(mark));
    let said = comment.map(|l| l.trim_start_matches(mark)).filter(|l| !l.trim_start().starts_with("shellcheck "));
    let draws = |l: &str| !l.trim().is_empty() && !l.contains(char::is_alphanumeric);
    said.filter(|l| !draws(l)).map(|l| l.strip_prefix(' ').unwrap_or(l).trim_end()).collect::<Vec<_>>().join("\n")
}

/// `None` if the file can't be understood.
fn declared(p: &Project, path: &str, text: &str, rule: &ScriptRule) -> Option<Vec<Found>> {
    let data: Value = serde_json::from_str(text).ok()?;
    let Some(all) = data.get("scripts").and_then(Value::as_object) else { return Some(vec![]) };
    // What was read has lost its order.
    let start = Regex::new(r#""scripts"\s*:\s*\{"#).ok()?.find(text).map_or(0, |m| m.end());
    let place = |name: &str| {
        let key = Regex::new(&format!(r"{}\s*:", regex::escape(&Value::from(name).to_string()))).ok();
        start + key.and_then(|r| r.find(&text[start..])).map_or(0, |m| m.start())
    };
    let part = |name: &str| {
        let line = text[..place(name)].matches('\n').count() + 1;
        Some(ScriptSource { file: path.into(), line, text: format!("{}: {:#}", Value::from(name), all.get(name)?) })
    };
    let folder = paths::folder(path);
    let manager = package_manager(p, folder);
    let manager = manager.split(' ').next().unwrap_or("npm");
    let before: Vec<&str> = rule.command.split(' ').map(|w| if w == "{gestor}" { manager } else { w }).collect();
    // One that starts with a hyphen would be taken for an option.
    let mut names: Vec<&String> = all.keys().filter(|n| !n.starts_with('-')).collect();
    names.sort_by_key(|n| place(n));
    let one = |name: &String| {
        let runs = match &all[name] {
            Value::String(line) => line.clone(),
            Value::Array(lines) => lines.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("\n"),
            _ => String::new(),
        };
        let mut source: Vec<ScriptSource> = rule.around.iter().filter_map(|a| part(&format!("{a}{name}"))).chain(part(name)).collect();
        source.sort_by_key(|b| b.line);
        let mut found = made(path, Some(name), &[&before[..], &[name]].concat(), folder, source);
        found.script.runs = shown(runs);
        found
    };
    Some(names.into_iter().map(one).collect())
}

/// The ones that a person would ask for: neither patterns nor files that are built, unless the Makefile says that they aren't files.
fn targets(path: &str, text: &str, rule: &ScriptRule) -> Vec<Found> {
    let lines: Vec<&str> = text.lines().collect();
    // Without what assigns a value: `A := 1`, `a: B = 1`.
    let split = |l: &str| {
        let (names, rest) = l.split_once(':')?;
        let rest = rest.trim_start_matches(':');
        (!l.starts_with(['\t', ' ', '#']) && !names.contains('=') && !rest.starts_with('=')).then(|| (names.to_string(), rest.to_string()))
    };
    let rules: Vec<(usize, String, String)> = lines.iter().enumerate().filter_map(|(n, l)| split(l).map(|(a, b)| (n, a, b))).collect();
    let phony: BTreeSet<&str> = rules.iter().filter(|r| r.1.trim() == ".PHONY").flat_map(|r| r.2.split_whitespace()).collect();
    let word =
        |n: &str| n.starts_with(|c: char| c.is_alphanumeric() || c == '_') && n.chars().all(|c| c.is_alphanumeric() || "_-".contains(c));
    let asked = |n: &str| word(n) || (phony.contains(n) && !n.starts_with('-') && !n.contains(['$', '%']));
    let folder = paths::folder(path);
    let (mut seen, mut found) = (BTreeSet::new(), vec![]);
    for (at, names, rest) in &rules {
        // Something else that has a colon, such as a condition.
        if !names.split_whitespace().all(&asked) {
            continue;
        }
        let above = lines[..*at].iter().rev().take_while(|l| l.starts_with(&rule.comment)).count();
        let below = lines[at + 1..].iter().take_while(|l| l.starts_with('\t')).count();
        let comment = match rest.split_once("##") {
            Some((_, said)) => said.trim().to_string(),
            None => first_comment(&lines[at - above..*at].join("\n"), &rule.comment),
        };
        let part = ScriptSource { file: path.into(), line: at - above + 1, text: lines[at - above..=at + below].join("\n") };
        for name in names.split_whitespace().filter(|n| seen.insert(n.to_string())) {
            let command: Vec<&str> = rule.command.split(' ').chain([name]).collect();
            let mut one = made(path, Some(name), &command, folder, vec![part.clone()]);
            one.script.comment = shown(comment.clone());
            // What it needs may be anywhere in its file.
            one.all = text.into();
            found.push(one);
        }
    }
    found
}
