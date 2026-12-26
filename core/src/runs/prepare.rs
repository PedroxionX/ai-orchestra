//! What is asked of an agent about the tests, with the exact lines to run them and keep the report. The window and the
//! terminal both use this, so they give the same text.

use super::{NewTddChange, RunResult, Signal, SuiteView, TestState, TestsView, clock, tdd, view};
use crate::language::{Language, say, write_in};
use crate::model::Error;
use crate::notebook::Library;
use crate::project::Project;
use crate::specs::{PreparedStep, with_pieces};
use serde::Deserialize;
use std::path::Path;
use ts_rs::TS;

/// The piece that these texts carry unless somebody takes it out.
const USUAL: &str = "tdd";
/// Of the files that changed, and of what didn't compile: with more than these, a list doesn't help.
const MAX_LISTED: usize = 6;
/// Of what the tool said.
const MAX_LINES: usize = 40;

/// What a person wants to ask for.
#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum TestsTask {
    /// To correct what makes a test fail.
    Fix { folder: String, file: Option<String>, name: String },
    /// To correct what doesn't compile or can't be loaded in the last run of a folder.
    Compile { folder: String },
    /// The first test of a file that has none.
    Cover { path: String },
    /// What comes next in a change that is built with tests first.
    Change { number: u32 },
    /// The same for one that isn't added yet.
    NewChange(NewTddChange),
    /// To run them all again.
    Run,
    /// To choose how to test a project without any.
    Start,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct TestsRequest {
    pub task: TestsTask,
    pub pieces: Vec<String>,
}

/// It may not be in the user's notebook, or they may have broken it.
pub fn usual_pieces(library: &Library) -> Vec<String> {
    library.new_block(USUAL).filter(|b| b.errors.is_empty()).map(|_| USUAL.to_string()).into_iter().collect()
}

pub fn prepare(p: &Project, personal: &Path, library: &Library, asked: &TestsRequest) -> Result<PreparedStep, Error> {
    let (v, l) = (view(p, personal)?, p.language());
    let (title, text) = match &asked.task {
        TestsTask::Fix { folder, file, name } => {
            let suite = suite_in(&v, folder)?;
            let test = suite.tests.iter().find(|t| t.name == *name && t.file == *file);
            let test = test.filter(|t| matches!(t.signal, Signal::Broke | Signal::Fails)).ok_or_else(|| {
                Error::Tests(say!(
                    "`{name}` no falla en la última corrida que la tuvo.",
                    "`{name}` doesn't fail in the last run that had it."
                ))
            })?;
            (write_in!(l, "Arreglar: {}", "Fix: {}", name), fix(suite, test, l))
        }
        TestsTask::Compile { folder } => {
            let suite = suite_in(&v, folder)?;
            let text = compile(suite, None, l).ok_or_else(|| {
                Error::Tests(say!("En la última corrida todo se pudo cargar.", "In the last run everything could be loaded."))
            })?;
            (write_in!(l, "Arreglar lo que no compila", "Fix what doesn't compile"), text)
        }
        TestsTask::Cover { path } => {
            let file = p.files.get(path).ok_or_else(|| Error::Unavailable(path.clone()))?;
            let suite = v.suites.iter().filter(|s| crate::paths::inside(&file.path, &s.folder)).max_by_key(|s| s.folder.len());
            (write_in!(l, "Primera prueba de {}", "First test of {}", crate::paths::name(path)), cover(path, suite, l))
        }
        TestsTask::Change { number } => tdd::next(p, personal, &v, *number, l)?,
        TestsTask::NewChange(new) => tdd::first_of(p, personal, &v, new, l)?,
        TestsTask::Run => (l.of("Correr las pruebas", "Run the tests").into(), run(&v, l)),
        TestsTask::Start => (l.of("Empezar con las pruebas", "Start testing").into(), start(l)),
    };
    let (body, preview) = with_pieces(None, vec![text], 0, &asked.pieces, library)?;
    Ok(PreparedStep { title, command: None, body, preview })
}

fn suite_in<'a>(v: &'a TestsView, folder: &str) -> Result<&'a SuiteView, Error> {
    v.suites.iter().find(|s| s.folder == folder).ok_or_else(|| Error::Unavailable(folder.into()))
}

pub(super) fn fix(s: &SuiteView, t: &TestState, l: Language) -> String {
    let mut parts = vec![];
    if !s.changed.is_empty() {
        let command = s.command.as_ref().map(|c| format!(" `{c}`")).unwrap_or_default();
        parts.push(write_in!(
            l,
            "El código cambió después de la última corrida. Corre primero{command}{}. Si ya pasa, dímelo y no cambies nada.",
            "The code changed after the last run. First run{command}{}. If it passes now, tell me and change nothing.",
            within(&s.folder, l)
        ));
    }
    let place = match (&t.file, t.line) {
        (Some(f), Some(n)) => write_in!(l, ", en `{f}`, línea {n}", ", in `{f}`, line {n}"),
        (Some(f), None) => write_in!(l, ", en `{f}`", ", in `{f}`"),
        _ => String::new(),
    };
    parts.push(write_in!(l, "Arregla lo que hace fallar `{}`{place}.", "Fix what makes `{}` fail{place}.", t.name));
    parts.extend(said(t.message.as_deref().unwrap_or_default(), l));
    if let Some(at) = t.passed_at {
        let changed = listed(&t.changed, l);
        parts.push(match changed {
            Some(c) => write_in!(l, "Pasaba el {}. Después cambió {c}.", "It passed on {}. Then {c} changed.", clock(at)),
            None => write_in!(
                l,
                "Pasaba el {}, y desde entonces no cambió ningún archivo de esa carpeta.",
                "It passed on {}, and no file of that folder has changed since.",
                clock(at)
            ),
        });
    }
    if t.wavers {
        parts.push(
            l.of(
                "Con este mismo código ha pasado y ha fallado: puede depender de otra cosa, como el orden o la hora.",
                "With this same code it has passed and failed: it may depend on something else, such as the order or the time.",
            )
            .into(),
        );
    }
    parts.push(
        l.of(
            "Corrige el código, no la prueba. Si la que está mal es la prueba, dímelo antes de cambiarla.",
            "Correct the code, not the test. If the test is what's wrong, tell me before you change it.",
        )
        .into(),
    );
    parts.push(ends(Some(s), None, l));
    parts.join("\n\n")
}

/// `change` is the one that the next run may bring a test for.
pub(super) fn compile(s: &SuiteView, change: Option<u32>, l: Language) -> Option<String> {
    let last = s.last.as_ref().filter(|r| !r.broken.is_empty())?;
    let mut parts = vec![if last.result == RunResult::NotCompiled {
        write_in!(
            l,
            "Las pruebas{} no se pudieron correr: el código no compila o no carga. No es que fallen.",
            "The tests{} couldn't run: the code doesn't compile or load. It isn't that they fail.",
            within(&s.folder, l)
        )
    } else {
        write_in!(
            l,
            "Algunas pruebas{} no se corrieron, porque su archivo no carga. No es que fallen.",
            "Some tests{} didn't run, because their file doesn't load. It isn't that they fail.",
            within(&s.folder, l)
        )
    }];
    for b in last.broken.iter().take(MAX_LISTED) {
        if !b.file.is_empty() {
            parts.push(match b.line {
                Some(n) => write_in!(l, "En `{}`, línea {n}:", "In `{}`, line {n}:", b.file),
                None => write_in!(l, "En `{}`:", "In `{}`:", b.file),
            });
        }
        parts.extend(quoted(&b.message));
    }
    if last.broken.len() > MAX_LISTED {
        let more = last.broken.len() - MAX_LISTED;
        parts.push(write_in!(l, "Y {more} más, que salen al correrlas.", "And {more} more, which come out when they run."));
    }
    parts.push(l.of("Cambia solo lo necesario para que se puedan correr.", "Change only what is needed so that they can run.").into());
    parts.push(ends(Some(s), change, l));
    Some(parts.join("\n\n"))
}

fn cover(path: &str, s: Option<&SuiteView>, l: Language) -> String {
    [
        write_in!(
            l,
            "Ninguna prueba nombra `{path}`. Léelo y dime qué convendría comprobar primero y por qué.",
            "No test names `{path}`. Read it and tell me what would be worth checking first, and why."
        ),
        l.of("Cuando te diga cuál, escribe solo esa prueba.", "When I tell you which one, write only that test.").into(),
        ends(s, None, l),
    ]
    .join("\n\n")
}

fn run(v: &TestsView, l: Language) -> String {
    let known = v.suites.iter().filter(|s| !s.save.is_empty());
    let mut lines: Vec<String> = known
        .map(|s| {
            let place = if s.folder.is_empty() { l.of("la raíz", "the root").into() } else { format!("`{}`", s.folder) };
            write_in!(l, "En {place}:\n{}", "In {place}:\n{}", commands(&s.save))
        })
        .collect();
    if !v.loose.is_empty() || lines.is_empty() {
        let files = listed(&v.loose, l).map(|f| write_in!(l, " de {f}", " of {f}")).unwrap_or_default();
        lines.push(write_in!(
            l,
            "Las pruebas{files} no dicen con qué se corren. Averígualo, y `ai-orchestra tests` te dice cómo guardar su reporte.",
            "The tests{files} don't say how they are run. Find out, and `ai-orchestra tests` tells you how to save their report."
        ));
    }
    let first = l.of(
        "Corre las pruebas del proyecto y guarda el reporte de cada una. Todavía no corrijas nada.",
        "Run the tests of the project and save the report of each one. Don't correct anything yet.",
    );
    let last = l.of("Al final dime cuántas pasaron y cuáles fallaron.", "At the end, tell me how many passed and which ones failed.");
    [first.to_string(), lines.join("\n\n"), last.into()].join("\n\n")
}

fn start(l: Language) -> String {
    l.of(
        "Este proyecto no tiene pruebas. Dime con qué herramienta conviene probarlo, por qué y qué habría que instalar. Propón también \
         cuáles serían las primeras tres pruebas.\n\nNo instales ni escribas nada hasta que te conteste.",
        "This project has no tests. Tell me which tool would be good to test it with, why, and what would have to be installed. Also \
         propose which the first three tests would be.\n\nDon't install or write anything until I answer.",
    )
    .into()
}

/// Empty in the root.
pub(super) fn within(folder: &str, l: Language) -> String {
    if folder.is_empty() { String::new() } else { write_in!(l, " en `{folder}`", " in `{folder}`") }
}

/// As Markdown writes what is meant to be copied.
pub(super) fn commands(lines: &[String]) -> String {
    lines.iter().map(|c| format!("    {c}")).collect::<Vec<_>>().join("\n")
}

/// The lines that save a run, so that it is known which change it is for.
pub(super) fn for_change(lines: &[String], number: u32) -> Vec<String> {
    let mut lines = lines.to_vec();
    if let Some(last) = lines.last_mut() {
        *last += &format!(" --change {number}");
    }
    lines
}

pub(super) fn ends(s: Option<&SuiteView>, change: Option<u32>, l: Language) -> String {
    match s.filter(|s| !s.save.is_empty()) {
        Some(s) => write_in!(
            l,
            "Al terminar, corre las pruebas{} y guarda el reporte:\n{}",
            "When you finish, run the tests{} and save the report:\n{}",
            within(&s.folder, l),
            commands(&change.map_or_else(|| s.save.clone(), |n| for_change(&s.save, n)))
        ),
        None => l
            .of(
                "Al terminar, corre las pruebas y guarda el reporte. `ai-orchestra tests` dice cómo.",
                "When you finish, run the tests and save the report. `ai-orchestra tests` says how.",
            )
            .into(),
    }
}

pub(super) fn said(message: &str, l: Language) -> Vec<String> {
    let text = quoted(message);
    let title = l.of("Esto dijo la herramienta:", "This is what the tool said:");
    text.map(|t| format!("{title}\n{t}")).into_iter().collect()
}

/// It comes from whatever the tests print: as a quote, nothing in it can be taken for a piece or for a title.
fn quoted(text: &str) -> Option<String> {
    let mut lines: Vec<&str> = text.trim_end().lines().collect();
    if lines.len() > MAX_LINES {
        lines.truncate(MAX_LINES);
        lines.push("[…]");
    }
    (!lines.is_empty()).then(|| open_quote(&lines))
}

pub(super) fn open_quote(lines: &[&str]) -> String {
    // It may print something that opens a block of its own, even one that names a piece: further in, it opens nothing.
    let opens = lines.iter().any(|t| ["```", "~~~"].iter().any(|f| t.contains(f)));
    let margin = if opens { ">     " } else { "> " };
    lines.iter().map(|t| format!("{margin}{t}").trim_end().to_string()).collect::<Vec<_>>().join("\n")
}

/// `a`, `b` y 3 más.
pub(super) fn listed(files: &[String], l: Language) -> Option<String> {
    let mut names: Vec<String> = files.iter().take(MAX_LISTED).map(|f| format!("`{f}`")).collect();
    if files.len() > MAX_LISTED {
        let more = files.len() - MAX_LISTED;
        names.push(write_in!(l, "{more} más", "{more} more"));
    }
    match &names[..] {
        [] => None,
        [rest @ .., last] if !rest.is_empty() => Some(format!("{} {} {last}", rest.join(", "), l.of("y", "and"))),
        _ => Some(names.concat()),
    }
}
