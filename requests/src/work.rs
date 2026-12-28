//! What there is to do in a project. What a person does with the cards can be undone while the app is open.

use super::{Context, Reply, lock, text};
use app_core::specs::PreparedStep;
use app_core::work::{self, EpicText, NewCard, NewSprint, WorkBoard, WorkEdit, WorkMove, WorkTarget, WorkText, WorkUndo, WorkView};
use app_core::{Project, model::Error};
use std::path::Path;

/// Does it and remembers how it was before.
fn act<T>(app: &Context, action: impl FnOnce(&Project, &Path) -> Result<(T, WorkUndo), Error>) -> Reply<T> {
    let folder = app.personal().folder().to_path_buf();
    let project = app.project()?;
    let (made, undo) = action(project, &folder).map_err(text)?;
    lock(&app.app.worked).insert(project.root().to_path_buf(), undo);
    Ok(made)
}

fn only(undo: Result<WorkUndo, Error>) -> Result<((), WorkUndo), Error> {
    undo.map(|u| ((), u))
}

pub(super) fn work(app: &Context) -> Reply<WorkView> {
    let personal = app.personal();
    work::view(app.project()?, personal.folder()).map_err(text)
}

/// What a card can be linked to.
pub(super) fn work_targets(app: &Context) -> Reply<Vec<WorkTarget>> {
    let personal = app.personal();
    work::targets(app.project()?, personal.folder()).map_err(text)
}

/// Returns how its file is called.
pub(super) fn add_card(app: &Context, card: NewCard) -> Reply<String> {
    act(app, |p, me| work::add_card(p, me, &card))
}

/// What is written isn't undone: the button would take back the last thing that was done with the cards.
pub(super) fn edit_card(app: &Context, id: String, before: WorkText, after: WorkText) -> Reply<WorkEdit> {
    let personal = app.personal();
    work::edit_card(app.project()?, personal.folder(), &id, &before, &after).map(|(done, _)| done).map_err(text)
}

pub(super) fn move_card(app: &Context, id: String, to: WorkMove) -> Reply<()> {
    act(app, |p, me| only(work::move_card(p, me, &id, &to)))
}

pub(super) fn remove_card(app: &Context, id: String) -> Reply<()> {
    act(app, |p, me| only(work::remove_card(p, me, &id)))
}

pub(super) fn accept_card(app: &Context, id: String) -> Reply<()> {
    act(app, |p, me| only(work::accept_card(p, me, &id)))
}

/// Returns how its file is called now.
pub(super) fn renumber_card(app: &Context, id: String) -> Reply<String> {
    act(app, |p, me| work::renumber_card(p, me, &id))
}

pub(super) fn add_epic(app: &Context, title: String) -> Reply<String> {
    act(app, |p, me| work::add_epic(p, me, &title))
}

pub(super) fn edit_epic(app: &Context, id: String, before: EpicText, after: EpicText) -> Reply<WorkEdit> {
    let personal = app.personal();
    work::edit_epic(app.project()?, personal.folder(), &id, &before, &after).map(|(done, _)| done).map_err(text)
}

pub(super) fn remove_epic(app: &Context, id: String) -> Reply<()> {
    act(app, |p, me| only(work::remove_epic(p, me, &id)))
}

pub(super) fn save_work_board(app: &Context, board: WorkBoard, hash: String) -> Reply<()> {
    act(app, |p, me| only(work::save_board(p, me, &board, &hash)))
}

pub(super) fn start_sprint(app: &Context, sprint: NewSprint) -> Reply<()> {
    act(app, |p, me| only(work::start_sprint(p, me, &sprint)))
}

/// What isn't finished goes back to the backlog, or stays where it is.
pub(super) fn end_sprint(app: &Context, backlog: bool) -> Reply<()> {
    act(app, |p, me| only(work::end_sprint(p, me, backlog)))
}

pub(super) fn undo_work(app: &Context) -> Reply<()> {
    let undo = lock(&app.app.worked).remove(app.project()?.root());
    work::undo(&undo.ok_or("Ya no hay nada que deshacer.")?).map_err(text)
}

/// A card as the text that an agent gets.
pub(super) fn prepare_card(app: &Context, id: String) -> Reply<PreparedStep> {
    let library = app.notebooks()?.library();
    let personal = app.personal();
    work::prepare(app.project()?, personal.folder(), &library, &id).map_err(text)
}
