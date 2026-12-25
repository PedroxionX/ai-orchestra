//! What the runs say together: which test broke, since when, and what changed just before.

use super::save::{changed_since, shown};
use super::{Broken, Kept, Run, RunResult, Shelf};
use crate::detect::Rules;
use crate::model::{Error, ProjectFile};
use crate::project::Project;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

#[derive(Debug, Clone, PartialEq, Serialize)]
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
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SuiteView {
    /// The root is the empty string.
    pub folder: String,
    pub command: Option<String>,
    /// What to run, from its folder, so that the report is kept.
    pub save: Vec<String>,
    pub runs: usize,
    pub last: Option<RunSummary>,
    /// What changed in its code after the last run. With something, what is known is about how it was before.
    pub changed: Vec<String>,
    pub tests: Vec<TestState>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RunSummary {
    pub file: String,
    pub at: u64,
    pub result: RunResult,
    pub passed: usize,
    pub failed: usize,
    pub skipped: usize,
    /// How many passed without saying their name: which ones isn't known.
    pub unnamed: usize,
    pub left_out: usize,
    pub cut: bool,
    pub broken: Vec<Broken>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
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
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TestState {
    pub name: String,
    pub file: Option<String>,
    pub line: Option<usize>,
    pub signal: Signal,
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
    let list = by_folder.into_iter().map(|(folder, runs)| {
        let suite = suites.iter().find(|s| s.folder == folder);
        SuiteView {
            command: suite.map(|s| s.line.clone()),
            save: suite.map(|s| s.save.clone()).unwrap_or_default(),
            runs: runs.len(),
            last: runs.last().map(|k| summary(p, k)),
            changed: if runs.is_empty() { vec![] } else { changed_since(p, &shelf, &folder, suite, &suites).unwrap_or_default() },
            tests: states(p, &runs),
            folder,
        }
    });
    let covered = |f: &&ProjectFile| suites.iter().any(|s| s.covers(f));
    let test = |f: &&ProjectFile| f.kind == "prueba" && f.language.is_some() && f.points_to.is_none();
    let loose: Vec<&ProjectFile> = p.files.values().filter(test).filter(|f| !covered(f)).collect();
    Ok(TestsView {
        usual_ways: rules.usual_ways(&loose),
        loose: loose.iter().map(|f| f.path.clone()).collect(),
        suites: list.collect(),
        unreadable,
    })
}

fn summary(p: &Project, k: &Kept) -> RunSummary {
    let r = &k.run;
    let mut file = k.file.as_os_str().to_owned();
    file.push(".md");
    RunSummary {
        file: shown(p, Path::new(&file)),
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
        since: runs[first].run.at,
        passed_at: passed.map(|n| runs[n].run.at),
        changed: changed.into_iter().cloned().collect(),
        wavers: here(true) && here(false),
        left_out,
        from_start: came[0].0 == 0,
        message,
    }
}

/// A test that isn't in the last run may have been left out, or it may not exist anymore.
fn still_there(p: &Project, file: Option<&str>, name: &str, texts: &mut BTreeMap<String, String>) -> bool {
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
