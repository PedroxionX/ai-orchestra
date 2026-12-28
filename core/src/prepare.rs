//! Prepares a project for agents: says what it found, what it would write and what needs judgment.
//! Nothing is written until the user has seen every file and accepted.

use crate::claude;
use crate::detect::{Command, Does, Fact, MAX_ZONES, Places, Rules, tests_are_in, unnamed_task};
use crate::files;
use crate::index::{self, Index};
use crate::language::{Language, say, spoken, write_in};
use crate::links;
use crate::model::*;
use crate::paths;
use crate::places::{self, DRAFTS, GUIDE, INDEX};
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use ts_rs::TS;

const AGENTS: &str = "AGENTS.md";
/// The same one this project uses.
const GUIDE_SPANISH: &str = include_str!("../../config/CUADERNO.md");
const GUIDE_ENGLISH: &str = include_str!("../../config/CUADERNO.en.md");
/// Fingerprints of the guides that were copied before: a copy with one of them has nobody's changes.
const EARLIER_GUIDES: &str = include_str!("../../config/guias-anteriores.txt");

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Plan {
    pub findings: Vec<Finding>,
    /// Empty if the project already has everything.
    pub files: Vec<PlannedFile>,
    /// What accepting would do, in a few words.
    pub action: String,
    /// What the user should know before accepting.
    pub notes: Vec<String>,
    /// For the user's agent: what a program cannot know. `None` if nothing is left.
    pub assignment: Option<String>,
    /// Why nothing can be written yet.
    pub blocked: Option<String>,
}

/// Something found in the project, and where.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Finding {
    pub label: String,
    pub value: String,
    pub source: String,
    /// It was looked for and is not there.
    pub missing: bool,
}

/// A whole file as it would be.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PlannedFile {
    pub path: String,
    pub about: String,
    pub text: String,
    /// What happens to it: it is new or it gets some lines.
    pub change: String,
    /// Which lines are new, from 0, when the file already exists.
    pub added: Vec<usize>,
    /// Fingerprint of the current file. `None` if it does not exist.
    pub current: Option<String>,
}

impl PlannedFile {
    fn new(path: &str, about: String, text: String) -> Self {
        Self { path: path.into(), about, text, change: say!("Nuevo", "New"), added: vec![], current: None }
    }

    fn edited(path: String, about: String, text: String, added: Vec<usize>, hash: String) -> Self {
        let change = if added.len() == 1 {
            say!("Se agrega 1 línea", "Adds 1 line")
        } else {
            say!("Se agregan {} líneas", "Adds {} lines", added.len())
        };
        Self { path, about, text, change, added, current: Some(hash) }
    }
}

/// `asked` is the language for what it writes, if it is not the one the project already has.
pub fn plan(p: &Project, asked: Option<Language>) -> Result<Plan, Error> {
    let l = asked.unwrap_or(p.language());
    let rules = Rules::load()?;
    let places = rules.places(p);
    let commands = rules.commands(p);
    let mut plan = Plan { findings: vec![], files: vec![], action: String::new(), notes: vec![], assignment: None, blocked: None };
    if l != p.language() {
        plan_language(p, l, &mut plan);
    }
    let index = plan_index(p, &rules, &places, l, &mut plan)?;
    plan_agents(p, &commands, &index, l, &mut plan);
    plan_claude(p, &mut plan);
    if p.root().join(GUIDE).symlink_metadata().is_err() {
        plan.files.push(PlannedFile::new(
            GUIDE,
            say!("Cómo usar, diseñar y proponer piezas", "How to use, design and propose pieces"),
            l.of(GUIDE_SPANISH, GUIDE_ENGLISH).into(),
        ));
    } else {
        plan_guide(p, &mut plan);
    }
    plan.findings = findings(p, rules.technologies(p, spoken()), &commands, &index);
    plan.action = action(&plan.files);
    plan.assignment = assignment(p, &commands, &index, l);
    plan.blocked = places::must_move_first(p.root());
    Ok(plan)
}

/// Writes exactly what the user saw. If the project changed meanwhile, nothing is touched.
pub fn accept(root: &Path, seen: &[PlannedFile], asked: Option<Language>) -> Result<(), Error> {
    let p = Project::open(root)?;
    let now = plan(&p, asked)?;
    if let Some(why) = now.blocked {
        return Err(Error::Prepare(why));
    }
    if now.files != seen {
        return Err(Error::Prepare(say!(
            "El proyecto cambió desde que viste estos archivos. No escribí nada: revísalos otra vez.",
            "The project changed since you saw these files. Nothing was written: review them again."
        )));
    }
    if let Some(f) = seen.iter().find(|f| !files::stays_inside(p.root(), &p.root().join(&f.path))) {
        return Err(Error::Unavailable(f.path.clone()));
    }
    let mut done: Vec<&str> = vec![];
    for f in seen {
        let path = p.root().join(&f.path);
        let written = match f.current {
            Some(_) => files::edit(&path, &f.text),
            None => files::create(&path, &f.text),
        };
        if let Err(e) = written {
            let before = if done.is_empty() {
                say!("No escribí nada", "Nothing was written")
            } else {
                say!("Solo escribí {}", "Only these were written: {}", done.join(", "))
            };
            return Err(Error::Prepare(say!("No pude escribir «{}»: {e}. {before}.", "Couldn't write `{}`: {e}. {before}.", f.path)));
        }
        done.push(&f.path);
    }
    Ok(())
}

/// A copy that nobody changed, and that preparing the project would bring up to date.
pub(crate) fn has_an_earlier_guide(p: &Project) -> bool {
    let mut plan = Plan { findings: vec![], files: vec![], action: String::new(), notes: vec![], assignment: None, blocked: None };
    plan_guide(p, &mut plan);
    !plan.files.is_empty()
}

/// Brings an earlier copy of the guide up to date, in its own language. One that somebody changed is left alone.
fn plan_guide(p: &Project, plan: &mut Plan) {
    let Ok(Some((path, text, hash))) = editable(p, GUIDE) else { return };
    let same = text.replace("\r\n", "\n");
    if [GUIDE_SPANISH, GUIDE_ENGLISH].contains(&same.as_str()) {
        return;
    }
    let print = files::fingerprint(same.as_bytes());
    if !EARLIER_GUIDES.lines().any(|l| l == print) {
        plan.notes.push(say!(
            "`{path}` tiene cambios tuyos y no la toco, aunque esta versión trae otra. Si no los necesitas, bórrala y prepara otra vez.",
            "`{path}` has changes of yours and it won't be touched, though this version brings another one. If you don't need them, delete it and prepare again."
        ));
        return;
    }
    let new = if same.starts_with("# Notebook") { GUIDE_ENGLISH } else { GUIDE_SPANISH };
    let old: Vec<&str> = same.lines().collect();
    let added = new.lines().enumerate().filter(|(_, l)| !old.contains(l)).map(|(n, _)| n).collect();
    plan.files.push(PlannedFile {
        change: say!("Se actualiza", "Updated"),
        ..PlannedFile::edited(
            path,
            say!(
                "La tuya es de una versión anterior y no tiene cambios tuyos",
                "Yours is from an earlier version and has no changes of yours"
            ),
            like(&text, new),
            added,
            hash,
        )
    });
}

fn action(files: &[PlannedFile]) -> String {
    let (guide, files): (Vec<&PlannedFile>, Vec<_>) = files.iter().partition(|f| f.path == GUIDE && f.current.is_some());
    if guide.is_empty() {
        return write_action(&files);
    }
    if files.is_empty() {
        return say!("Actualizar la guía", "Update the guide");
    }
    say!("{} y actualizar la guía", "{} and update the guide", write_action(&files))
}

fn write_action(files: &[&PlannedFile]) -> String {
    let new = files.iter().filter(|f| f.current.is_none()).count();
    let added: usize = files.iter().map(|f| f.added.len()).sum();
    let files = |n| count(n, spoken().of("archivo", "file"));
    let lines = |n| count(n, spoken().of("línea", "line"));
    match (new, added) {
        (n, 0) => say!("Crear {}", "Create {}", files(n)),
        (0, a) => say!("Agregar {}", "Add {}", lines(a)),
        (n, a) => say!("Crear {} y agregar {}", "Create {} and add {}", files(n), lines(a)),
    }
}

/// The file as it is, if adding lines to it is safe. `Err` says why not.
fn editable(p: &Project, path: &str) -> Result<Option<(String, String, String)>, String> {
    if p.root().join(path).symlink_metadata().is_err() {
        return Ok(None);
    }
    // Through a symlink, what changes is the file it leads to.
    let real = p.files.get(path).and_then(|f| f.points_to.clone()).unwrap_or(path.into());
    let inside = files::stays_inside(p.root(), &p.root().join(&real));
    match p.read(&real).ok().filter(|l| inside && files::fingerprint(l.text.as_bytes()) == l.hash) {
        Some(l) => Ok(Some((real, l.text, l.hash))),
        None => Err(say!(
            "`{path}` ya existe, pero no pude leerlo como texto del proyecto. No lo toco.",
            "`{path}` already exists, but couldn't be read as text of the project. It won't be touched."
        )),
    }
}

/// The setting is written first, so what comes later already follows it.
fn plan_language(p: &Project, l: Language, plan: &mut Plan) {
    let place = places::in_project(p.root()).settings;
    let about = say!("El idioma de lo que escribe la aplicación en este proyecto", "The language of what the app writes in this project");
    match editable(p, place) {
        Err(why) => plan.notes.push(why),
        Ok(None) => plan.files.push(PlannedFile::new(place, about, format!("formato = 1\nidioma = \"{}\"\n", l.code()))),
        Ok(Some((path, text, hash))) => {
            let Ok(mut settings) = text.parse::<toml_edit::DocumentMut>() else {
                plan.notes.push(say!(
                    "`{path}` tiene un error, así que no anoté el idioma.",
                    "`{path}` has an error, so the language wasn't added."
                ));
                return;
            };
            settings["idioma"] = toml_edit::value(l.code());
            let text = like(&text, &settings.to_string().replace("\r\n", "\n"));
            let line = text.lines().position(|x| x.starts_with("idioma")).into_iter().collect();
            plan.files.push(PlannedFile::edited(path, about, text, line, hash));
        }
    }
}

fn plan_index(p: &Project, rules: &Rules, places: &Places, l: Language, plan: &mut Plan) -> Result<Index, Error> {
    let about = say!("Dónde trabajar, por tarea", "Where to work, by task");
    let existing = match editable(p, INDEX) {
        Ok(e) => e,
        Err(why) => {
            plan.notes.push(why);
            return Ok(Index { head: index::head(l), zones: vec![] });
        }
    };
    let Some((path, text, hash)) = existing else {
        if places.left_out > 0 {
            let left = if places.left_out == 1 {
                say!("1 carpeta no entró", "1 folder didn't fit")
            } else {
                say!("{} carpetas no entraron", "{} folders didn't fit", places.left_out)
            };
            plan.notes.push(say!(
                "El índice cabe en una pantalla: {left}. Anota a mano lo que haga falta.",
                "The index fits on one screen: {left}. Add by hand whatever is needed."
            ));
        }
        let mut index = Index { head: index::head(l), zones: rules.zones(p, &places.list, l) };
        index.zones.extend(index::specs_zone(p, &index.zones, l));
        plan.files.push(PlannedFile::new(INDEX, about, index.written(l)));
        return Ok(index);
    };
    let mut index = index::parse(&text);
    plan.notes.extend(p.issues.iter().filter(|i| i.kind == IssueKind::StaleIndex).map(|i| format!("{} {}", i.message, i.fix)));
    let mut new = rules.zones(p, &index.unlisted(p, places.list.clone()), l);
    new.extend(index::specs_zone(p, &[&index.zones[..], &new[..]].concat(), l));
    if !new.is_empty() {
        let before = index.written(l).lines().count();
        index.zones.extend(new);
        let written = index.written(l);
        // With tasks before, theirs stay above; without them, everything after the head is new.
        let start = if index.zones.iter().any(|z| !z.raw.is_empty()) { before } else { index.head.trim_end().lines().count() };
        let added = (start..written.lines().count()).filter(|n| written.lines().nth(*n).is_some_and(|l| !l.is_empty())).collect();
        let written = like(&text, &written);
        plan.files.push(PlannedFile::edited(path, about, written, added, hash));
    }
    Ok(index)
}

fn plan_agents(p: &Project, commands: &[Command], index: &Index, l: Language, plan: &mut Plan) {
    let links = [
        (
            INDEX,
            write_in!(
                l,
                "Antes de cambiar algo, busca tu tarea en [{INDEX}]({INDEX}).",
                "Before changing anything, find your task in [{INDEX}]({INDEX})."
            ),
        ),
        (
            GUIDE,
            write_in!(
                l,
                "Para usar piezas, o proponer cambios a ellas y al índice: [{GUIDE}]({GUIDE}).",
                "To use pieces, or propose changes to them and to the index: [{GUIDE}]({GUIDE})."
            ),
        ),
    ];
    let missing = |text: &str| links.iter().filter(|(path, _)| !text.contains(path)).map(|(_, l)| l.as_str()).collect::<Vec<_>>();
    match editable(p, AGENTS) {
        Err(why) => plan.notes.push(why),
        Ok(Some((_, text, _))) if missing(&text).is_empty() => {}
        Ok(Some((path, text, hash))) => {
            let (text, added) = insert(&text, &missing(&text), after_intro(&text));
            plan.files.push(PlannedFile::edited(
                path,
                say!("Ya existe: lo demás queda igual", "It already exists: the rest stays the same"),
                text,
                added,
                hash,
            ));
        }
        Ok(None) => {
            let text = new_agents(p, commands, index, &missing("").join("\n\n"), l);
            plan.files.push(PlannedFile::new(AGENTS, say!("Lo primero que lee un agente", "The first thing an agent reads"), text));
        }
    }
}

fn new_agents(p: &Project, commands: &[Command], index: &Index, link: &str, l: Language) -> String {
    let mut t = format!("# {}\n\n{link}\n", title(p));
    let names = [
        (Does::Test, l.of("Probar", "Test")),
        (Does::Build, l.of("Compilar", "Build")),
        (Does::Start, l.of("Iniciar", "Start")),
        (Does::Check, l.of("Revisar", "Check")),
    ];
    let written: Vec<String> = usual(commands)
        .iter()
        .take(8)
        .map(|c| {
            let name = names.iter().find(|(d, _)| *d == c.does).map_or("", |(_, n)| n);
            let folder = if c.folder.is_empty() { String::new() } else { write_in!(l, ", desde `{}/`", ", from `{}/`", c.folder) };
            format!("- {name}: `{}`{folder}\n", c.line)
        })
        .collect();
    if !written.is_empty() {
        t.push_str(&write_in!(l, "\n## Comandos\n\n{}", "\n## Commands\n\n{}", written.concat()));
    }
    // Guides that no task leads to would never be found.
    let listed: Vec<&String> = index.zones.iter().flat_map(|z| &z.read).collect();
    let mut folders: BTreeMap<&str, usize> = BTreeMap::new();
    for f in p.files.values().filter(|f| matches!(f.kind.as_str(), "guia" | "decision" | "documento") && f.path.ends_with(".md")) {
        let Some((top, _)) = f.path.split_once('/') else { continue };
        let in_a_zone = index.zones.iter().any(|z| z.enter.split(',').any(|e| paths::inside(&f.path, e.trim().trim_end_matches('/'))));
        if !top.starts_with('.') && !in_a_zone && !listed.contains(&&f.path) {
            *folders.entry(top).or_default() += 1;
        }
    }
    if !folders.is_empty() {
        t.push_str(l.of("\n## Documentos\n\n", "\n## Documents\n\n"));
        folders.iter().take(5).for_each(|(f, n)| t.push_str(&format!("- [{f}/]({f}/): {}\n", count(*n, l.of("documento", "document")))));
    }
    t
}

/// Claude Code does not read `AGENTS.md` where there is a `CLAUDE.md` that does not import it.
/// See https://code.claude.com/docs/en/memory#agents-md (read on December 22, 2026).
fn plan_claude(p: &Project, plan: &mut Plan) {
    let own: Vec<&ProjectFile> = claude::CLAUDE_FILES.iter().filter_map(|n| p.files.get(*n)).collect();
    let mut read: Vec<&str> = own.iter().flat_map(|f| [Some(f.path.as_str()), f.points_to.as_deref()]).flatten().collect();
    let mut next = 0;
    while let Some(from) = read.get(next).copied() {
        let imported = p.connections.iter().filter(|c| c.kind == ConnectionKind::Imports && c.from == from).map(|c| c.to.as_str());
        let new: Vec<&str> = imported.filter(|to| !read.contains(to)).collect();
        read.extend(new);
        next += 1;
    }
    if own.is_empty() || read.contains(&AGENTS) {
        return;
    }
    // If `AGENTS.md` leads to `CLAUDE.md`, they are the same text.
    if p.files.get(AGENTS).is_some_and(|f| f.points_to.is_some()) {
        return;
    }
    match editable(p, &own[0].path) {
        Err(why) => plan.notes.push(why),
        Ok(None) => {}
        Ok(Some((path, text, hash))) => {
            let import = if paths::folder(&path).is_empty() { "@AGENTS.md" } else { "@../AGENTS.md" };
            let (text, added) = insert(&text, &[import], after_front_matter(&text));
            plan.files.push(PlannedFile::edited(
                path,
                say!("Para que Claude Code también lea AGENTS.md", "So Claude Code also reads AGENTS.md"),
                text,
                added,
                hash,
            ));
        }
    }
}

/// Puts paragraphs before the given line, which is counted from 0. Says which lines are the new ones.
fn insert(text: &str, paragraphs: &[&str], at: usize) -> (String, Vec<usize>) {
    let mut lines: Vec<&str> = text.lines().collect();
    let at = at.min(lines.len());
    let (before, after) = (at > 0 && !lines[at - 1].trim().is_empty(), lines.get(at).is_some_and(|l| !l.trim().is_empty()));
    let paragraphs = paragraphs.join("\n\n");
    let mut new: Vec<&str> = paragraphs.lines().collect();
    let added = (0..new.len()).step_by(2).map(|n| at + usize::from(before) + n).collect();
    if before {
        new.insert(0, "");
    }
    if after {
        new.push("");
    }
    lines.splice(at..at, new);
    (like(text, &(lines.join("\n") + "\n")), added)
}

/// With the line endings the file already had.
fn like(original: &str, text: &str) -> String {
    if original.contains("\r\n") { text.replace('\n', "\r\n") } else { text.into() }
}

fn after_front_matter(text: &str) -> usize {
    let mut lines = text.trim_start_matches('\u{feff}').lines();
    if lines.next().is_none_or(|l| l.trim_end() != "---") {
        return 0;
    }
    lines.position(|l| l.trim_end() == "---").map_or(0, |n| n + 2)
}

/// The line after the title and what it says about the project, so the index is the first link.
fn after_intro(text: &str) -> usize {
    let lines: Vec<&str> = text.trim_start_matches('\u{feff}').lines().collect();
    let skip_blank = |mut n: usize| {
        while lines.get(n).is_some_and(|l| l.trim().is_empty()) {
            n += 1;
        }
        n
    };
    let start = skip_blank(after_front_matter(text));
    let title = lines.get(start).is_some_and(|l| l.starts_with("# "));
    let intro = if title { skip_blank(start + 1) } else { start };
    let end = (intro..lines.len()).find(|n| lines[*n].trim().is_empty()).unwrap_or(lines.len());
    let paragraph = &lines[intro.min(end)..end];
    let starts_text = paragraph.first().and_then(|l| l.chars().next()).is_some_and(|c| c.is_alphabetic() || "¿¡«\"*_".contains(c));
    let found = links::analyze(&paragraph.join("\n"));
    let leads_somewhere = !(found.links.is_empty() && found.paths.is_empty() && found.imports.is_empty());
    match (starts_text && !paragraph[0].starts_with("* ") && !leads_somewhere, title) {
        (true, _) => end,
        (false, true) => start + 1,
        (false, false) => start,
    }
}

/// The project's name as its README gives it; if not, its folder's.
fn title(p: &Project) -> String {
    let text = p.read("README.md").map(|l| l.text).unwrap_or_default();
    let heading = text.lines().find_map(|l| l.strip_prefix("# ")).map(str::trim);
    // One with images or links is a cover, not a name.
    let plain = |t: &&str| !t.is_empty() && t.chars().count() <= 80 && !t.contains(['<', '[', '!', '`']);
    heading.filter(plain).map_or_else(|| p.name(), String::from)
}

/// Without the ones a folder above already has.
fn usual(commands: &[Command]) -> Vec<&Command> {
    let above = |c: &Command| commands.iter().any(|x| x.line == c.line && x.folder != c.folder && paths::inside(&c.folder, &x.folder));
    commands.iter().filter(|c| !above(c)).collect()
}

fn count(n: usize, noun: &str) -> String {
    if n == 1 { format!("1 {noun}") } else { format!("{n} {noun}s") }
}

/// The first few.
fn some(list: &[String], most: usize) -> String {
    joined(list, most, ", ")
}

fn joined(list: &[String], most: usize, between: &str) -> String {
    let mut distinct: Vec<&str> = vec![];
    for x in list {
        if !distinct.contains(&x.as_str()) {
            distinct.push(x);
        }
    }
    let first = distinct.iter().take(most).copied().collect::<Vec<_>>().join(between);
    if distinct.len() <= most { first } else { say!("{first} y más", "{first} and more") }
}

fn findings(p: &Project, technologies: Vec<Fact>, commands: &[Command], index: &Index) -> Vec<Finding> {
    let mut v = vec![];
    let mut put = |label: &str, value: String, source: String, none: String| {
        let missing = value.is_empty();
        v.push(Finding { label: label.into(), value: if missing { none } else { value }, source, missing });
    };
    let values: Vec<String> = technologies.iter().map(|f| f.value.clone()).collect();
    let sources: Vec<String> = technologies.into_iter().map(|f| f.source).collect();
    put(
        spoken().of("Tecnologías", "Technologies"),
        some(&values, 8),
        some(&sources, 4),
        say!("No encontré ninguna conocida", "None that is known"),
    );

    let mut guides: Vec<&ProjectFile> = p
        .files
        .values()
        .filter(|f| matches!(f.kind.as_str(), "contexto" | "guia" | "decision") || f.kind == "documento" && f.path.ends_with(".md"))
        .filter(|f| !paths::inside(&f.path, places::FOLDER))
        .collect();
    guides.sort_by_key(|f| (f.path.matches('/').count(), &f.path));
    // Instruction files by name; the rest, by their folder.
    let place = |f: &&ProjectFile| match f.path.split_once('/') {
        Some((top, _)) if claude::guided_folder(&f.path).is_none() => format!("{top}/"),
        _ => f.path.clone(),
    };
    let where_: Vec<String> = guides.iter().map(place).collect();
    put(
        spoken().of("Guías", "Guides"),
        if guides.is_empty() { String::new() } else { guides.len().to_string() },
        some(&where_, 4),
        say!("No hay ninguna", "There are none"),
    );

    let zones: Vec<String> = index.zones.iter().map(|z| z.enter.clone()).collect();
    let source =
        if zones.is_empty() { say!("el índice queda listo para anotarlas", "the index is ready to add them") } else { some(&zones, 6) };
    put(
        spoken().of("Zonas", "Places"),
        if zones.is_empty() { String::new() } else { zones.len().to_string() },
        source,
        say!("Todavía ninguna", "None yet"),
    );

    let of = |does: fn(Does) -> bool| {
        let list: Vec<&Command> = usual(commands).into_iter().filter(|c| does(c.does)).collect();
        let lines: Vec<String> = list.iter().map(|c| c.written(spoken())).collect();
        (joined(&lines, 3, "; "), some(&list.iter().map(|c| c.source.clone()).collect::<Vec<_>>(), 3))
    };
    let (tests, source) = of(|d| d == Does::Test);
    let source = if tests.is_empty() { say!("lo puede completar tu agente", "your agent can complete it") } else { source };
    put(spoken().of("Cómo se prueba", "How it's tested"), tests, source, say!("No lo encontré", "Not found"));
    let (others, source) = of(|d| d != Does::Test);
    if !others.is_empty() {
        put(spoken().of("Otras órdenes", "Other commands"), others, source, String::new());
    }
    if !p.issues.is_empty() {
        let first: Vec<String> = p.issues.iter().map(|i| i.path.clone()).collect();
        put(spoken().of("Problemas", "Issues"), p.issues.len().to_string(), some(&first, 3), String::new());
    }
    v
}

/// The index may have been written in either language.
fn both(text: fn(Language) -> &'static str) -> [&'static str; 2] {
    [text(Language::Spanish), text(Language::English)]
}

/// What needs judgment, ready to paste to an agent. The app never runs it.
fn assignment(p: &Project, commands: &[Command], index: &Index, l: Language) -> Option<String> {
    let mut missing = vec![];
    for z in &index.zones {
        let mut what = vec![];
        if both(unnamed_task).iter().any(|t| z.task.starts_with(t)) {
            what.push(l.of("para qué tareas se entra ahí", "what tasks lead there"));
        }
        if z.test.is_empty() || both(tests_are_in).iter().any(|t| z.test.starts_with(t)) {
            what.push(l.of("con qué orden se prueba, o qué revisar", "which command tests it, or what to check"));
        }
        if !what.is_empty() {
            missing.push(format!("- `{}`: {}.", z.enter, what.join("; ")));
        }
    }
    if index.zones.is_empty() {
        missing.push(l.of("- Las tareas: todavía no hay ninguna.", "- The tasks: there are none yet.").into());
    }
    if missing.is_empty() {
        return None;
    }
    let known: Vec<String> = usual(commands).iter().take(6).map(|c| format!("`{}` ({})", c.written(l), c.source)).collect();
    let known = if known.is_empty() { l.of("ninguna.", "none.").into() } else { format!("{}.", known.join("; ")) };
    let missing = missing.join("\n");
    Some(write_in!(
        l,
        "Completa el índice de trabajo de «{}»: `{INDEX}`. Lo lee un agente antes de tocar algo, para saber a dónde entrar.

## Qué falta

{missing}

Órdenes que encontró la aplicación: {known}

## Cómo hacerlo

1. Lee `AGENTS.md`, el índice y las guías que enlazan. Para ver una carpeta por dentro: `ai-orchestra map carpeta`.
2. Escribe cada tarea como la pediría una persona: «Cambiar cómo se cobra», no «servicios/cobros». Divide o junta las que haga falta. Como mucho {MAX_ZONES}: el índice cabe en una pantalla.
3. Usa este formato. Solo la tarea y «Entra a» son obligatorias:

## Tarea
- Entra a: carpeta/ o archivo
- Lee antes: una-guia.md, otra.md
- Prueba: una orden, o qué revisar
- Límite: lo que no se debe hacer

4. Escribe el índice completo en `{DRAFTS}/INDICE.md` y entrégalo: `ai-orchestra propose {DRAFTS}/INDICE.md --author \"tu nombre\" --reason \"por qué\"`. Yo lo comparo y decido en AI Orchestra.
5. Si hay arquitectura, convenciones o decisiones que otro agente no descubriría leyendo el proyecto, propónlas igual, con `--target contexto/nombre.md`, y enlázalas desde «Lee antes» en el índice. Primero el contexto: el índice no puede llevar a un archivo que todavía no existe.
6. Si a `AGENTS.md` le falta el objetivo del proyecto o sus reglas, enséñame las líneas y espera mi sí. Que siga corto.

## Límites

- No inventes. Lo que no encuentres, dilo y pregúntame.
- Un límite solo se anota si ya está en una guía del proyecto o si te lo digo yo.
- No cambies código ni borres lo que ya está escrito.
- Fuera de `{DRAFTS}/`, no escribas directo en `.ai-orchestra/`: usa `ai-orchestra propose`.
",
        "Complete the work index of \"{}\": `{INDEX}`. An agent reads it before touching anything, to know where to go.

## What is missing

{missing}

Commands the app found: {known}

## How to do it

1. Read `AGENTS.md`, the index and the guides they link to. To see what a folder holds: `ai-orchestra map folder`.
2. Write each task the way a person would ask for it: \"Change how payments work\", not \"services/payments\". Split or join as many as needed. At most {MAX_ZONES}: the index fits on one screen.
3. Use this format. Only the task and \"Go to\" are required:

## Task
- Go to: folder/ or file
- Read first: a-guide.md, another.md
- Test: a command, or what to check
- Limit: what must not be done

4. Write the complete index in `{DRAFTS}/INDICE.md` and hand it in: `ai-orchestra propose {DRAFTS}/INDICE.md --author \"your name\" --reason \"why\"`. I compare it and decide in AI Orchestra.
5. If there is architecture, conventions or decisions that another agent wouldn't discover by reading the project, propose them too, with `--target contexto/name.md`, and link them from \"Read first\" in the index. The context goes first: the index can't lead to a file that doesn't exist yet.
6. If `AGENTS.md` is missing the goal of the project or its rules, show me the lines and wait for my yes. Keep it short.

## Limits

- Don't make things up. If you can't find something, say so and ask me.
- A limit is only added if it's already in a guide of the project or if I tell you.
- Don't change code or delete what is already written.
- Outside `{DRAFTS}/`, don't write directly in `.ai-orchestra/`: use `ai-orchestra propose`.
",
        title(p)
    ))
}
