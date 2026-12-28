//! What is built with tests first: each change, the test that says when it is there, and what comes next. It lives in the
//! `.ai-orchestra/` of the project or, if there is none, in the person's folder.

use super::history::is_test;
use super::prepare::{compile, ends, fix, listed, open_quote, said, within};
use super::{RunResult, SavedRun, Shelf, Signal, SuiteView, TestState, TestsView, view};
use crate::files;
use crate::kept;
use crate::language::{Language, say, write_in};
use crate::model::Error;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// Apart from the runs: those can be deleted, and this is what a person wrote.
pub(crate) const CHANGES: &str = "cambios";
/// Of the runs that were saved for a change that has no test yet.
const MAX_TRIED: usize = 10;
/// Of what a person writes about a change.
const MAX_TEXT: usize = 4000;
/// Of a title in the notebook.
const MAX_TITLE: usize = 70;

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub(super) struct Saved {
    /// For whoever opens the file in the personal folder: its name doesn't say it.
    #[serde(skip_serializing_if = "String::is_empty")]
    project: String,
    /// The number of the last one that was added. None is used again: a text that was copied before may still say it.
    last: u32,
    changes: Vec<Stored>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Stored {
    number: u32,
    kind: ChangeKind,
    text: String,
    /// The person said that it stays like this.
    #[serde(default)]
    done: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    test: Option<TestName>,
    /// The runs that were saved for it while it had no test.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    tried: Vec<Tried>,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Tried {
    folder: String,
    at: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ChangeKind {
    New,
    /// Something that has to be corrected.
    Bug,
}

/// Which test it is, among all of them.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TestName {
    pub folder: String,
    pub file: Option<String>,
    pub name: String,
}

/// A change and how far it is. Everything comes from the runs, except for what the person decides.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TddChange {
    pub number: u32,
    pub kind: ChangeKind,
    pub text: String,
    pub step: TddStep,
    pub why: TddReason,
    pub test: Option<TestName>,
    /// The ones that may be its test, when it isn't known. The ones that fail go first.
    pub candidates: Vec<TestName>,
    /// The first time that its test failed.
    pub failed_at: Option<u64>,
    /// Since when it passes.
    pub passed_at: Option<u64>,
    /// Others of the same folder that broke since its test is there.
    pub broke: Vec<TestName>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum TddStep {
    Write,
    /// To say which one is its test.
    Choose,
    Run,
    Compile,
    /// To look at a test that may not be checking anything.
    Check,
    Pass,
    Tidy,
    Done,
    /// It was done, and its test fails again.
    Fix,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum TddReason {
    NoTest,
    /// The run that was saved for it brought several new ones.
    SeveralNew,
    /// It brought none.
    NoneNew,
    /// There was no run before, so all of them look new.
    FirstRun,
    /// It had one, and it isn't there now.
    Gone,
    NoReport,
    /// The code changed after the last run.
    Changed,
    NotCompiled,
    NeverFailed,
    Skipped,
    Fails,
    /// It passed at some point.
    FailsAgain,
    /// It failed and then it passed.
    Passed,
    /// It passed already in the first run that is saved.
    AlreadyPassed,
    Done,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct NewTddChange {
    pub kind: ChangeKind,
    /// What has to happen or, if it is a bug, what happens and what should.
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum TddUpdate {
    Text(String),
    /// Which one is its test.
    Test(TestName),
    /// Whether it stays as it is.
    Done(bool),
    Remove,
}

/// All of them, in the order in which they were added. `personal` is the user's folder.
pub fn tdd_changes(p: &Project, personal: &Path, v: &TestsView) -> Result<Vec<TddChange>, Error> {
    let (_, saved) = load(p, personal)?;
    Ok(saved.changes.iter().map(|c| look(p, v, c, &saved)).collect())
}

/// The number and the text of each one, without looking at their tests.
pub(crate) fn names(p: &Project, personal: &Path) -> Result<Vec<(u32, String)>, Error> {
    Ok(load(p, personal)?.1.changes.into_iter().map(|c| (c.number, c.text)).collect())
}

/// Returns its number.
pub fn add_tdd_change(p: &Project, personal: &Path, new: &NewTddChange) -> Result<u32, Error> {
    let text = clean(&new.text)?;
    let (file, mut saved) = load(p, personal)?;
    saved.last += 1;
    let number = saved.last;
    saved.changes.push(Stored { number, kind: new.kind, text, done: false, test: None, tried: vec![] });
    save(&file, &saved)?;
    Ok(number)
}

pub fn update_tdd_change(p: &Project, personal: &Path, number: u32, update: &TddUpdate) -> Result<(), Error> {
    let (file, mut saved) = load(p, personal)?;
    let Some(at) = saved.changes.iter().position(|c| c.number == number) else {
        // Another window took it away: if that is what was wanted, it is done.
        return if *update == TddUpdate::Remove { Ok(()) } else { Err(missing(number)) };
    };
    let change = &mut saved.changes[at];
    match update {
        TddUpdate::Text(text) => change.text = clean(text)?,
        TddUpdate::Test(name) => {
            if find(&view(p, personal)?, name).is_none() {
                return Err(Error::Tests(say!("Esa prueba ya no está.", "That test is no longer there.")));
            }
            change.test = Some(name.clone());
            change.tried.clear();
        }
        TddUpdate::Done(done) => change.done = *done,
        TddUpdate::Remove => drop(saved.changes.remove(at)),
    }
    save(&file, &saved)
}

/// The runs were saved for a change: the only test that no run had before is its own. If there are several, or none, it
/// isn't guessed.
pub fn tie(p: &Project, personal: &Path, number: u32, runs: &[SavedRun]) -> Result<TddChange, Error> {
    let v = view(p, personal)?;
    let (file, mut saved) = load(p, personal)?;
    let at = saved.changes.iter().position(|c| c.number == number).ok_or_else(|| missing(number))?;
    let known = saved.changes[at].test.as_ref().is_some_and(|t| find(&v, t).is_some());
    if !known {
        let tried: Vec<Tried> = runs.iter().map(|r| Tried { folder: r.run.folder.clone(), at: r.run.at }).collect();
        let fresh = candidates(&v, &tried, number, &saved);
        let change = &mut saved.changes[at];
        match &fresh[..] {
            [only] => {
                change.test = Some(only.clone());
                change.tried.clear();
            }
            _ => {
                change.tried.extend(tried);
                change.tried.drain(..change.tried.len().saturating_sub(MAX_TRIED));
            }
        }
        save(&file, &saved)?;
    }
    Ok(look(p, &v, &saved.changes[at], &saved))
}

/// The tests that were first seen in one of these runs or later, and that aren't of another change.
fn candidates(v: &TestsView, tried: &[Tried], number: u32, saved: &Saved) -> Vec<TestName> {
    let taken = |n: &TestName| saved.changes.iter().any(|c| c.number != number && c.test.as_ref() == Some(n));
    let mut list = vec![];
    for s in &v.suites {
        let Some(from) = tried.iter().filter(|t| t.folder == s.folder).filter_map(|t| s.runs.iter().position(|r| r.at == t.at)).min()
        else {
            continue;
        };
        list.extend(s.tests.iter().filter(|t| first(t) >= from).map(|t| name_of(s, t)).filter(|n| !taken(n)));
    }
    list
}

/// The first run that had it.
fn first(t: &TestState) -> usize {
    t.came.find(|c| c != '-').unwrap_or(0)
}

fn name_of(s: &SuiteView, t: &TestState) -> TestName {
    TestName { folder: s.folder.clone(), file: t.file.clone(), name: t.name.clone() }
}

fn find<'a>(v: &'a TestsView, n: &TestName) -> Option<(&'a SuiteView, &'a TestState)> {
    let suite = v.suites.iter().find(|s| s.folder == n.folder)?;
    Some((suite, suite.tests.iter().find(|t| t.name == n.name && t.file == n.file)?))
}

/// The first rule that applies, from the top.
fn look(p: &Project, v: &TestsView, c: &Stored, saved: &Saved) -> TddChange {
    let mut change = TddChange {
        number: c.number,
        kind: c.kind,
        text: c.text.clone(),
        step: TddStep::Write,
        why: TddReason::NoTest,
        test: c.test.clone(),
        candidates: vec![],
        failed_at: None,
        passed_at: None,
        broke: vec![],
    };
    let found = c.test.as_ref().and_then(|n| find(v, n));
    if let Some((s, t)) = found {
        change.failed_at = t.came.find('f').map(|n| s.runs[n].at);
        change.passed_at = (t.signal == Signal::Passes).then_some(t.since);
    }
    (change.step, change.why) = match (&c.test, found) {
        (_, Some((s, t))) => step_of(c, s, t),
        _ if c.done => (TddStep::Done, TddReason::Done),
        (Some(n), None) if is_written(p, n) => (TddStep::Run, TddReason::NoReport),
        (Some(_), None) => (TddStep::Choose, TddReason::Gone),
        (None, None) => {
            change.candidates = candidates(v, &c.tried, c.number, saved);
            without_test(v, c, change.candidates.len())
        }
    };
    if let (Some((s, own)), TddStep::Pass | TddStep::Tidy) = (found, change.step) {
        let start = s.runs[first(own)].at;
        let others = s.tests.iter().filter(|t| t.signal == Signal::Broke && t.since >= start && *t != own);
        change.broke = others.map(|t| name_of(s, t)).collect();
    }
    change
}

fn step_of(c: &Stored, s: &SuiteView, t: &TestState) -> (TddStep, TddReason) {
    let fails = matches!(t.signal, Signal::Broke | Signal::Fails);
    let stuck = s.last.as_ref().is_some_and(|r| r.result == RunResult::NotCompiled || (t.left_out && !r.broken.is_empty()));
    // The ones that didn't compile say nothing about which tests there were.
    let without = |r: &super::RunMark| !matches!(r.result, RunResult::NotCompiled | RunResult::Unclear);
    match t.signal {
        _ if c.done && fails => (TddStep::Fix, TddReason::FailsAgain),
        _ if c.done => (TddStep::Done, TddReason::Done),
        _ if !s.changed.is_empty() => (TddStep::Run, TddReason::Changed),
        _ if stuck => (TddStep::Compile, TddReason::NotCompiled),
        Signal::Broke => (TddStep::Pass, TddReason::FailsAgain),
        Signal::Fails => (TddStep::Pass, TddReason::Fails),
        Signal::Skipped => (TddStep::Check, TddReason::Skipped),
        Signal::Passes if t.came.contains('f') => (TddStep::Tidy, TddReason::Passed),
        Signal::Passes if s.runs[..first(t)].iter().any(without) => (TddStep::Check, TddReason::NeverFailed),
        Signal::Passes => (TddStep::Tidy, TddReason::AlreadyPassed),
    }
}

/// Nobody knows yet which one is its test. The last run that was saved for it may say why.
fn without_test(v: &TestsView, c: &Stored, candidates: usize) -> (TddStep, TddReason) {
    let last = c.tried.last().and_then(|t| {
        let suite = v.suites.iter().find(|s| s.folder == t.folder)?;
        Some((suite, suite.runs.iter().position(|r| r.at == t.at)?))
    });
    let Some((s, at)) = last else { return (TddStep::Write, TddReason::NoTest) };
    let is_last = at + 1 == s.runs.len();
    match s.runs[at].result {
        RunResult::NotCompiled if is_last && !s.changed.is_empty() => (TddStep::Run, TddReason::Changed),
        RunResult::NotCompiled if is_last => (TddStep::Compile, TddReason::NotCompiled),
        _ if candidates == 0 => (TddStep::Choose, TddReason::NoneNew),
        _ if at == 0 => (TddStep::Choose, TddReason::FirstRun),
        _ => (TddStep::Choose, TddReason::SeveralNew),
    }
}

/// No run that is kept has it, but it may be written.
fn is_written(p: &Project, n: &TestName) -> bool {
    super::history::still_there(p, n.file.as_deref(), &n.name, &mut Default::default())
}

/* ===== What is asked of the agent ===== */

/// What comes next in a change: its title and its text.
pub(super) fn next(p: &Project, personal: &Path, v: &TestsView, number: u32, l: Language) -> Result<(String, String), Error> {
    let (_, saved) = load(p, personal)?;
    let stored = saved.changes.iter().find(|c| c.number == number).ok_or_else(|| missing(number))?;
    let c = look(p, v, stored, &saved);
    let found = c.test.as_ref().and_then(|n| find(v, n));
    let name = c.test.as_ref().map(|t| t.name.as_str()).unwrap_or_default();
    let (what, text) = match (c.step, found) {
        (TddStep::Done, _) => {
            return Err(Error::Tests(say!("Ese cambio ya está terminado.", "That change is already done.")));
        }
        (TddStep::Fix, Some((s, t))) => return Ok((write_in!(l, "Arreglar: {}", "Fix: {}", name), fix(s, t, l))),
        (TddStep::Compile, _) => {
            let folder = c.test.as_ref().map(|t| &t.folder).or(stored.tried.last().map(|t| &t.folder));
            let suite = v.suites.iter().find(|s| Some(&s.folder) == folder);
            // While it has no test, the next run may bring it.
            let text = suite.and_then(|s| compile(s, c.test.is_none().then_some(number), l));
            (l.of("Arreglar lo que no compila", "Fix what doesn't compile"), text.unwrap_or_default())
        }
        (TddStep::Run, _) => {
            let folder = c.test.as_ref().map(|t| &t.folder).or(stored.tried.last().map(|t| &t.folder));
            let suite = v.suites.iter().find(|s| Some(&s.folder) == folder);
            (l.of("Correr las pruebas", "Run the tests"), run(suite, &c, l))
        }
        (TddStep::Check, Some((_, t))) => (l.of("Revisar la prueba", "Check the test"), check(&c, t, found, l)),
        (TddStep::Pass, Some((s, t))) => (l.of("Hacer que pase", "Make it pass"), pass(&c, s, t, l)),
        (TddStep::Tidy, Some((s, _))) => (l.of("Ordenar el código", "Tidy the code"), tidy(&c, s, &code_of(p, personal, &s.folder, &c), l)),
        _ => (l.of("Escribir la prueba", "Write the test"), write(c.kind, &c.text, number, v, l)),
    };
    Ok((format!("{what}: {}", short(&c.text)), text))
}

/// The same that the change would ask for once it is added.
pub(super) fn first_of(p: &Project, personal: &Path, v: &TestsView, new: &NewTddChange, l: Language) -> Result<(String, String), Error> {
    let number = load(p, personal)?.1.last + 1;
    let written = new.text.trim();
    let text = match (written.is_empty(), new.kind) {
        (false, _) => written,
        (true, ChangeKind::New) => l.of("(aquí va lo que debe pasar)", "(what has to happen goes here)"),
        (true, ChangeKind::Bug) => l.of("(aquí va qué pasa y qué debería pasar)", "(what happens and what should happen goes here)"),
    };
    let title = format!("{}: {}", l.of("Escribir la prueba", "Write the test"), short(text));
    Ok((title, write(new.kind, text, number, v, l)))
}

fn write(kind: ChangeKind, text: &str, number: u32, v: &TestsView, l: Language) -> String {
    let told = told(text);
    let first = match kind {
        ChangeKind::New => write_in!(
            l,
            "Vamos a construir esto:{told}\n\nEscribe solo la prueba, todavía no el código. Córrela y comprueba que falla porque falta \
             hacerlo, no por un error al escribirla.",
            "We are going to build this:{told}\n\nWrite only the test, not the code yet. Run it and check that it fails because this isn't \
             done, not because of a mistake in the test."
        ),
        ChangeKind::Bug => write_in!(
            l,
            "Hay una falla:{told}\n\nEscribe una prueba que la repita. Córrela y comprueba que falla por eso. Todavía no corrijas el código.",
            "There is a bug:{told}\n\nWrite a test that repeats it. Run it and check that it fails because of that. Don't correct the code yet."
        ),
    };
    format!("{first}\n\n{}", ends_anywhere(v, number, l))
}

/// It isn't known in which folder the test will be.
fn ends_anywhere(v: &TestsView, number: u32, l: Language) -> String {
    const MOST: usize = 6;
    let known: Vec<&SuiteView> = v.suites.iter().filter(|s| !s.save.is_empty()).collect();
    match &known[..] {
        [] => write_in!(
            l,
            "Al terminar, corre las pruebas y guarda el reporte con `--change {number}`. `ai-orchestra tests` dice cómo.",
            "When you finish, run the tests and save the report with `--change {number}`. `ai-orchestra tests` says how."
        ),
        [only] if v.loose.is_empty() => ends(Some(only), Some(number), l),
        _ => {
            let place = |s: &SuiteView| if s.folder.is_empty() { l.of("la raíz", "the root").into() } else { format!("`{}`", s.folder) };
            let mut parts = vec![
                l.of(
                    "Al terminar, corre las pruebas de la carpeta donde la escribiste y guarda el reporte.",
                    "When you finish, run the tests of the folder where you wrote it and save the report.",
                )
                .to_string(),
            ];
            parts.extend(known.iter().take(MOST).map(|s| {
                write_in!(l, "En {}:\n{}", "In {}:\n{}", place(s), super::prepare::commands(&super::prepare::for_change(&s.save, number)))
            }));
            if known.len() > MOST || !v.loose.is_empty() {
                parts.push(write_in!(
                    l,
                    "Si es otra, `ai-orchestra tests` dice cómo: al guardar, agrega `--change {number}`.",
                    "If it is another one, `ai-orchestra tests` says how: when you save it, add `--change {number}`."
                ));
            }
            parts.join("\n\n")
        }
    }
}

fn check(c: &TddChange, t: &TestState, found: Option<(&SuiteView, &TestState)>, l: Language) -> String {
    let (place, told) = (in_file(t, l), told(&c.text));
    let look =
        write_in!(l, "Revisa `{}`{place}. Debería comprobar esto:{told}", "Look at `{}`{place}. It should check this:{told}", t.name);
    let why = if c.why == TddReason::Skipped {
        l.of(
            "La herramienta la salta, así que no comprueba nada. Dime por qué está así antes de cambiarla.",
            "The tool skips it, so it checks nothing. Tell me why it is like that before you change it.",
        )
    } else {
        l.of(
            "Pasó desde la primera vez, así que puede no estar comprobando nada. Corrígela para que falle si el código está mal, y \
             demuéstramelo. No cambies el código.",
            "It passed from the first time, so it may not be checking anything. Correct it so that it fails if the code is wrong, and show me \
             that it does. Don't change the code.",
        )
    };
    [look, why.into(), ends(found.map(|(s, _)| s), None, l)].join("\n\n")
}

fn pass(c: &TddChange, s: &SuiteView, t: &TestState, l: Language) -> String {
    let (place, told) = (in_file(t, l), told(&c.text));
    let mut parts =
        vec![write_in!(l, "Haz que pase `{}`{place}. Comprueba esto:{told}", "Make `{}`{place} pass. It checks this:{told}", t.name)];
    parts.extend(said(t.message.as_deref().unwrap_or_default(), l));
    parts.extend(careful(c, l));
    parts.push(l.of("Haz lo mínimo y no cambies la prueba.", "Do as little as possible and don't change the test.").into());
    parts.push(ends(Some(s), None, l));
    parts.join("\n\n")
}

fn tidy(c: &TddChange, s: &SuiteView, code: &[String], l: Language) -> String {
    let name = c.test.as_ref().map(|t| t.name.as_str()).unwrap_or_default();
    let what = listed(code, l).unwrap_or_else(|| l.of("el código que la hace pasar", "the code that makes it pass").into());
    let mut parts = vec![write_in!(
        l,
        "`{name}` ya pasa. Ordena {what} sin cambiar lo que hace: nombres claros, nada repetido y nada de más.",
        "`{name}` passes now. Tidy {what} without changing what it does: clear names, nothing repeated and nothing extra."
    )];
    parts.extend(careful(c, l));
    parts.push(l.of("Si ya está bien, dímelo y no lo toques.", "If it is fine already, tell me and leave it alone.").into());
    parts.push(ends(Some(s), None, l));
    parts.join("\n\n")
}

fn run(s: Option<&SuiteView>, c: &TddChange, l: Language) -> String {
    let place = s.map(|s| within(&s.folder, l)).unwrap_or_default();
    let mut parts = vec![write_in!(
        l,
        "Corre las pruebas{place} y guarda el reporte. Todavía no cambies nada.",
        "Run the tests{place} and save the report. Don't change anything yet."
    )];
    let lines = s.filter(|s| !s.save.is_empty()).map(|s| match &c.test {
        Some(_) => s.save.clone(),
        None => super::prepare::for_change(&s.save, c.number),
    });
    parts.push(match lines {
        Some(lines) => super::prepare::commands(&lines),
        None => l.of("`ai-orchestra tests` dice cómo.", "`ai-orchestra tests` says how.").into(),
    });
    parts.push(match &c.test {
        Some(t) => write_in!(l, "Después dime cómo salió `{}`.", "Then tell me how `{}` came out.", t.name),
        None => l.of("Después dime cómo salieron.", "Then tell me how they came out.").into(),
    });
    parts.join("\n\n")
}

/// Making one pass may break another.
fn careful(c: &TddChange, l: Language) -> Option<String> {
    let names: Vec<String> = c.broke.iter().map(|t| t.name.clone()).collect();
    let which = listed(&names, l)?;
    Some(if names.len() == 1 {
        write_in!(
            l,
            "Ojo: en el camino se rompió {which}. Al terminar deben pasar las dos.",
            "Careful: along the way {which} broke. When you finish, both have to pass."
        )
    } else {
        write_in!(
            l,
            "Ojo: en el camino se rompieron {which}. Al terminar deben pasar todas.",
            "Careful: along the way {which} broke. When you finish, all of them have to pass."
        )
    })
}

fn in_file(t: &TestState, l: Language) -> String {
    match (&t.file, t.line) {
        (Some(f), Some(n)) => write_in!(l, ", en `{f}`, línea {n}", ", in `{f}`, line {n}"),
        (Some(f), None) => write_in!(l, ", en `{f}`", ", in `{f}`"),
        _ => String::new(),
    }
}

/// What changed between the run where it failed and the one where it passed, without the tests.
fn code_of(p: &Project, personal: &Path, folder: &str, c: &TddChange) -> Vec<String> {
    let (Some(red), Some(green)) = (c.failed_at, c.passed_at) else { return vec![] };
    let (runs, _) = Shelf::of(p, personal).runs();
    let between = runs.iter().filter(|k| k.run.folder == folder && k.run.at > red && k.run.at <= green);
    let changed: BTreeSet<&String> = between.filter_map(|k| k.run.changed.as_ref()).flatten().collect();
    changed.into_iter().filter(|f| p.files.get(*f).is_some_and(|f| f.language.is_some() && !is_test(f))).cloned().collect()
}

/// What the person wrote, at the end of a sentence. With several lines, or with something that would open a block, as a quote.
fn told(text: &str) -> String {
    if text.contains('\n') || ["```", "~~~"].iter().any(|f| text.contains(f)) {
        return format!("\n\n{}", open_quote(&text.lines().collect::<Vec<_>>()));
    }
    format!(" {text}{}", if text.ends_with(['.', '!', '?', '…']) { "" } else { "." })
}

fn short(text: &str) -> String {
    let line = text.lines().next().unwrap_or_default().trim();
    if line.chars().count() <= MAX_TITLE {
        line.into()
    } else {
        line.chars().take(MAX_TITLE - 1).collect::<String>().trim_end().to_string() + "…"
    }
}

/* ===== The file ===== */

fn clean(text: &str) -> Result<String, Error> {
    let text = text.replace("\r\n", "\n").trim().to_string();
    if text.is_empty() {
        return Err(Error::Tests(say!("Escribe qué debe pasar.", "Write what has to happen.")));
    }
    if text.chars().count() > MAX_TEXT {
        return Err(Error::Tests(say!(
            "Es demasiado largo para un solo cambio: caben {MAX_TEXT} letras.",
            "It is too long for a single change: {MAX_TEXT} characters fit."
        )));
    }
    Ok(text)
}

fn missing(number: u32) -> Error {
    Error::Tests(say!("El cambio {number} ya no está.", "There is no change {number}."))
}

pub(super) fn load(p: &Project, personal: &Path) -> Result<(PathBuf, Saved), Error> {
    let name = &files::fingerprint(p.root().as_os_str().as_encoded_bytes())[..16];
    let mine = personal.join(CHANGES).join(format!("{name}.toml"));
    let here = kept::folder(p.root(), CHANGES).map(|f| f.join("tdd.toml"));
    // They are the person's words: if they can't be read, nothing is written over them.
    let (file, mut saved) = kept::load(mine.clone(), here, join, |file, e| {
        Error::Tests(say!("No pude leer tus cambios, en {}: {e}", "Couldn't read your changes, in {}: {e}", file.display()))
    })?;
    // In the project it would say where it is in this computer.
    saved.project = if file == mine { p.root().display().to_string() } else { String::new() };
    // Somebody may have edited it.
    saved.last = saved.changes.iter().map(|c| c.number).fold(saved.last, u32::max);
    Ok((file, saved))
}

/// Two that were apart, one from each computer. A number that is taken is changed for a new one.
fn join(all: &mut Saved, more: Saved) {
    let highest = |s: &Saved| s.changes.iter().map(|c| c.number).fold(s.last, u32::max);
    all.last = highest(all).max(highest(&more));
    for mut c in more.changes {
        if let Some(same) = all.changes.iter().find(|x| x.number == c.number) {
            if same.text == c.text {
                continue;
            }
            all.last += 1;
            c.number = all.last;
        }
        all.changes.push(c);
    }
}

fn save(file: &Path, saved: &Saved) -> Result<(), Error> {
    let fail = |e: &dyn std::fmt::Display| Error::Save(format!("{}: {e}", file.display()));
    let text = toml::to_string(saved).map_err(|e| fail(&e))?;
    kept::write(file, &text).map_err(|e| fail(&e))
}
