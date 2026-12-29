//! What there is to do in a project: its cards, the epics they belong to and the states they go through. Each card is a text file
//! in the project's `.ai-orchestra/`, so two computers that change different ones don't collide. What the cards link to, like specs
//! or prompts, is never changed from here.

mod change;
mod links;
mod prompt;
mod store;

pub use change::{
    EpicText, NewCard, NewCardProposal, NewSprint, WorkEdit, WorkMove, WorkSpot, WorkTo, WorkUndo, accept_card, add_card, add_epic,
    edit_card, edit_epic, end_sprint, hand_over, move_card, one, propose_card, remove_card, remove_epic, renumber_card, save_board,
    start_sprint, undo,
};
pub use links::{WorkTarget, targets};
pub use prompt::prepare;
pub use store::kind_from;

use crate::kept;
use crate::language::Language;
use crate::model::Error;
use crate::notebook::is_name;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;
use store::Shelf;
use ts_rs::TS;

pub(crate) const FOLDER: &str = "trabajo";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkKind {
    /// Something that somebody wants to be able to do: a user story.
    #[default]
    Story,
    Task,
    Bug,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkPriority {
    High,
    Medium,
    Low,
}

/// Something of the project that a card is about. It lives in its own place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum WorkLinkKind {
    Prompt,
    Spec,
    Mockup,
    Tdd,
    Commit,
}

/// `to` is the name of a prompt, the folder of a spec, the file of a mockup, the number of a change or the start of a commit.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkLink {
    pub kind: WorkLinkKind,
    pub to: String,
}

/// A line with its box: something to do, or what tells that it is ready.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkItem {
    pub text: String,
    pub done: bool,
}

/// All that a person writes in a card. Only the title is needed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct WorkText {
    pub kind: WorkKind,
    pub title: String,
    pub epic: Option<String>,
    pub priority: Option<WorkPriority>,
    pub points: Option<u32>,
    pub tags: Vec<String>,
    /// Why it can't go on. Empty if it is blocked and nobody said why.
    pub blocked: Option<String>,
    /// How far an agent got, for whoever goes on: what is done, what is left and the next step.
    pub note: Option<String>,
    /// In Markdown.
    pub about: String,
    pub criteria: Vec<WorkItem>,
    pub tasks: Vec<WorkItem>,
    pub links: Vec<WorkLink>,
}

/// Who wrote a card that nobody has accepted yet, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct WorkProposal {
    pub by: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct WorkCard {
    /// The name of its file. It stays the same when the title changes.
    pub id: String,
    /// To talk about it. Two computers may have given the same one.
    pub number: u32,
    pub repeated: bool,
    /// `None` in the backlog.
    pub state: Option<String>,
    /// Its order among all of them.
    pub place: f64,
    /// Since when it is in its state, in milliseconds since 1970.
    pub since: Option<u64>,
    /// The agent that left it there. `None` if it was the person.
    pub by: Option<String>,
    /// It is not part of the work until the person accepts it.
    pub proposal: Option<WorkProposal>,
    pub text: WorkText,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct WorkEpic {
    pub id: String,
    pub number: u32,
    #[serde(flatten)]
    pub text: EpicText,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkState {
    /// Empty in one that isn't saved yet.
    pub id: String,
    pub name: String,
    /// With more cards than these, it says so.
    pub limit: Option<u32>,
}

/// Off until the person turns them on.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkOptions {
    pub sprints: bool,
    pub points: bool,
    pub limits: bool,
    pub progress: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct WorkSprint {
    pub name: String,
    pub goal: String,
    /// Milliseconds since 1970.
    pub started: u64,
    /// The day it should end, as `2026-12-28`.
    pub ends: Option<String>,
    pub closed: Option<u64>,
}

/// The states, in order. The last one is always what is finished, and only the person moves cards to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkBoard {
    pub states: Vec<WorkState>,
    /// How far an agent can move a card. Never the last one.
    pub reach: String,
    pub options: WorkOptions,
}

/// A file that couldn't be understood. It isn't touched.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct WorkProblem {
    pub path: String,
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct WorkView {
    pub board: WorkBoard,
    /// To know, when saving the board, that nobody else changed it.
    pub board_hash: String,
    /// The one that is open.
    pub sprint: Option<WorkSprint>,
    /// The ones that ended, the last one first.
    pub past: Vec<WorkSprint>,
    /// In their order.
    pub cards: Vec<WorkCard>,
    pub epics: Vec<WorkEpic>,
    pub problems: Vec<WorkProblem>,
    /// Whether it is kept in the project, and so it reaches other computers.
    pub travels: bool,
}

impl WorkBoard {
    /// What a project has until somebody changes it.
    fn new(l: Language) -> Self {
        let state = |id: &str, name: &str| WorkState { id: id.into(), name: name.into(), limit: None };
        Self {
            states: vec![
                state("por-hacer", l.of("Por hacer", "To do")),
                state("en-curso", l.of("En curso", "In progress")),
                state("por-revisar", l.of("Por revisar", "To review")),
                state("hecho", l.of("Hecho", "Done")),
            ],
            reach: "por-revisar".into(),
            options: WorkOptions::default(),
        }
    }

    pub fn position(&self, id: &str) -> Option<usize> {
        self.states.iter().position(|s| s.id == id)
    }

    /// The state of what is finished.
    pub fn done(&self) -> &str {
        self.states.last().map_or("", |s| &s.id)
    }

    pub fn name<'a>(&'a self, id: &'a str) -> &'a str {
        self.states.iter().find(|s| s.id == id).map_or(id, |s| &s.name)
    }

    /// The state it is seen in. If another computer took it away, the first one.
    fn seen(&self, state: Option<&str>) -> Option<String> {
        let state = state?;
        Some(if self.position(state).is_some() { state.into() } else { self.states[0].id.clone() })
    }
}

pub fn view(p: &Project, personal: &Path) -> Result<WorkView, Error> {
    let shelf = Shelf::of(p, personal);
    let mut problems = vec![];
    let (board, sprints, board_hash) = shelf.board().unwrap_or_else(|e| {
        problems.push(e);
        (WorkBoard::new(p.language()), vec![], String::new())
    });
    let (cards, wrong) = shelf.cards();
    problems.extend(wrong);
    let (epics, wrong) = shelf.epics();
    problems.extend(wrong);
    let mut used = BTreeMap::new();
    cards.iter().for_each(|c| *used.entry(c.number).or_insert(0) += 1);
    let cards = cards.into_iter().map(|c| WorkCard { repeated: used[&c.number] > 1, state: board.seen(c.state.as_deref()), ..c }).collect();
    let (past, open): (Vec<_>, Vec<_>) = sprints.into_iter().rev().partition(|s| s.closed.is_some());
    Ok(WorkView { board, board_hash, sprint: open.into_iter().next(), past, cards, epics, problems, travels: shelf.in_project })
}

/// What waits for the person: what the agents propose, and what is ready to be reviewed.
pub(crate) fn waiting(p: &Project, personal: &Path) -> usize {
    let shelf = Shelf::of(p, personal);
    let Ok((board, ..)) = shelf.board() else { return 0 };
    shelf.cards().0.iter().filter(|c| c.proposal.is_some() || c.state.as_deref() == Some(&board.reach)).count()
}

/// Where its files are, to know when they change.
pub(crate) fn folders(p: &Project) -> Vec<String> {
    let shelf = Shelf::of(p, Path::new(""));
    if !shelf.in_project {
        return vec![];
    }
    let base = shelf.base;
    [base.clone(), base.join(store::CARDS), base.join(store::EPICS)].iter().map(|f| f.to_string_lossy().into_owned()).collect()
}

/// The cards from before the project had where to keep them go with it.
pub(crate) fn bring_home(p: &Project, personal: &Path) {
    let shelf = Shelf::of(p, personal);
    let mine = store::mine(p, personal);
    if shelf.in_project && mine.is_dir() && kept::apart(&shelf.base).and_then(|()| kept::copy_missing(&mine, &shelf.base)).is_ok() {
        kept::set_aside(&mine);
    }
}

/// It comes from the window or from the terminal, and it is part of a path.
fn safe(id: &str) -> Result<&str, Error> {
    if is_name(id) { Ok(id) } else { Err(Error::BadName(id.into())) }
}
