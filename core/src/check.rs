//! What is out of place in a project: what its guides get wrong, what the app keeps that is old or broken, and what an
//! agent left somewhere else. It only looks: it writes nothing and runs nothing, not even Git.

use crate::architecture;
use crate::detect::Rules;
use crate::language::say;
use crate::logbook::{self, LogField};
use crate::model::{Error, Severity};
use crate::notebook::showcase::{self, MockupProblem, MockupState};
use crate::notebook::{Diagnostic, Notebooks, Origin, PromptState};
use crate::paths;
use crate::places::{self, DRAFTS, FOLDER, GUIDE, INDEX, MOCKUPS};
use crate::prepare;
use crate::project::Project;
use crate::work;
use std::collections::BTreeSet;

/// Something to fix or, if it is a warning, to look at.
#[derive(Debug, Clone, PartialEq)]
pub struct Finding {
    pub severity: Severity,
    /// File or folder, from the root of the project.
    pub path: String,
    pub line: Option<usize>,
    pub message: String,
    pub fix: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Checked {
    /// The ones to fix go first.
    pub findings: Vec<Finding>,
    /// Other projects inside this one: each is checked from its own folder.
    pub apart: Vec<String>,
}

impl Checked {
    /// Warnings don't count: a person decides about them.
    pub fn is_right(&self) -> bool {
        self.findings.iter().all(|f| f.severity != Severity::Error)
    }
}

pub fn check(p: &Project, notebooks: &Notebooks) -> Result<Checked, Error> {
    let apart: Vec<String> = p.folders.iter().filter(|f| !f.is_empty() && places::is_project(&p.root().join(f))).cloned().collect();
    // What somebody else wrote isn't corrected here.
    let rules = Rules::load()?;
    let foreign = |path: &str| paths::folder(path).split('/').any(|c| rules.is_foreign(c));
    let mut v: Vec<Finding> = p
        .issues
        .iter()
        .filter(|i| !apart.iter().any(|a| paths::inside(&i.path, a)) && !foreign(&i.path))
        .map(|i| Finding { severity: i.severity, path: i.path.clone(), line: i.line, message: i.message.clone(), fix: i.fix.clone() })
        .collect();
    stray_files(p, &mut v);
    // Without the folder there is nothing of the app to look after.
    if places::is_project(p.root()) {
        preparation(p, &mut v);
        drawing(p, &mut v)?;
        notebook(p, notebooks, &mut v);
        cards(p, notebooks, &mut v);
    }
    mockups(p, notebooks, &apart, &mut v);
    unfinished_rows(p, notebooks, &mut v);
    v.sort_by(|a, b| (a.severity, &a.path, a.line).cmp(&(b.severity, &b.path, b.line)));
    Ok(Checked { findings: v, apart })
}

fn warning(path: &str, message: String, fix: String) -> Finding {
    Finding { severity: Severity::Warning, path: path.into(), line: None, message, fix }
}

fn of(path: &str, severity: Severity, d: Diagnostic) -> Finding {
    Finding { severity, path: path.into(), line: d.line.map(|l| l as usize), message: d.message, fix: d.fix }
}

/// What agents write to propose it, and left in the root.
fn stray_files(p: &Project, v: &mut Vec<Finding>) {
    for path in p.files.keys().filter(|f| !f.contains('/')) {
        let ours = match path.as_str() {
            "INDICE.md" | "arquitectura.toml" | "red.toml" => true,
            f if f.ends_with(".md") => p.read(path).is_ok_and(|t| is_draft(&t.text)),
            _ => false,
        };
        if ours {
            v.push(warning(
                path,
                say!("Es un borrador y está en la raíz del proyecto.", "It's a draft, and it's in the root of the project."),
                say!(
                    "Si ya se propuso, bórralo. Si no, muévelo a `{DRAFTS}/` y proponlo con `ai-orchestra propose`.",
                    "If it was already proposed, delete it. If not, move it to `{DRAFTS}/` and propose it with `ai-orchestra propose`."
                ),
            ));
        }
    }
}

/// The header that pieces and prompts have.
fn is_draft(text: &str) -> bool {
    let mut lines = text.trim_start_matches('\u{feff}').lines();
    lines.next() == Some("+++")
        && lines.take_while(|l| *l != "+++").any(|l| l.split_once('=').is_some_and(|(key, _)| key.trim() == "formato"))
}

fn preparation(p: &Project, v: &mut Vec<Finding>) {
    let init = || say!("Una persona corre `ai-orchestra init` y acepta.", "A person runs `ai-orchestra init` and accepts.");
    if places::must_move_first(p.root()).is_some() {
        let fix = say!("Una persona corre `ai-orchestra migrate` y acepta.", "A person runs `ai-orchestra migrate` and accepts.");
        return v.push(warning(".cuaderno", say!("Es la carpeta con el nombre anterior.", "It's the folder with the earlier name."), fix));
    }
    let there = |path: &str| p.root().join(path).exists();
    if !there(INDEX) {
        let what = say!("No hay índice: un agente no sabe dónde trabajar.", "There is no index: an agent doesn't know where to work.");
        v.push(warning(INDEX, what, init()));
    }
    if !there(GUIDE) {
        let what = say!("Falta la guía para usar y proponer piezas.", "The guide to use and propose pieces is missing.");
        v.push(warning(GUIDE, what, init()));
    } else if prepare::has_an_earlier_guide(p) {
        let what = say!("Es la guía de una versión anterior.", "It's the guide of an earlier version.");
        v.push(warning(GUIDE, what, init()));
    }
}

fn drawing(p: &Project, v: &mut Vec<Finding>) -> Result<(), Error> {
    let seen = architecture::view(p)?;
    v.extend(seen.errors.into_iter().map(|d| of(architecture::PATH, Severity::Error, d)));
    let changed = seen.drawing.map(|d| d.outdated).unwrap_or_default();
    if !changed.is_empty() {
        let list = changed.iter().map(|f| format!("`{f}`")).collect::<Vec<_>>().join(", ");
        v.push(warning(
            architecture::PATH,
            say!(
                "Puede estar desactualizado. Desde que se hizo cambió {list}.",
                "It may be out of date. Changed since it was made: {list}."
            ),
            say!("`ai-orchestra architecture` da el texto para corregirlo.", "`ai-orchestra architecture` gives the text to correct it."),
        ));
    }
    Ok(())
}

/// Only the project's: what is wrong in the personal one isn't of this project.
fn notebook(p: &Project, notebooks: &Notebooks, v: &mut Vec<Finding>) {
    let folder = places::in_project(p.root()).notebook;
    for s in notebooks.pieces().into_iter().filter(|s| s.origin == Origin::Project) {
        let path = format!("{folder}/piezas/{}.md", s.name);
        v.extend(s.content.err().into_iter().flatten().map(|d| of(&path, Severity::Error, d)));
    }
    let library = notebooks.library();
    for s in notebooks.prompts().into_iter().filter(|s| s.origin == Origin::Project) {
        let path = format!("{folder}/prompts/{}.md", s.name);
        match s.content {
            Err(errors) => v.extend(errors.into_iter().map(|d| of(&path, Severity::Error, d))),
            // An archived one is not going to be used, and one that is being written may not be finished.
            Ok(prompt) if prompt.state != PromptState::Archived => {
                let errors = prompt.assemble(&library).err().unwrap_or_default();
                v.extend(errors.into_iter().map(|d| of(&path, Severity::Warning, d)));
            }
            Ok(_) => {}
        }
    }
}

/// The ones that nobody sees because they aren't understood, and the ones that two computers called the same.
fn cards(p: &Project, notebooks: &Notebooks, v: &mut Vec<Finding>) {
    let personal = notebooks.base(Origin::Personal).unwrap_or_default();
    let Some(seen) = work::view(p, &personal).ok().filter(|w| w.travels) else { return };
    for x in seen.problems {
        let fix = say!("Corrige su encabezado.", "Correct its header.");
        v.push(Finding { severity: Severity::Error, path: x.path, line: None, message: x.why, fix });
    }
    let repeated: BTreeSet<u32> = seen.cards.iter().filter(|c| c.repeated).map(|c| c.number).collect();
    v.extend(repeated.into_iter().map(|n| {
        warning(
            &format!("{FOLDER}/{}", work::FOLDER),
            say!("Hay más de una tarjeta {n}.", "There is more than one card {n}."),
            say!("Una persona le da otro número en Trabajo.", "A person gives it another number in Trabajo."),
        )
    }));
}

fn mockups(p: &Project, notebooks: &Notebooks, apart: &[String], v: &mut Vec<Finding>) {
    let personal = notebooks.base(Origin::Personal).unwrap_or_default();
    let has_folder = p.root().join(FOLDER).is_dir();
    for m in showcase::list(&personal, p).into_iter().filter(|m| m.state != MockupState::Discarded && !apart.contains(&m.project)) {
        if m.problem == Some(MockupProblem::Missing) {
            v.push(warning(
                &m.file,
                say!("Aquí estaba el mockup «{}», y ya no hay nada.", "The mockup \"{}\" was here, and there is nothing now.", m.title),
                say!(
                    "Si se movió, entrégalo otra vez desde donde está. Si ya no sirve, una persona lo descarta en Mockups.",
                    "If it was moved, deliver it again from where it is. If it's no longer useful, a person discards it in Mockups."
                ),
            ));
        } else if has_folder && !paths::inside(&m.file, MOCKUPS) {
            v.push(warning(
                &m.file,
                say!("El mockup «{}» está fuera de `{MOCKUPS}/`.", "The mockup \"{}\" is outside `{MOCKUPS}/`.", m.title),
                say!("Mueve su carpeta ahí y entrégalo otra vez.", "Move its folder there and deliver it again."),
            ));
        }
    }
}

/// Rows that say what was asked, but not what was done.
fn unfinished_rows(p: &Project, notebooks: &Notebooks, v: &mut Vec<Finding>) {
    let log = logbook::view(p, notebooks);
    if !log.exists {
        return;
    }
    let Some(table) = log.table else {
        let fix = say!(
            "Compárala con la que hace la aplicación en un proyecto nuevo.",
            "Compare it with the one the app makes in a new project."
        );
        return v.extend(log.problem.map(|why| warning(&log.path, why, fix)));
    };
    if !table.columns.iter().any(|c| c.field == LogField::Done) {
        return;
    }
    // The view goes from the newest to the oldest.
    for row in table.rows.iter().rev() {
        let cell = |f: LogField| row.cells.get(&f).map(|c| c.trim()).unwrap_or_default();
        if cell(LogField::Done).is_empty() && !cell(LogField::Asked).is_empty() {
            let name = if cell(LogField::Number).is_empty() { cell(LogField::Date) } else { cell(LogField::Number) };
            v.push(warning(
                &log.path,
                say!("La fila {name} dice qué se pidió, pero no qué se hizo.", "Row {name} says what was asked, but not what was done."),
                say!("Complétala, o di que no se hizo.", "Complete it, or say that it wasn't done."),
            ));
        }
    }
}
