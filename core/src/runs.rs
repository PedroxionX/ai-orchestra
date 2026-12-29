//! What the test tools say, kept run by run. Nothing is run here: it reads the report that each tool leaves, or what it
//! wrote in the terminal, and compares it with the ones before. What runs a script is in `terminal/`.

mod care;
mod cargo;
mod history;
mod junit;
mod listen;
mod place;
mod prepare;
mod report;
mod save;
mod tdd;
mod written;

pub use care::{CareZone, CaredFile, care};
pub use history::{RunMark, RunSummary, Signal, SuiteView, TestState, TestsView, report, view};
pub use listen::Listening;
pub(crate) use listen::added;
pub use prepare::{TestsRequest, TestsTask, prepare, usual_pieces};
pub(crate) use report::without_colors;
pub use save::{SavedRun, Source, save};
pub use tdd::{
    ChangeKind, NewTddChange, TddChange, TddReason, TddStep, TddUpdate, TestName, add_tdd_change, tdd_changes, tie, update_tdd_change,
};

use crate::files;
use crate::kept;
use crate::places;
use crate::project::Project;
use chrono::{Local, TimeZone};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use ts_rs::TS;

pub(crate) const FOLDER: &str = "pruebas";
const FORMAT: u32 = 1;

/// One run of the tests of a folder. It is kept as `.json`, for the app, and as `.md`, for whoever wants to read it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Run {
    format: u32,
    /// Milliseconds since 1970.
    pub at: u64,
    /// The root is the empty string.
    pub folder: String,
    /// How the tests of this folder are run. It may have been only some of them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    /// The commit it was on, and its branch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revision: Option<String>,
    /// The files that changed since the run before. `None` in the first one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub changed: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<TestFile>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub broken: Vec<NotLoaded>,
    /// How many passed without saying their name.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub unnamed: usize,
    /// How many were left out by whoever ran it.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub left_out: usize,
    /// The report ends before it should.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub cut: bool,
    /// What the tool wrote, if it isn't in a way that can be read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unread: Option<String>,
}

fn is_zero(n: &usize) -> bool {
    *n == 0
}

/// The tests of a file.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct TestFile {
    /// `None` if it isn't known which one it is.
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub passed: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub skipped: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub failed: Vec<FailedTest>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FailedTest {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
    /// The short reason.
    pub message: String,
    /// All that the tool said about it.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub detail: String,
}

/// A file that doesn't compile or can't be loaded: its tests didn't run.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct NotLoaded {
    /// As the tool wrote it, if it isn't one of the project.
    pub file: String,
    #[serde(default)]
    pub line: Option<usize>,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum RunResult {
    Passed,
    Failed,
    /// No test ran.
    NotCompiled,
    /// It can't be read, or it is only a part and nothing in it failed.
    Unclear,
}

impl Run {
    pub fn passed(&self) -> usize {
        self.files.iter().map(|f| f.passed.len()).sum::<usize>() + self.unnamed
    }

    pub fn skipped(&self) -> usize {
        self.files.iter().map(|f| f.skipped.len()).sum()
    }

    pub fn failed(&self) -> usize {
        self.files.iter().map(|f| f.failed.len()).sum()
    }

    /// What the tools say of each one, in their own words.
    fn said(&self) -> impl Iterator<Item = &String> {
        let failed = self.files.iter().flat_map(|f| &f.failed).flat_map(|t| [&t.message, &t.detail]);
        failed.chain(self.broken.iter().map(|b| &b.message))
    }

    fn said_mut(&mut self) -> impl Iterator<Item = &mut String> {
        let failed = self.files.iter_mut().flat_map(|f| &mut f.failed).flat_map(|t| [&mut t.message, &mut t.detail]);
        failed.chain(self.broken.iter_mut().map(|b| &mut b.message))
    }

    pub fn result(&self) -> RunResult {
        let ran = self.passed() + self.skipped() + self.failed() > 0;
        if self.unread.is_some() {
            RunResult::Unclear
        } else if !ran && !self.broken.is_empty() {
            RunResult::NotCompiled
        } else if self.failed() > 0 || !self.broken.is_empty() {
            RunResult::Failed
        } else if self.cut {
            RunResult::Unclear
        } else {
            RunResult::Passed
        }
    }
}

/// Where the runs of a project are. If it has the app's folder, there; if not, in the personal one. The ones that were
/// saved before it had it are still read.
struct Shelf {
    folders: Vec<PathBuf>,
}

/// A run and where it is, without the extension. `None` if the tool left it and nobody has saved it.
struct Kept {
    file: Option<PathBuf>,
    run: Run,
}

impl Shelf {
    fn of(p: &Project, personal: &Path) -> Self {
        let name = &files::fingerprint(p.root().as_os_str().as_encoded_bytes())[..16];
        Self { folders: kept::folder(p.root(), FOLDER).into_iter().chain([personal.join(FOLDER).join(name)]).collect() }
    }

    /// Where the new ones go.
    fn folder(&self) -> &Path {
        &self.folders[0]
    }

    /// From the oldest to the newest, and how many can't be read.
    fn runs(&self) -> (Vec<Kept>, usize) {
        let mut unreadable = 0;
        let mut list = vec![];
        for e in self.folders.iter().filter_map(|f| std::fs::read_dir(f).ok()).flatten().flatten() {
            let path = e.path();
            let named = |ext: &str| path.extension().is_some_and(|x| x == ext);
            let is_run = named("json") && !e.file_name().to_string_lossy().starts_with(PRINTS);
            if !is_run || !e.file_type().is_ok_and(|t| t.is_file()) {
                continue;
            }
            let run = std::fs::read(&path).ok().and_then(|t| serde_json::from_slice::<Run>(&t).ok()).filter(|r| r.format == FORMAT);
            match run {
                Some(run) => list.push(Kept { file: Some(path.with_extension("")), run }),
                None => unreadable += 1,
            }
        }
        list.sort_by(|a, b| (a.run.at, &a.file).cmp(&(b.run.at, &b.file)));
        (list, unreadable)
    }
}

/// The runs from before the project had where to keep them go with it. Those that can't, stay where they are.
pub(crate) fn bring_home(p: &Project, personal: &Path) {
    let shelf = Shelf::of(p, personal);
    if let [here, mine] = &shelf.folders[..]
        && mine.is_dir()
        && kept::apart(here).and_then(|()| kept::copy_missing(mine, here)).is_ok()
    {
        kept::set_aside(mine);
    }
    // Reading them is enough.
    let _ = tdd::load(p, personal);
}

pub(crate) use tdd::{CHANGES, names};

/// Where the ones of the project are, from its root. The Git of its code doesn't see it.
pub fn folder_in_project() -> String {
    format!("{}/{FOLDER}", places::FOLDER)
}

/// What the files of a folder were in its last run.
pub(crate) const PRINTS: &str = "huella-";

/// `2026-12-25 10:20`, as the clock of this computer says it.
pub fn clock(at: u64) -> String {
    let time = i64::try_from(at).ok().and_then(|ms| Local.timestamp_millis_opt(ms).earliest());
    time.map_or_else(String::new, |t| t.format("%Y-%m-%d %H:%M").to_string())
}
