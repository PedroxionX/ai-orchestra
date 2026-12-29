//! What can be done with the cards. Everything that a person does here can be undone, and an agent has its own door: it proposes
//! cards and moves the accepted ones up to a state, never to the last one.

use super::store::{CARDS, EPICS, Shelf, TONES, read_card, read_epic, write_card, write_epic};
use super::{WorkBoard, WorkCard, WorkEpic, WorkItem, WorkKind, WorkProblem, WorkProposal, WorkSprint, WorkText, safe};
use crate::files;
use crate::kept;
use crate::language::say;
use crate::model::Error;
use crate::notebook::{is_name, name_from};
use crate::project::Project;
use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use ts_rs::TS;

const MAX_TITLE: usize = 200;
const MAX_STATE: usize = 40;
const MAX_NOTE: usize = 1_000;
const MAX_TEXT: usize = 50_000;
/// Decimals of a place. After these there is no room, and all of them are placed again.
const MAX_DECIMALS: i32 = 9;

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct NewCard {
    pub kind: WorkKind,
    pub title: String,
    /// `None` for the backlog.
    pub state: Option<String>,
    pub epic: Option<String>,
}

/// What an agent writes in a card. A person decides if it becomes work.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct NewCardProposal {
    pub kind: WorkKind,
    pub title: String,
    /// Its number, its file or its title.
    pub epic: Option<String>,
    pub about: String,
    pub criteria: Vec<String>,
    pub by: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct EpicText {
    pub title: String,
    pub tone: String,
    /// What it is for, in Markdown.
    pub goal: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct NewSprint {
    pub name: String,
    pub goal: String,
    /// `2026-12-28`
    pub ends: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkTo {
    Backlog,
    State(String),
}

/// Where it goes among the others.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkSpot {
    /// First where things are reviewed or finished, last in the others.
    Usual,
    /// First in its state.
    First,
    Before(String),
    After(String),
}

/// Only what changes.
#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct WorkMove {
    pub to: Option<WorkTo>,
    /// Empty to leave it without one.
    pub epic: Option<String>,
    pub spot: WorkSpot,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkEdit {
    Saved,
    /// Somebody else changed these same things. Nothing was saved.
    Clash(Vec<String>),
}

/// The files as they were before something was done.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct WorkUndo(Vec<Before>);

#[derive(Debug, Clone, PartialEq)]
struct Before {
    file: PathBuf,
    text: Option<String>,
    left: Option<String>,
}

enum Step {
    /// Never over another one.
    New(PathBuf, String),
    Set(PathBuf, String),
    Gone(PathBuf),
}

fn fail(e: impl std::fmt::Display) -> Error {
    Error::Work(say!("No pude guardar en Trabajo: {e}", "Couldn't save the work: {e}"))
}

fn broken(p: WorkProblem) -> Error {
    Error::Work(say!("No se entiende {}: {}", "{} isn't understood: {}", p.path, p.why))
}

fn now() -> u64 {
    u64::try_from(Utc::now().timestamp_millis()).unwrap_or_default()
}

fn there(file: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(file) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn put(file: &Path, text: Option<&str>) -> io::Result<()> {
    match text {
        Some(text) => files::replace(file, text),
        None => fs::remove_file(file),
    }
}

/// All of it or nothing.
fn apply(shelf: &Shelf, steps: Vec<Step>) -> Result<WorkUndo, Error> {
    if shelf.in_project {
        kept::apart(&shelf.base).map_err(fail)?;
    }
    let mut undo = WorkUndo::default();
    for step in steps {
        let (Step::New(file, _) | Step::Set(file, _) | Step::Gone(file)) = &step;
        let done = there(file).and_then(|text| {
            let left = match &step {
                Step::New(_, new) => files::create(file, new).map(|()| Some(new.clone())),
                Step::Set(_, new) if text.as_ref() == Some(new) => Ok(Some(new.clone())),
                Step::Set(_, new) => put(file, Some(new)).map(|()| Some(new.clone())),
                Step::Gone(_) => put(file, None).map(|()| None),
            }?;
            Ok(Before { file: file.clone(), text, left })
        });
        match done {
            Ok(before) => undo.0.push(before),
            Err(e) => {
                let _ = self::undo(&undo);
                return Err(fail(e));
            }
        }
    }
    Ok(undo)
}

/// Leaves the files as they were. If one of them changed after, none is touched.
pub fn undo(done: &WorkUndo) -> Result<(), Error> {
    for b in &done.0 {
        if there(&b.file).map_err(fail)? != b.left {
            return Err(Error::Work(say!(
                "No se puede deshacer: la tarjeta cambió después.",
                "It can't be undone: the card changed after that."
            )));
        }
    }
    for b in done.0.iter().rev().filter(|b| b.text != b.left) {
        put(&b.file, b.text.as_deref()).map_err(fail)?;
    }
    Ok(())
}

/// All that is needed to change a card.
struct Desk {
    shelf: Shelf,
    board: WorkBoard,
    cards: Vec<WorkCard>,
}

impl Desk {
    fn open(p: &Project, personal: &Path) -> Result<Self, Error> {
        let shelf = Shelf::of(p, personal);
        let (board, ..) = shelf.board().map_err(broken)?;
        let cards = shelf.cards().0;
        Ok(Self { shelf, board, cards })
    }

    fn card(&self, id: &str) -> Result<WorkCard, Error> {
        let file = self.shelf.card(safe(id)?);
        match there(&file).map_err(fail)? {
            Some(text) => read_card(id, &text).map_err(|why| broken(WorkProblem { path: format!("{id}.md"), why })),
            None => Err(Error::Work(say!("Esa tarjeta ya no está.", "That card is no longer there."))),
        }
    }

    fn set(&self, c: &WorkCard) -> Result<Step, Error> {
        let file = self.shelf.card(&c.id);
        let before = there(&file).map_err(fail)?;
        Ok(Step::Set(file, write_card(c, before.as_deref(), self.shelf.language).map_err(fail)?))
    }

    fn created(&self, c: &WorkCard) -> Result<Step, Error> {
        Ok(Step::New(self.shelf.card(&c.id), write_card(c, None, self.shelf.language).map_err(fail)?))
    }

    /// The ones that are part of the work, without this one.
    fn others(&self, id: &str) -> Vec<&WorkCard> {
        self.cards.iter().filter(|c| c.id != id && c.proposal.is_none()).collect()
    }

    /// Puts it in its place, and if there is no room, all the others in theirs.
    fn placed(&self, card: &mut WorkCard, spot: &WorkSpot) -> Result<Vec<Step>, Error> {
        let others = self.others(&card.id);
        let state = self.board.seen(card.state.as_deref());
        let same = |c: &&WorkCard| self.board.seen(c.state.as_deref()) == state;
        let missing = || Error::Work(say!("La tarjeta de al lado ya no está.", "The card next to it is no longer there."));
        let find = |id: &String| others.iter().position(|c| c.id == *id).ok_or_else(missing);
        let first = *spot == WorkSpot::First || state.as_ref().is_some_and(|s| *s == self.board.reach || s == self.board.done());
        let at = match spot {
            WorkSpot::Before(id) => find(id)?,
            WorkSpot::After(id) => find(id)? + 1,
            _ if first => others.iter().position(same).unwrap_or(others.len()),
            _ => others.len(),
        };
        let below = at.checked_sub(1).map(|i| others[i].place);
        let above = others.get(at).map(|c| c.place);
        if let Some(place) = between(below, above) {
            card.place = place;
            return Ok(vec![]);
        }
        let mut steps = vec![];
        for (i, c) in others.iter().enumerate() {
            let place = (i + usize::from(i >= at)) as f64;
            steps.push(self.set(&WorkCard { place, ..(*c).clone() })?);
        }
        card.place = at as f64;
        Ok(steps)
    }

    fn epic(&self, id: &str) -> Result<Option<String>, Error> {
        if id.is_empty() {
            return Ok(None);
        }
        let known = is_name(id) && self.shelf.epic(id).is_file();
        known.then(|| Some(id.into())).ok_or_else(|| Error::Work(say!("Esa épica ya no está.", "That epic is no longer there.")))
    }

    fn state(&self, id: &str) -> Result<Option<String>, Error> {
        let known = self.board.position(id).is_some();
        known.then(|| Some(id.into())).ok_or_else(|| Error::Work(say!("Ese estado ya no está.", "That state is no longer there.")))
    }

    fn next(&self) -> u32 {
        let known = self.cards.iter().map(|c| c.number).max().unwrap_or_default();
        known.max(highest(&self.shelf.base.join(CARDS))) + 1
    }
}

/// The highest number in the names of the files: one that can't be read also has its own.
fn highest(folder: &Path) -> u32 {
    let names = fs::read_dir(folder).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok());
    names.filter_map(|n| n.split('-').next()?.parse().ok()).max().unwrap_or_default()
}

/// A number between two, with as few decimals as it can have.
fn between(below: Option<f64>, above: Option<f64>) -> Option<f64> {
    match (below, above) {
        (None, None) => Some(1.0),
        (Some(a), None) => Some(a.floor() + 1.0),
        (None, Some(b)) => Some(b.ceil() - 1.0),
        (Some(a), Some(b)) => (0..=MAX_DECIMALS).find_map(|d| {
            let scale = 10f64.powi(d);
            let place = (f64::midpoint(a, b) * scale).round() / scale;
            (a < place && place < b).then_some(place)
        }),
    }
}

/// Returns how its file is called.
pub fn add_card(p: &Project, personal: &Path, new: &NewCard) -> Result<(String, WorkUndo), Error> {
    let d = Desk::open(p, personal)?;
    let mut text = WorkText { kind: new.kind, title: new.title.clone(), epic: new.epic.clone(), ..WorkText::default() };
    tidy(&mut text)?;
    if let Some(epic) = &new.epic {
        text.epic = d.epic(epic)?;
    }
    let state = new.state.as_deref().map(|s| d.state(s)).transpose()?.flatten();
    let place = between(d.cards.iter().map(|c| c.place).reduce(f64::max), None).unwrap_or(1.0);
    let card = fresh(d.next(), text, state, place, None);
    let undo = apply(&d.shelf, vec![d.created(&card)?])?;
    Ok((card.id, undo))
}

fn fresh(number: u32, text: WorkText, state: Option<String>, place: f64, proposal: Option<WorkProposal>) -> WorkCard {
    let id = format!("{number}-{}", name_from(&text.title));
    WorkCard { id, number, repeated: false, state, place, since: Some(now()), by: None, proposal, text }
}

/// Changes only what the person changed. If somebody else changed the same thing in the meantime, nothing is saved.
pub fn edit_card(p: &Project, personal: &Path, id: &str, before: &WorkText, after: &WorkText) -> Result<(WorkEdit, WorkUndo), Error> {
    let d = Desk::open(p, personal)?;
    let mut card = d.card(id)?;
    let mut after = after.clone();
    tidy(&mut after)?;
    let (now, mut clash) = (&mut card.text, vec![]);
    if after.epic != before.epic
        && let Some(epic) = &after.epic
    {
        d.epic(epic)?;
    }
    macro_rules! join {
        ($($field:ident)*) => { $(
            if after.$field != before.$field && now.$field != after.$field {
                if now.$field == before.$field { now.$field = after.$field.clone() } else { clash.push(stringify!($field).to_string()) }
            }
        )* };
    }
    join!(kind title epic priority points tags blocked note about criteria tasks links);
    if !clash.is_empty() {
        return Ok((WorkEdit::Clash(clash), WorkUndo::default()));
    }
    Ok((WorkEdit::Saved, apply(&d.shelf, vec![d.set(&card)?])?))
}

pub fn move_card(p: &Project, personal: &Path, id: &str, to: &WorkMove) -> Result<WorkUndo, Error> {
    let d = Desk::open(p, personal)?;
    let mut card = d.card(id)?;
    if card.proposal.is_some() {
        return Err(not_accepted(&card));
    }
    if let Some(epic) = &to.epic {
        card.text.epic = d.epic(epic)?;
    }
    let state = match &to.to {
        Some(WorkTo::State(s)) => d.state(s)?,
        Some(WorkTo::Backlog) => None,
        None => card.state.clone(),
    };
    let mut steps = into(&d, &mut card, state, None, &to.spot)?;
    steps.push(d.set(&card)?);
    apply(&d.shelf, steps)
}

fn into(d: &Desk, card: &mut WorkCard, state: Option<String>, by: Option<&str>, spot: &WorkSpot) -> Result<Vec<Step>, Error> {
    let moved = state != card.state;
    if moved {
        (card.state, card.since, card.by) = (state, Some(now()), by.map(str::to_string));
    }
    if moved || *spot != WorkSpot::Usual { d.placed(card, spot) } else { Ok(vec![]) }
}

pub fn remove_card(p: &Project, personal: &Path, id: &str) -> Result<WorkUndo, Error> {
    let d = Desk::open(p, personal)?;
    apply(&d.shelf, vec![Step::Gone(d.shelf.card(safe(id)?))])
}

/// It becomes work, first in the backlog.
pub fn accept_card(p: &Project, personal: &Path, id: &str) -> Result<WorkUndo, Error> {
    let d = Desk::open(p, personal)?;
    let mut card = d.card(id)?;
    (card.proposal, card.state, card.by, card.since) = (None, None, None, Some(now()));
    let mut steps = d.placed(&mut card, &WorkSpot::First)?;
    steps.push(d.set(&card)?);
    apply(&d.shelf, steps)
}

/// Another number for one that has the same as another. Returns how its file is called now.
pub fn renumber_card(p: &Project, personal: &Path, id: &str) -> Result<(String, WorkUndo), Error> {
    let d = Desk::open(p, personal)?;
    let mut card = d.card(id)?;
    let before = there(&d.shelf.card(id)).map_err(fail)?;
    card.number = d.next();
    card.id = format!("{}-{}", card.number, name_from(&card.text.title));
    let text = write_card(&card, before.as_deref(), d.shelf.language).map_err(fail)?;
    let undo = apply(&d.shelf, vec![Step::New(d.shelf.card(&card.id), text), Step::Gone(d.shelf.card(id))])?;
    Ok((card.id, undo))
}

/// From an agent.
pub fn propose_card(p: &Project, personal: &Path, new: &NewCardProposal) -> Result<WorkCard, Error> {
    let d = Desk::open(p, personal)?;
    let (by, why) = (line(&new.by), line(&new.why));
    if by.is_empty() || why.is_empty() {
        return Err(Error::Work(say!("Falta decir quién la propone y por qué.", "Who proposes it and why is missing.")));
    }
    let item = |t: &String| WorkItem { text: t.clone(), done: false };
    let mut text = WorkText {
        kind: new.kind,
        title: new.title.clone(),
        about: new.about.clone(),
        criteria: new.criteria.iter().map(item).collect(),
        ..WorkText::default()
    };
    tidy(&mut text)?;
    if let Some(epic) = &new.epic {
        let same = |t: &str| line(t).to_lowercase() == line(epic).to_lowercase();
        let known = d.shelf.epics().0.into_iter().find(|e| same(&e.number.to_string()) || same(&e.id) || same(&e.text.title));
        let known = known.ok_or_else(|| Error::Work(say!("No hay una épica «{epic}».", "There is no epic `{epic}`.")))?;
        text.epic = Some(known.id);
    }
    let place = between(d.cards.iter().map(|c| c.place).reduce(f64::max), None).unwrap_or(1.0);
    let card = fresh(d.next(), text, None, place, Some(WorkProposal { by, why }));
    apply(&d.shelf, vec![d.created(&card)?])?;
    Ok(card)
}

/// An agent moves an accepted card, up to the state that the person chose. `which` is its number or its file, `to` the name of the
/// state and `note` how far it got.
pub fn hand_over(p: &Project, personal: &Path, which: &str, to: &str, by: &str, note: Option<&str>) -> Result<WorkCard, Error> {
    let d = Desk::open(p, personal)?;
    let mut card = one(&d.cards, which)?.clone();
    if card.proposal.is_some() {
        return Err(not_accepted(&card));
    }
    let by = line(by);
    if by.is_empty() {
        return Err(Error::Work(say!("Falta decir quién la mueve.", "Who moves it is missing.")));
    }
    let note = note.map(noted).transpose()?;
    let b = &d.board;
    let limit = b.position(&b.reach).unwrap_or_default();
    let (reach, done) = (b.name(&b.reach), b.name(b.done()));
    let same = |t: &str| t.to_lowercase() == line(to).to_lowercase();
    let Some(at) = b.states.iter().position(|s| same(&s.id) || same(&s.name)) else {
        let names = b.states[..=limit].iter().map(|s| format!("\"{}\"", s.name)).collect::<Vec<_>>().join(", ");
        return Err(Error::Work(say!("No hay un estado «{to}». Puedes usar: {names}.", "There is no state `{to}`. You can use: {names}.")));
    };
    if at > limit {
        return Err(Error::Work(say!(
            "Un agente llega hasta «{reach}». A «{}» la pasa la persona.",
            "An agent gets as far as \"{reach}\". The person moves it to \"{}\".",
            b.states[at].name
        )));
    }
    if card.state.as_deref().and_then(|s| b.position(s)).is_some_and(|now| now > limit) {
        return Err(Error::Work(say!(
            "La persona ya la pasó de «{reach}», así que no se mueve. Si le falta algo, propón otra tarjeta. Lo terminado está en «{done}».",
            "The person already took it past \"{reach}\", so it isn't moved. If something is missing, propose another card. What is finished is in \"{done}\"."
        )));
    }
    // When it is ready, what was left before no longer is.
    if note.is_some() || at == limit {
        card.text.note = note;
    }
    let state = Some(b.states[at].id.clone());
    let mut steps = into(&d, &mut card, state, Some(&by), &WorkSpot::Usual)?;
    // The same one again: it says who worked on it last.
    card.by = Some(by);
    steps.push(d.set(&card)?);
    apply(&d.shelf, steps)?;
    Ok(card)
}

fn not_accepted(c: &WorkCard) -> Error {
    Error::Work(say!(
        "La {} es una propuesta que nadie ha aceptado todavía. No se mueve.",
        "Card {} is a proposal that nobody has accepted yet. It isn't moved.",
        c.number
    ))
}

/// By its number or by its file.
pub fn one<'a>(cards: &'a [WorkCard], which: &str) -> Result<&'a WorkCard, Error> {
    let number: Option<u32> = which.trim_start_matches('#').parse().ok();
    let found: Vec<&WorkCard> = cards.iter().filter(|c| c.id == which || Some(c.number) == number).collect();
    match &found[..] {
        [only] => Ok(only),
        [] => Err(Error::Work(say!("No hay una tarjeta «{which}».", "There is no card `{which}`."))),
        several => {
            let ids = several.iter().map(|c| format!("`{}`", c.id)).collect::<Vec<_>>().join(", ");
            Err(Error::Work(say!("Hay varias con ese número. Di cuál: {ids}.", "Several have that number. Say which one: {ids}.")))
        }
    }
}

pub fn add_epic(p: &Project, personal: &Path, title: &str) -> Result<(String, WorkUndo), Error> {
    let shelf = Shelf::of(p, personal);
    let known = shelf.epics().0;
    let number = known.iter().map(|e| e.number).max().unwrap_or_default().max(highest(&shelf.base.join(EPICS))) + 1;
    let tone = TONES[known.len() % TONES.len()].to_string();
    let mut text = EpicText { title: title.into(), tone, goal: String::new() };
    tidy_epic(&mut text)?;
    let epic = WorkEpic { id: format!("{number}-{}", name_from(&text.title)), number, text };
    let undo = apply(&shelf, vec![Step::New(shelf.epic(&epic.id), write_epic(&epic, None).map_err(fail)?)])?;
    Ok((epic.id, undo))
}

pub fn edit_epic(p: &Project, personal: &Path, id: &str, before: &EpicText, after: &EpicText) -> Result<(WorkEdit, WorkUndo), Error> {
    let shelf = Shelf::of(p, personal);
    let file = shelf.epic(safe(id)?);
    let gone = || Error::Work(say!("Esa épica ya no está.", "That epic is no longer there."));
    let text = there(&file).map_err(fail)?.ok_or_else(gone)?;
    let mut epic = read_epic(id, &text).map_err(fail)?;
    let mut after = after.clone();
    tidy_epic(&mut after)?;
    let mut clash = vec![];
    for (name, now, before, after) in [
        ("title", &mut epic.text.title, &before.title, &after.title),
        ("tone", &mut epic.text.tone, &before.tone, &after.tone),
        ("goal", &mut epic.text.goal, &before.goal, &after.goal),
    ] {
        if after == before || now == after {
        } else if now == before {
            now.clone_from(after);
        } else {
            clash.push(name.to_string());
        }
    }
    if !clash.is_empty() {
        return Ok((WorkEdit::Clash(clash), WorkUndo::default()));
    }
    let undo = apply(&shelf, vec![Step::Set(file, write_epic(&epic, Some(&text)).map_err(fail)?)])?;
    Ok((WorkEdit::Saved, undo))
}

/// Its cards stay, without an epic.
pub fn remove_epic(p: &Project, personal: &Path, id: &str) -> Result<WorkUndo, Error> {
    let d = Desk::open(p, personal)?;
    let mut steps = vec![];
    for c in d.cards.iter().filter(|c| c.text.epic.as_deref() == Some(id)) {
        let mut c = c.clone();
        c.text.epic = None;
        steps.push(d.set(&c)?);
    }
    steps.push(Step::Gone(d.shelf.epic(safe(id)?)));
    apply(&d.shelf, steps)
}

/// `hash` is the one of the board that the person was looking at. The cards of a state that is gone go to the one before.
pub fn save_board(p: &Project, personal: &Path, board: &WorkBoard, hash: &str) -> Result<WorkUndo, Error> {
    let mut d = Desk::open(p, personal)?;
    let (old, sprints, now) = d.shelf.board().map_err(broken)?;
    if now != hash {
        return Err(Error::Work(say!(
            "Los estados cambiaron por fuera. Ya se ven como están ahora: vuelve a intentarlo.",
            "The states changed outside. They are shown as they are now: try again."
        )));
    }
    let mut board = board.clone();
    let mut used: Vec<String> = board.states.iter().chain(&old.states).map(|s| s.id.clone()).collect();
    used.push("backlog".into());
    for s in &mut board.states {
        s.name = line(&s.name);
        s.limit = s.limit.filter(|n| *n > 0);
        if s.id.is_empty() {
            let base = name_from(&s.name);
            s.id = (1..).map(|n| if n == 1 { base.clone() } else { format!("{base}-{n}") }).find(|x| !used.contains(x)).unwrap_or_default();
            used.push(s.id.clone());
        }
    }
    check_board(&board).map_err(Error::Work)?;
    let mut names: Vec<String> = board.states.iter().map(|s| s.name.to_lowercase()).collect();
    names.sort();
    names.dedup();
    if names.len() < board.states.len() {
        return Err(Error::Work(say!("Dos estados se llaman igual.", "Two states have the same name.")));
    }
    if board.done() != old.done() || board.position(&old.reach).is_none() {
        return Err(Error::Work(say!(
            "Ese estado tiene un papel: hasta dónde llega un agente, o qué es lo terminado.",
            "That state has a role: how far an agent gets, or what is finished."
        )));
    }
    let mut steps = vec![Step::Set(d.shelf.base.join(super::store::BOARD), d.shelf.board_text(&board, &sprints).map_err(fail)?)];
    for c in std::mem::take(&mut d.cards) {
        let Some(at) = c.state.as_deref().and_then(|s| old.position(s)) else { continue };
        if board.position(&old.states[at].id).is_none() {
            let before = old.states[..at].iter().rev().find(|s| board.position(&s.id).is_some());
            let state = before.map_or_else(|| board.states[0].id.clone(), |s| s.id.clone());
            steps.push(d.set(&WorkCard { state: Some(state), ..c })?);
        }
    }
    apply(&d.shelf, steps)
}

/// What a board needs to make sense.
pub(super) fn check_board(b: &WorkBoard) -> Result<(), String> {
    if b.states.len() < 2 {
        return Err(say!("Hacen falta al menos dos estados.", "At least two states are needed."));
    }
    let good = |s: &super::WorkState| is_name(&s.id) && !line(&s.name).is_empty() && s.name.chars().count() <= MAX_STATE;
    if !b.states.iter().all(good) {
        return Err(say!(
            "Un estado no tiene nombre, o pasa de {MAX_STATE} letras.",
            "A state has no name, or it has over {MAX_STATE} characters."
        ));
    }
    if b.states.iter().enumerate().any(|(i, s)| b.position(&s.id) != Some(i)) {
        return Err(say!("Hay dos estados con la misma clave.", "Two states have the same key."));
    }
    if b.position(&b.reach).is_none_or(|at| at + 1 == b.states.len()) {
        return Err(say!(
            "Un agente tiene que llegar a un estado anterior al último, que es el de lo terminado.",
            "An agent has to get to a state before the last one, which is what is finished."
        ));
    }
    Ok(())
}

pub fn start_sprint(p: &Project, personal: &Path, new: &NewSprint) -> Result<WorkUndo, Error> {
    let name = named(&new.name)?;
    let ends = new.ends.as_deref().map(str::trim).filter(|e| !e.is_empty());
    if ends.is_some_and(|e| NaiveDate::parse_from_str(e, "%Y-%m-%d").is_err()) {
        return Err(Error::Work(say!("Esa fecha no se entiende.", "That date isn't understood.")));
    }
    with_sprints(p, personal, |sprints, _| {
        if sprints.iter().any(|s| s.closed.is_none()) {
            return Err(Error::Work(say!("Ya hay un sprint abierto.", "There is already an open sprint.")));
        }
        sprints.push(WorkSprint { name, goal: line(&new.goal), started: now(), ends: ends.map(str::to_string), closed: None });
        Ok(vec![])
    })
}

/// What is not finished stays where it is, or goes back to the backlog.
pub fn end_sprint(p: &Project, personal: &Path, to_backlog: bool) -> Result<WorkUndo, Error> {
    with_sprints(p, personal, |sprints, d| {
        let gone = || Error::Work(say!("No hay un sprint abierto.", "There is no open sprint."));
        sprints.iter_mut().find(|s| s.closed.is_none()).ok_or_else(gone)?.closed = Some(now());
        let left = d
            .cards
            .iter()
            .filter(|c| to_backlog && c.state.is_some() && d.board.seen(c.state.as_deref()).as_deref() != Some(d.board.done()));
        left.map(|c| d.set(&WorkCard { state: None, since: Some(now()), by: None, ..c.clone() })).collect()
    })
}

fn with_sprints(
    p: &Project,
    personal: &Path,
    change: impl FnOnce(&mut Vec<WorkSprint>, &Desk) -> Result<Vec<Step>, Error>,
) -> Result<WorkUndo, Error> {
    let d = Desk::open(p, personal)?;
    let (board, mut sprints, _) = d.shelf.board().map_err(broken)?;
    let mut steps = change(&mut sprints, &d)?;
    steps.push(Step::Set(d.shelf.base.join(super::store::BOARD), d.shelf.board_text(&board, &sprints).map_err(fail)?));
    apply(&d.shelf, steps)
}

/// In a single line.
fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn named(title: &str) -> Result<String, Error> {
    let title = line(title);
    if title.is_empty() {
        return Err(Error::Work(say!("Falta el título.", "The title is missing.")));
    }
    if title.chars().count() > MAX_TITLE {
        return Err(Error::Work(say!(
            "El título pasa de {MAX_TITLE} letras. Lo demás va en de qué trata.",
            "The title has over {MAX_TITLE} characters. The rest goes in what it is about."
        )));
    }
    Ok(title)
}

fn noted(note: &str) -> Result<String, Error> {
    let note = line(note);
    if note.is_empty() {
        return Err(Error::Work(say!("Falta decir en qué quedó.", "How far it got is missing.")));
    }
    if note.chars().count() > MAX_NOTE {
        return Err(Error::Work(say!(
            "Lo que dice en qué quedó pasa de {MAX_NOTE} letras. Basta con qué está hecho, qué falta y el paso siguiente.",
            "What says how far it got has over {MAX_NOTE} characters. What is done, what is left and the next step are enough."
        )));
    }
    Ok(note)
}

fn long(text: &str) -> Result<String, Error> {
    let text = text.replace("\r\n", "\n").trim().to_string();
    if text.chars().count() > MAX_TEXT {
        return Err(Error::Work(say!("El texto pasa de {MAX_TEXT} letras.", "The text has over {MAX_TEXT} characters.")));
    }
    Ok(text)
}

fn tidy(t: &mut WorkText) -> Result<(), Error> {
    t.title = named(&t.title)?;
    t.about = long(&t.about)?;
    t.blocked = t.blocked.as_deref().map(line);
    t.note = t.note.as_deref().map(line).filter(|n| !n.is_empty());
    t.epic = t.epic.take().filter(|e| !e.is_empty());
    t.points = t.points.filter(|n| *n > 0);
    let mut tags: Vec<String> = vec![];
    for tag in t.tags.iter().map(|x| line(x)).filter(|x| !x.is_empty()) {
        if !tags.iter().any(|x| x.to_lowercase() == tag.to_lowercase()) {
            tags.push(tag);
        }
    }
    t.tags = tags;
    for list in [&mut t.criteria, &mut t.tasks] {
        list.iter_mut().for_each(|i| i.text = line(&i.text));
        list.retain(|i| !i.text.is_empty());
    }
    t.links.iter_mut().for_each(|x| x.to = line(&x.to));
    t.links.retain(|x| !x.to.is_empty());
    // As they are read from the file.
    t.links.sort_by_key(|x| x.kind);
    let mut seen = vec![];
    t.links.retain(|x| {
        !seen.contains(x) && {
            seen.push(x.clone());
            true
        }
    });
    Ok(())
}

fn tidy_epic(t: &mut EpicText) -> Result<(), Error> {
    (t.title, t.goal) = (named(&t.title)?, long(&t.goal)?);
    if TONES.contains(&t.tone.as_str()) { Ok(()) } else { Err(Error::Work(say!("Ese color no está.", "That color isn't there."))) }
}
