//! The files: `tablero.toml` with the states, one Markdown file for each card and one for each epic. What a person writes by hand,
//! or a later version adds, stays when the app saves them.

use super::{
    EpicText, FOLDER, WorkBoard, WorkCard, WorkEpic, WorkItem, WorkKind, WorkLink, WorkLinkKind, WorkOptions, WorkPriority, WorkProblem,
    WorkProposal, WorkSprint, WorkState, WorkText,
};
use crate::files;
use crate::kept;
use crate::language::{Language, say};
use crate::notebook::{FORMAT, is_name, source};
use crate::places;
use crate::project::Project;
use crate::sync;
use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use toml_edit::{Array, DocumentMut, Item, Value};

pub const CARDS: &str = "tarjetas";
pub const EPICS: &str = "epicas";
pub const BOARD: &str = "tablero.toml";
/// The ones that a kind of file or a language can also have.
pub const TONES: [&str; 6] = ["azul", "ciruela", "naranja", "verde", "ocre", "rojo"];

/// Where the work of a project is.
pub struct Shelf {
    pub base: PathBuf,
    pub in_project: bool,
    pub language: Language,
}

/// Another worktree of a project shares its work: an agent there moves the same cards.
fn owner(p: &Project) -> PathBuf {
    sync::owner(p.root())
}

/// The one of the personal folder, for a project without where to keep it.
pub fn mine(p: &Project, personal: &Path) -> PathBuf {
    personal.join(FOLDER).join(&files::fingerprint(owner(p).as_os_str().as_encoded_bytes())[..16])
}

impl Shelf {
    pub fn of(p: &Project, personal: &Path) -> Self {
        let here = kept::folder(&owner(p), FOLDER);
        Self { in_project: here.is_some(), base: here.unwrap_or_else(|| mine(p, personal)), language: p.language() }
    }

    pub fn card(&self, id: &str) -> PathBuf {
        self.base.join(CARDS).join(format!("{id}.md"))
    }

    pub fn epic(&self, id: &str) -> PathBuf {
        self.base.join(EPICS).join(format!("{id}.md"))
    }

    /// As it is called in a message.
    fn shown(&self, file: &Path) -> String {
        match file.strip_prefix(&self.base) {
            Ok(rest) if self.in_project => format!("{}/{FOLDER}/{}", places::FOLDER, rest.to_string_lossy().replace('\\', "/")),
            _ => file.display().to_string(),
        }
    }

    fn problem(&self, file: &Path, why: impl std::fmt::Display) -> WorkProblem {
        WorkProblem { path: self.shown(file), why: why.to_string() }
    }

    /// In their order. The ones that can't be read say why.
    pub fn cards(&self) -> (Vec<WorkCard>, Vec<WorkProblem>) {
        let (mut cards, problems) = self.all(CARDS, read_card);
        cards.sort_by(|a, b| a.place.total_cmp(&b.place).then(a.number.cmp(&b.number)).then_with(|| a.id.cmp(&b.id)));
        (cards, problems)
    }

    pub fn epics(&self) -> (Vec<WorkEpic>, Vec<WorkProblem>) {
        let (mut epics, problems) = self.all(EPICS, read_epic);
        epics.sort_by(|a, b| a.number.cmp(&b.number).then_with(|| a.id.cmp(&b.id)));
        (epics, problems)
    }

    fn all<T>(&self, folder: &str, read: fn(&str, &str) -> Result<T, String>) -> (Vec<T>, Vec<WorkProblem>) {
        let (mut found, mut problems) = (vec![], vec![]);
        let Ok(list) = fs::read_dir(self.base.join(folder)) else { return (found, problems) };
        for e in list.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_file())) {
            let (path, name) = (e.path(), e.file_name());
            // The half-written ones and what isn't ours don't end like this.
            let Some(id) = name.to_str().and_then(|n| n.strip_suffix(".md")) else { continue };
            let text = fs::read_to_string(&path).map_err(|e| e.to_string());
            let good = if is_name(id) { text.and_then(|t| read(id, &t)) } else { Err(bad_name()) };
            match good {
                Ok(one) => found.push(one),
                Err(why) => problems.push(self.problem(&path, why)),
            }
        }
        problems.sort_by(|a, b| a.path.cmp(&b.path));
        (found, problems)
    }

    /// The board, its sprints from the first to the last, and the fingerprint of the file. Empty if there is none yet.
    pub fn board(&self) -> Result<(WorkBoard, Vec<WorkSprint>, String), WorkProblem> {
        let file = self.base.join(BOARD);
        let text = match fs::read_to_string(&file) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok((WorkBoard::new(self.language), vec![], String::new())),
            Err(e) => return Err(self.problem(&file, e)),
        };
        let saved: SavedBoard = toml::from_str(&text).map_err(|e| self.problem(&file, e.message()))?;
        let board = saved.board().map_err(|why| self.problem(&file, why))?;
        Ok((board, saved.sprints.iter().map(SavedSprint::read).collect(), files::fingerprint(text.as_bytes())))
    }

    /// The text of the file with this board, and with what the one of now says that isn't known.
    pub fn board_text(&self, board: &WorkBoard, sprints: &[WorkSprint]) -> Result<String, String> {
        let more = match fs::read_to_string(self.base.join(BOARD)) {
            Ok(text) => toml::from_str::<SavedBoard>(&text).map_err(|e| e.message().to_string())?.more,
            Err(_) => toml::Table::new(),
        };
        toml::to_string(&SavedBoard::of(board, sprints, more)).map_err(|e| e.to_string())
    }
}

fn bad_name() -> String {
    say!(
        "El nombre del archivo solo puede llevar minúsculas sin acento, números y guiones.",
        "The name of the file can only have lowercase letters without accents, numbers and hyphens."
    )
}

#[derive(Serialize, Deserialize)]
struct SavedBoard {
    #[serde(rename = "formato")]
    format: i64,
    #[serde(rename = "agente")]
    reach: String,
    #[serde(rename = "opcional", default)]
    options: Vec<String>,
    #[serde(rename = "estados")]
    states: Vec<SavedState>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    sprints: Vec<SavedSprint>,
    /// Of a later version.
    #[serde(flatten)]
    more: toml::Table,
}

#[derive(Serialize, Deserialize)]
struct SavedState {
    #[serde(rename = "clave")]
    id: String,
    #[serde(rename = "nombre")]
    name: String,
    #[serde(rename = "limite", default, skip_serializing_if = "Option::is_none")]
    limit: Option<u32>,
}

#[derive(Serialize, Deserialize)]
struct SavedSprint {
    #[serde(rename = "nombre")]
    name: String,
    #[serde(rename = "objetivo", default)]
    goal: String,
    #[serde(rename = "empezo")]
    started: String,
    #[serde(rename = "termina", default, skip_serializing_if = "Option::is_none")]
    ends: Option<String>,
    #[serde(rename = "cerrado", default, skip_serializing_if = "Option::is_none")]
    closed: Option<String>,
}

impl SavedSprint {
    fn read(&self) -> WorkSprint {
        WorkSprint {
            name: self.name.clone(),
            goal: self.goal.clone(),
            started: millis(&self.started).unwrap_or_default(),
            ends: self.ends.clone(),
            closed: self.closed.as_deref().and_then(millis),
        }
    }
}

impl SavedBoard {
    fn board(&self) -> Result<WorkBoard, String> {
        if self.format > FORMAT {
            return Err(say!("Es de una versión más nueva de AI Orchestra.", "It is from a newer version of AI Orchestra."));
        }
        let on = |name: &str| self.options.iter().any(|o| o == name);
        let board = WorkBoard {
            states: self.states.iter().map(|s| WorkState { id: s.id.clone(), name: s.name.clone(), limit: s.limit }).collect(),
            reach: self.reach.clone(),
            options: WorkOptions { sprints: on("sprints"), points: on("puntos"), limits: on("limites"), progress: on("avance") },
        };
        super::change::check_board(&board).map(|()| board)
    }

    fn of(b: &WorkBoard, sprints: &[WorkSprint], more: toml::Table) -> Self {
        let o = b.options;
        let named = [(o.sprints, "sprints"), (o.points, "puntos"), (o.limits, "limites"), (o.progress, "avance")];
        Self {
            format: FORMAT,
            reach: b.reach.clone(),
            options: named.iter().filter(|(on, _)| *on).map(|(_, name)| name.to_string()).collect(),
            states: b.states.iter().map(|s| SavedState { id: s.id.clone(), name: s.name.clone(), limit: s.limit }).collect(),
            sprints: sprints
                .iter()
                .map(|s| SavedSprint {
                    name: s.name.clone(),
                    goal: s.goal.clone(),
                    started: moment(s.started),
                    ends: s.ends.clone(),
                    closed: s.closed.map(moment),
                })
                .collect(),
            more,
        }
    }
}

/// `2026-12-28T15:20:00Z`: the same in any computer.
fn moment(at: u64) -> String {
    let time = i64::try_from(at).ok().and_then(DateTime::<Utc>::from_timestamp_millis).unwrap_or_default();
    time.to_rfc3339_opts(SecondsFormat::Secs, true)
}

fn millis(text: &str) -> Option<u64> {
    DateTime::parse_from_rfc3339(text).ok().and_then(|t| u64::try_from(t.timestamp_millis()).ok())
}

const KINDS: [(WorkKind, &str); 3] = [(WorkKind::Story, "hu"), (WorkKind::Task, "tarea"), (WorkKind::Bug, "falla")];
const PRIORITIES: [(WorkPriority, &str); 3] = [(WorkPriority::High, "alta"), (WorkPriority::Medium, "media"), (WorkPriority::Low, "baja")];
const LINKS: [(WorkLinkKind, &str); 5] = [
    (WorkLinkKind::Prompt, "prompts"),
    (WorkLinkKind::Spec, "specs"),
    (WorkLinkKind::Mockup, "mockups"),
    (WorkLinkKind::Tdd, "tdd"),
    (WorkLinkKind::Commit, "commits"),
];
/// What a card says before its text, in order. The groups go apart because Git only joins two changes if their lines don't touch:
/// moving a card in one computer and writing in it in another is the usual.
const OF_A_CARD: [&[&str]; 14] = [
    &["formato", "numero", "tipo"],
    &["propuesta_de", "propuesta_porque", "estado", "lugar", "desde", "la_dejo"],
    // Always there: it keeps apart where the card is and what is added to it.
    &["titulo"],
    &["epica"],
    &["prioridad"],
    &["puntos"],
    &["etiquetas"],
    &["bloqueada"],
    &["quedo"],
    &["prompts"],
    &["specs"],
    &["mockups"],
    &["tdd"],
    &["commits"],
];
const OF_AN_EPIC: [&[&str]; 2] = [&["formato", "numero"], &["titulo", "color"]];

pub fn word(kind: WorkKind) -> &'static str {
    KINDS.iter().find(|(k, _)| *k == kind).map_or("hu", |(_, w)| w)
}

/// As it is written in a file, or in English.
pub fn kind_from(text: &str) -> Option<WorkKind> {
    let text = text.to_lowercase();
    KINDS.iter().find(|(_, w)| *w == text).map(|(k, _)| *k).or(match text.as_str() {
        "story" => Some(WorkKind::Story),
        "task" => Some(WorkKind::Task),
        "bug" => Some(WorkKind::Bug),
        _ => None,
    })
}

/// The header of a file and what follows it.
struct Reading {
    header: DocumentMut,
    body: String,
}

impl Reading {
    fn of(text: &str) -> Result<Self, String> {
        let text = source::clean(text);
        let said = |d: Vec<crate::notebook::Diagnostic>| d.first().map(ToString::to_string).unwrap_or_default();
        let (header, body) = source::head(&text).map_err(said)?;
        let header = header.parse().map_err(|e: toml_edit::TomlError| e.message().to_string())?;
        Ok(Self { header, body: body.trim().into() })
    }

    fn get<'a, T>(&'a self, key: &str, read: impl Fn(&'a Item) -> Option<T>) -> Result<Option<T>, String> {
        let Some(item) = self.header.get(key) else { return Ok(None) };
        read(item).map(Some).ok_or_else(|| say!("`{key}` no tiene un valor que se entienda.", "The value of `{key}` isn't understood."))
    }

    fn text(&self, key: &str) -> Result<Option<String>, String> {
        self.get(key, |i| i.as_str().map(str::to_string))
    }

    fn number(&self, key: &str) -> Result<Option<u32>, String> {
        self.get(key, |i| u32::try_from(i.as_integer()?).ok())
    }

    /// Of texts, or of numbers.
    fn list(&self, key: &str) -> Result<Vec<String>, String> {
        let one = |v: &Value| v.as_str().map(str::to_string).or_else(|| v.as_integer().map(|n| n.to_string()));
        Ok(self.get(key, |i| i.as_array()?.iter().map(one).collect::<Option<Vec<_>>>())?.unwrap_or_default())
    }

    fn needed<T>(&self, key: &str, value: Option<T>) -> Result<T, String> {
        value.ok_or_else(|| say!("Falta `{key}` en el encabezado.", "`{key}` is missing in the header."))
    }
}

pub fn read_card(id: &str, text: &str) -> Result<WorkCard, String> {
    let r = Reading::of(text)?;
    let kind = r.text("tipo")?.map_or(Ok(WorkKind::Story), |t| {
        kind_from(&t)
            .ok_or_else(|| say!("No hay un tipo `{t}`: es hu, tarea o falla.", "There is no kind `{t}`: it is hu, tarea or falla."))
    })?;
    let priority = r.get("prioridad", |i| PRIORITIES.iter().find(|(_, w)| Some(*w) == i.as_str()).map(|(p, _)| *p))?;
    let mut links = vec![];
    for (kind, key) in LINKS {
        links.extend(r.list(key)?.into_iter().map(|to| WorkLink { kind, to }));
    }
    let (about, criteria, tasks) = sections(&r.body);
    Ok(WorkCard {
        id: id.into(),
        number: r.needed("numero", r.number("numero")?)?,
        repeated: false,
        state: r.text("estado")?,
        place: r.get("lugar", |i| i.as_float().or_else(|| i.as_integer().map(|n| n as f64)))?.filter(|n| n.is_finite()).unwrap_or_default(),
        since: r.text("desde")?.as_deref().and_then(millis),
        by: r.text("la_dejo")?,
        proposal: match r.text("propuesta_de")? {
            Some(by) => Some(WorkProposal { by, why: r.text("propuesta_porque")?.unwrap_or_default() }),
            None => None,
        },
        text: WorkText {
            kind,
            title: r.needed("titulo", r.text("titulo")?)?,
            epic: r.text("epica")?,
            priority,
            points: r.number("puntos")?,
            tags: r.list("etiquetas")?,
            blocked: r.text("bloqueada")?,
            note: r.text("quedo")?,
            about,
            criteria,
            tasks,
            links,
        },
    })
}

/// `before` is what the file says now, if there is one.
pub fn write_card(c: &WorkCard, before: Option<&str>, l: Language) -> Result<String, String> {
    let mut v: BTreeMap<&str, Value> = BTreeMap::new();
    let t = &c.text;
    v.insert("formato", FORMAT.into());
    v.insert("numero", i64::from(c.number).into());
    v.insert("tipo", word(t.kind).into());
    v.insert("titulo", t.title.as_str().into());
    v.insert("lugar", c.place.into());
    if let Some(p) = &c.proposal {
        v.insert("propuesta_de", p.by.as_str().into());
        v.insert("propuesta_porque", p.why.as_str().into());
    }
    let priority = t.priority.and_then(|p| PRIORITIES.iter().find(|(x, _)| *x == p)).map(|(_, w)| w.to_string());
    for (key, value) in [
        ("estado", &c.state),
        ("desde", &c.since.map(moment)),
        ("la_dejo", &c.by),
        ("epica", &t.epic),
        ("prioridad", &priority),
        ("bloqueada", &t.blocked),
        ("quedo", &t.note),
    ] {
        value.iter().for_each(|x| drop(v.insert(key, x.as_str().into())));
    }
    t.points.iter().for_each(|n| drop(v.insert("puntos", i64::from(*n).into())));
    if !t.tags.is_empty() {
        v.insert("etiquetas", t.tags.iter().collect::<Array>().into());
    }
    for (kind, key) in LINKS {
        let to: Vec<&str> = t.links.iter().filter(|x| x.kind == kind).map(|x| x.to.as_str()).collect();
        // A change is known by its number.
        let numbers: Option<Vec<i64>> = to.iter().map(|x| x.parse().ok()).collect();
        let list: Array = match numbers {
            Some(n) if kind == WorkLinkKind::Tdd => n.into_iter().collect(),
            _ => to.iter().copied().collect(),
        };
        if !list.is_empty() {
            v.insert(key, list.into());
        }
    }
    let before = before.map(Reading::of).transpose()?;
    // What a person wrote stays as it is, unless they change it here.
    let same = before.as_ref().filter(|b| sections(&b.body) == (t.about.clone(), t.criteria.clone(), t.tasks.clone()));
    let body = same.map_or_else(|| body_of(t, l), |b| b.body.clone());
    Ok(written(&OF_A_CARD, &v, before.as_ref(), &body))
}

pub fn read_epic(id: &str, text: &str) -> Result<WorkEpic, String> {
    let r = Reading::of(text)?;
    let tone = r.text("color")?.filter(|t| TONES.contains(&t.as_str())).unwrap_or_else(|| TONES[0].into());
    let title = r.needed("titulo", r.text("titulo")?)?;
    Ok(WorkEpic { id: id.into(), number: r.needed("numero", r.number("numero")?)?, text: EpicText { title, tone, goal: r.body } })
}

pub fn write_epic(e: &WorkEpic, before: Option<&str>) -> Result<String, String> {
    let v = BTreeMap::from([
        ("formato", FORMAT.into()),
        ("numero", i64::from(e.number).into()),
        ("titulo", e.text.title.as_str().into()),
        ("color", e.text.tone.as_str().into()),
    ]);
    Ok(written(&OF_AN_EPIC, &v, before.map(Reading::of).transpose()?.as_ref(), &e.text.goal))
}

/// What is known, in its order, and then what isn't. Whatever a person noted next to something stays there.
fn written(order: &[&[&str]], values: &BTreeMap<&str, Value>, before: Option<&Reading>, body: &str) -> String {
    let mut groups: Vec<String> = vec![];
    for keys in order {
        let lines = keys.iter().filter_map(|key| Some(line(key, values.get(key)?, before)));
        let group: Vec<String> = lines.collect();
        if !group.is_empty() {
            groups.push(group.join("\n"));
        }
    }
    if let Some(b) = before {
        let mut rest = b.header.clone();
        order.iter().copied().flatten().for_each(|key| drop(rest.remove(key)));
        groups.push(rest.to_string().trim().into());
    }
    groups.retain(|g| !g.is_empty());
    let end = if body.is_empty() { String::new() } else { format!("\n{body}\n") };
    format!("+++\n{}\n+++\n{end}", groups.join("\n\n"))
}

fn line(key: &str, value: &Value, before: Option<&Reading>) -> String {
    let value = value.clone().decorated(" ", "");
    let noted = |r: Option<&toml_edit::RawString>| r.and_then(|r| r.as_str()).filter(|t| t.contains('#')).map(|t| t.trim().to_string());
    let old = before.map(|b| b.header.as_table());
    let above = noted(old.and_then(|t| t.key(key)).and_then(|k| k.leaf_decor().prefix())).map(|t| format!("{t}\n")).unwrap_or_default();
    let beside = noted(old.and_then(|t| t.get(key)?.as_value()?.decor().suffix())).map(|t| format!(" {t}")).unwrap_or_default();
    format!("{above}{key} ={value}{beside}")
}

const CRITERIA: [&str; 2] = ["Criterios de aceptación", "Acceptance criteria"];
const TASKS: [&str; 2] = ["Tareas", "Tasks"];

/// What it is about, what tells that it is ready, and what has to be done. Those two are lists at the end, under their titles:
/// anything else is part of the text.
fn sections(body: &str) -> (String, Vec<WorkItem>, Vec<WorkItem>) {
    let (mut rest, mut criteria, mut tasks) = (body.trim(), None, None);
    while let Some((before, title, list)) = last_section(rest) {
        let to = if CRITERIA.contains(&title) { &mut criteria } else { &mut tasks };
        if to.is_some() {
            break;
        }
        *to = Some(list);
        rest = before.trim_end();
    }
    (rest.into(), criteria.unwrap_or_default(), tasks.unwrap_or_default())
}

fn last_section(text: &str) -> Option<(&str, &str, Vec<WorkItem>)> {
    let ours = |t: &str| CRITERIA.contains(&t) || TASKS.contains(&t);
    let mut at = text.len();
    let mut below = vec![];
    for whole in text.split_inclusive('\n').rev() {
        at -= whole.len();
        let line = whole.trim_end();
        if let Some(title) = line.strip_prefix("## ").map(str::trim).filter(|t| ours(t)) {
            below.reverse();
            return Some((&text[..at], title, items(&below)?));
        }
        below.push(line);
    }
    None
}

/// `None` if there is something that isn't a line with its box.
fn items(lines: &[&str]) -> Option<Vec<WorkItem>> {
    let mut list: Vec<WorkItem> = vec![];
    for line in lines.iter().filter(|l| !l.trim().is_empty()) {
        let text = line.trim_start();
        let open = ["- ", "* ", "+ "].iter().find_map(|b| text.strip_prefix(b)).map(str::trim_start);
        let done = |t: &str| ["[x]", "[X]"].iter().find_map(|b| t.strip_prefix(b)).map(str::to_string);
        match open {
            Some(t) if t.starts_with("[ ]") => list.push(WorkItem { text: t[3..].trim().into(), done: false }),
            Some(t) if done(t).is_some() => list.push(WorkItem { text: done(t)?.trim().into(), done: true }),
            // The rest of one that takes several lines.
            None if text.len() < line.len() && !list.is_empty() => {
                let last = list.last_mut()?;
                last.text = format!("{} {}", last.text, text.trim());
            }
            _ => return None,
        }
    }
    Some(list)
}

pub fn body_of(t: &WorkText, l: Language) -> String {
    let list = |titles: [&str; 2], items: &[WorkItem]| {
        let lines: Vec<String> = items.iter().map(|i| format!("- [{}] {}", if i.done { "x" } else { " " }, i.text)).collect();
        (!lines.is_empty()).then(|| format!("## {}\n\n{}", l.of(titles[0], titles[1]), lines.join("\n")))
    };
    let about = Some(t.about.trim().to_string()).filter(|a| !a.is_empty());
    [about, list(CRITERIA, &t.criteria), list(TASKS, &t.tasks)].into_iter().flatten().collect::<Vec<_>>().join("\n\n")
}
