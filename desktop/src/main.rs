//! Desktop window. Forwards the UI's requests to the core and has no rules of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use app_core::architecture::{self, ArchitectureView};
use app_core::claude::{Instructions, OutsidePlace, instructions};
use app_core::documents::{self, DocumentReview};
use app_core::index::{self, IndexView, Zone, ZoneReview};
use app_core::logbook::{self, LogChange, LogPlan, LogbookView};
use app_core::model::Error;
use app_core::notebook::{
    BlockView, Diagnostic, Document, Kind, NotebookView, Notebooks, OfferedPiece, Origin, Piece, Preview, PromptDocument, Proposal,
    SaveResult, Tray, Values, check_piece, piece_from_text, preview, with_purpose,
};
use app_core::personal::{Appearance, CanvasLayout, Personal, RecentProject, data_folder, home};
use app_core::places::{self, Move};
use app_core::prepare::{self, Plan, PlannedFile};
use app_core::structure::Structure;
use app_core::{FileContent, Project, ProjectView, ProjectWatcher};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use ts_rs::TS;

/// Errors reach the UI as text that can be shown as is.
type Reply<T> = Result<T, String>;

struct AppState {
    personal: Mutex<Personal>,
    current: Mutex<Option<OpenProject>>,
    /// The UI has something that would be lost, so it is asked before closing.
    unsaved: AtomicBool,
}

struct OpenProject {
    project: Arc<Project>,
    /// Dropping it stops the watching.
    _watcher: Option<ProjectWatcher>,
}

#[derive(Serialize, TS)]
#[ts(export)]
struct Startup {
    recent: Vec<RecentProject>,
    appearance: Appearance,
    /// The user's home folder, so paths can be shown with `~`.
    home: String,
    version: String,
}

#[derive(Serialize, TS)]
#[ts(export)]
struct OpenedProject {
    view: ProjectView,
    canvas: CanvasLayout,
    /// Why the project could not be watched, if it could not.
    watch_error: Option<String>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl AppState {
    /// Looks where it is each time: the user may have moved it, here or from the terminal.
    fn personal(&self) -> MutexGuard<'_, Personal> {
        let mut p = lock(&self.personal);
        if let Some(folder) = Personal::default_folder().filter(|f| f != p.folder()) {
            *p = Personal::open(folder);
        }
        p
    }

    fn project(&self) -> Reply<Arc<Project>> {
        lock(&self.current).as_ref().map(|a| a.project.clone()).ok_or("No hay ningún proyecto abierto.".into())
    }
}

fn text(e: Error) -> String {
    e.to_string()
}

#[tauri::command]
fn startup(app: State<AppState>) -> Startup {
    let p = app.personal();
    Startup {
        recent: p.recent(),
        appearance: p.state.appearance.clone(),
        home: home().map(|c| c.display().to_string()).unwrap_or_default(),
        version: env!("CARGO_PKG_VERSION").into(),
    }
}

#[tauri::command]
fn set_unsaved(unsaved: bool, app: State<AppState>) {
    app.unsaved.store(unsaved, Ordering::Relaxed);
}

/// The user was asked and prefers to lose it.
#[tauri::command]
fn close_window(window: WebviewWindow) -> Reply<()> {
    window.destroy().map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn choose_folder(app: AppHandle) -> Option<String> {
    let folder = app.dialog().file().set_title("Abrir un proyecto").blocking_pick_folder()?;
    Some(folder.into_path().ok()?.display().to_string())
}

#[tauri::command(async)]
fn open(path: String, window: AppHandle, app: State<AppState>) -> Reply<OpenedProject> {
    let path = match (path.trim().strip_prefix("~/"), home()) {
        (Some(rest), Some(home)) => home.join(rest),
        _ => PathBuf::from(path.trim()),
    };
    let project = Project::open(&path).map_err(text)?;
    let root = project.root().to_path_buf();
    let watcher = app_core::watch(&project, move |p| {
        let app = window.state::<AppState>();
        let mut current = lock(&app.current);
        // A late notice from another project must not replace the one on screen.
        if let Some(a) = current.as_mut().filter(|a| a.project.root() == p.root()) {
            let _ = window.emit("project-changed", ProjectView::from(&p));
            a.project = Arc::new(p);
        }
    });
    let (watcher, watch_error) = match watcher {
        Ok(v) => (Some(v), None),
        Err(e) => (None, Some(text(e))),
    };
    let view = ProjectView::from(&project);
    *lock(&app.current) = Some(OpenProject { project: Arc::new(project), _watcher: watcher });

    let mut personal = app.personal();
    personal.remember(RecentProject {
        path: view.root.clone(),
        name: view.name.clone(),
        files: view.files.len(),
        issues: view.issues.len(),
        opened_at: SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
        exists: true,
    });
    // Failing to remember it must not prevent opening it.
    let _ = personal.save();
    Ok(OpenedProject { view, canvas: personal.canvas(&root), watch_error })
}

#[tauri::command(async)]
fn read(path: String, app: State<AppState>) -> Reply<FileContent> {
    app.project()?.content(&path).map_err(text)
}

/// What would change in a document of the project. Nothing is written.
#[tauri::command(async)]
fn review_document(path: String, content: String, expected: String, app: State<AppState>) -> Reply<DocumentReview> {
    documents::review(&*app.project()?, &path, &content, &expected).map_err(text)
}

#[tauri::command(async)]
fn save_document(path: String, content: String, expected: String, app: State<AppState>) -> Reply<()> {
    documents::save(&*app.project()?, &path, &content, &expected).map_err(text)
}

#[tauri::command(async)]
fn structure(path: String, app: State<AppState>) -> Reply<Structure> {
    app.project()?.structure(&path).map_err(text)
}

#[tauri::command(async)]
fn received_instructions(folder: String, app: State<AppState>) -> Reply<Instructions> {
    let permissions = app.personal().permissions();
    Ok(instructions(&*app.project()?, &folder, &permissions))
}

#[tauri::command(async)]
fn outline(folder: String, app: State<AppState>) -> Reply<String> {
    let permissions = app.personal().permissions();
    Ok(app_core::outline::outline(&*app.project()?, &folder, &permissions))
}

#[tauri::command]
fn set_permission(place: OutsidePlace, allowed: bool, app: State<AppState>) -> Reply<()> {
    let mut p = app.personal();
    p.set_permission(place, allowed);
    p.save().map_err(text)
}

#[tauri::command]
fn save_appearance(appearance: Appearance, app: State<AppState>) -> Reply<()> {
    let mut p = app.personal();
    p.state.appearance = appearance;
    p.save().map_err(text)
}

#[tauri::command]
fn save_canvas(canvas: CanvasLayout, app: State<AppState>) -> Reply<()> {
    let project = app.project()?;
    app.personal().save_canvas(project.root(), &canvas).map_err(text)
}

#[derive(Serialize, TS)]
#[ts(export)]
struct NotebookState {
    view: NotebookView,
    /// Whether the user allowed writing in the project's notebook.
    approved: bool,
    /// Where the project's notebook is, or would be.
    folder: String,
    /// Pieces that came with a later version than the user's notebook.
    offered: Vec<OfferedPiece>,
}

impl AppState {
    fn notebooks(&self) -> Reply<Notebooks> {
        let project = self.project()?;
        Ok(self.personal().notebooks(project.root()))
    }
}

#[tauri::command(async)]
fn notebook(app: State<AppState>) -> Reply<NotebookState> {
    let approved = app.personal().approved(app.project()?.root());
    let notebooks = app.notebooks()?;
    let folder = notebooks.base(Origin::Project).map(|f| f.display().to_string()).unwrap_or_default();
    let offered = app.personal().offered(&notebooks);
    Ok(NotebookState { view: NotebookView::from(&notebooks), approved, folder, offered })
}

#[tauri::command(async)]
fn add_pieces(names: Vec<String>, app: State<AppState>) -> Reply<()> {
    app.notebooks()?.add_missing(&names).map_err(text)
}

/// They are not offered again.
#[tauri::command(async)]
fn decline_pieces(names: Vec<String>, app: State<AppState>) -> Reply<()> {
    let mut personal = app.personal();
    personal.decline(names);
    personal.save().map_err(text)
}

/// The folders that still have their earlier name: the user's and the open project's.
#[tauri::command(async)]
fn pending_moves(app: State<AppState>) -> Vec<Move> {
    let personal = data_folder().and_then(|d| places::pending(Origin::Personal, &d));
    let project = app.project().ok().and_then(|p| places::pending(Origin::Project, p.root()));
    personal.into_iter().chain(project).collect()
}

/// Called with what the user saw and accepted.
#[tauri::command(async)]
fn accept_move(seen: Move, app: State<AppState>) -> Reply<()> {
    // Nothing is saved there meanwhile.
    let _personal = app.personal();
    let mine = match seen.whose {
        Origin::Personal => data_folder(),
        Origin::Project => app.project().ok().map(|p| p.root().to_path_buf()),
    };
    if mine.as_ref() != Some(&seen.base) {
        return Err("Esa carpeta no es la tuya ni la del proyecto abierto.".into());
    }
    places::accept(&seen).map_err(text)
}

/// Where to work, by task. `None` if the project has no index yet.
#[tauri::command(async)]
fn project_index(app: State<AppState>) -> Reply<Option<IndexView>> {
    let mut view = index::view(&*app.project()?).map_err(text)?;
    if let Some(v) = &mut view {
        app.personal().mark_tasks(&mut v.zones);
    }
    Ok(view)
}

/// How the tasks would be written, while the user edits them.
#[tauri::command(async)]
fn review_index(zones: Vec<Zone>, app: State<AppState>) -> Reply<Vec<ZoneReview>> {
    Ok(index::review(&*app.project()?, &zones))
}

/// Called after the user saw the whole file and accepted.
#[tauri::command(async)]
fn save_index(zones: Vec<Zone>, expected: String, app: State<AppState>) -> Reply<SaveResult> {
    index::save(&*app.project()?, &zones, &expected).map_err(text)
}

#[tauri::command(async)]
fn project_architecture(app: State<AppState>) -> Reply<ArchitectureView> {
    architecture::view(&*app.project()?).map_err(text)
}

#[tauri::command(async)]
fn preparation(app: State<AppState>) -> Reply<Plan> {
    // As it is now: the last change may not have been noticed yet.
    prepare::plan(&Project::open(app.project()?.root()).map_err(text)?, None).map_err(text)
}

/// Called with the files the user saw and accepted.
#[tauri::command(async)]
fn accept_preparation(seen: Vec<PlannedFile>, app: State<AppState>) -> Reply<()> {
    prepare::accept(app.project()?.root(), &seen, None).map_err(text)
}

#[derive(Serialize, TS)]
#[ts(export)]
struct TrayState {
    proposals: Vec<Proposal>,
    /// How many wait for other projects.
    elsewhere: usize,
    /// Where the project's notebook is, or would be.
    folder: String,
}

impl AppState {
    /// With the project as it is now: what is accepted must be what was seen.
    fn with_tray<T>(&self, action: impl FnOnce(&Tray, &Notebooks) -> Result<T, Error>) -> Reply<T> {
        let project = Project::open(self.project()?.root()).map_err(text)?;
        let notebooks = self.notebooks()?;
        action(&Tray::new(&notebooks, Some(&project)), &notebooks).map_err(text)
    }
}

/// What agents have proposed for this project and for the personal notebook.
#[tauri::command(async)]
fn proposals(app: State<AppState>) -> Reply<TrayState> {
    app.with_tray(|tray, notebooks| {
        let (proposals, elsewhere) = tray.list();
        let folder = notebooks.base(Origin::Project).map(|f| f.display().to_string()).unwrap_or_default();
        Ok(TrayState { proposals, elsewhere, folder })
    })
}

/// Called with the fingerprint of what the user saw. Says whether an earlier version was replaced.
#[tauri::command(async)]
fn accept_proposal(tray: Origin, id: String, seen: String, app: State<AppState>) -> Reply<bool> {
    let done = app.with_tray(|t, _| t.accept(tray, &id, &seen))?;
    if !done.tasks.is_empty() {
        let mut p = app.personal();
        p.remember_tasks(done.tasks);
        // The index is already saved: not remembering who wrote it is not a failure.
        let _ = p.save();
    }
    Ok(done.replaced)
}

#[tauri::command(async)]
fn reject_proposal(tray: Origin, id: String, app: State<AppState>) -> Reply<()> {
    app.with_tray(|t, _| t.reject(tray, &id))
}

#[tauri::command(async)]
fn edit_proposal(tray: Origin, id: String, content: String, seen: String, app: State<AppState>) -> Reply<()> {
    app.with_tray(|t, _| t.edit(tray, &id, &content, &seen))
}

/// Called after the user saw which folder it is and accepted.
#[tauri::command]
fn approve_notebook(app: State<AppState>) -> Reply<()> {
    let project = app.project()?;
    let mut p = app.personal();
    p.approve(project.root());
    p.save().map_err(text)
}

#[tauri::command(async)]
fn read_prompt(origin: Origin, name: String, app: State<AppState>) -> Reply<PromptDocument> {
    app.notebooks()?.prompt(origin, &name).map_err(text)
}

#[tauri::command(async)]
fn create_prompt(origin: Origin, title: String, app: State<AppState>) -> Reply<String> {
    app.notebooks()?.create_prompt(origin, &title).map_err(text)
}

#[tauri::command(async)]
fn save_prompt(origin: Origin, name: String, title: String, body: String, expected: String, app: State<AppState>) -> Reply<SaveResult> {
    app.notebooks()?.save_prompt(origin, &name, &title, &body, &expected).map_err(text)
}

#[tauri::command(async)]
fn preview_prompt(body: String, app: State<AppState>) -> Reply<Preview> {
    Ok(preview(&body, &app.notebooks()?.library()))
}

#[tauri::command(async)]
fn new_block(piece: String, app: State<AppState>) -> Reply<Option<BlockView>> {
    Ok(app.notebooks()?.library().new_block(&piece))
}

#[tauri::command(async)]
fn edit_block(raw: String, values: Values, app: State<AppState>) -> Reply<Option<BlockView>> {
    Ok(app.notebooks()?.library().edit_block(&raw, &values))
}

#[tauri::command(async)]
fn read_piece(origin: Origin, name: String, app: State<AppState>) -> Reply<Document> {
    app.notebooks()?.read(origin, Kind::Piece, &name).map_err(text)
}

/// What is wrong with a piece while it is being written.
#[tauri::command(async)]
fn check_piece_text(content: String, app: State<AppState>) -> Reply<Vec<Diagnostic>> {
    let library = app.notebooks()?.library();
    Ok(match Piece::parse(&content) {
        Ok(p) => check_piece(&p, &library).into_iter().chain(p.warnings).collect(),
        Err(errors) => errors,
    })
}

#[tauri::command(async)]
fn save_piece(origin: Origin, name: String, content: String, expected: Option<String>, app: State<AppState>) -> Reply<SaveResult> {
    app.notebooks()?.save_piece(origin, &name, &content, expected.as_deref()).map_err(text)
}

#[tauri::command(async)]
fn create_piece(
    origin: Origin,
    name: String,
    description: String,
    purpose: String,
    content: String,
    app: State<AppState>,
) -> Reply<SaveResult> {
    app.notebooks()?.save_piece(origin, &name, &piece_from_text(&name, &description, &purpose, &content), None).map_err(text)
}

/// The text of a piece, saying what it is.
#[tauri::command]
fn set_purpose(content: String, purpose: String) -> Option<String> {
    with_purpose(&content, &purpose)
}

#[tauri::command(async)]
fn mark_used(origin: Origin, name: String, content: String, when: String, app: State<AppState>) -> Reply<String> {
    app.notebooks()?.mark_used(origin, &name, &content, &when).map_err(text)
}

#[tauri::command(async)]
fn logbook(app: State<AppState>) -> Reply<LogbookView> {
    Ok(logbook::view(&*app.project()?, &app.notebooks()?))
}

/// The row as it would be written, to see it before accepting.
#[tauri::command(async)]
fn plan_log(change: LogChange, app: State<AppState>) -> Reply<LogPlan> {
    logbook::plan(&*app.project()?, &app.notebooks()?, &change).map_err(text)
}

#[tauri::command(async)]
fn save_log(change: LogChange, seen: LogPlan, app: State<AppState>) -> Reply<()> {
    logbook::save(&*app.project()?, &app.notebooks()?, &change, &seen).map_err(text)
}

/// Keeps the exact text of the prompt too.
#[tauri::command(async)]
fn mark_in_log(change: LogChange, seen: LogPlan, content: String, when: String, app: State<AppState>) -> Reply<()> {
    logbook::mark(&*app.project()?, &app.notebooks()?, &change, &seen, &content, &when).map_err(text)
}

#[tauri::command(async)]
fn read_used(origin: Origin, file: String, app: State<AppState>) -> Reply<String> {
    app.notebooks()?.read_used(origin, &file).map_err(text)
}

/// Saves the final text wherever the user chooses in the system's dialog. `false` if they cancel.
#[tauri::command(async)]
fn export_text(name: String, content: String, app: AppHandle) -> Reply<bool> {
    let dialog = app.dialog().file().set_title("Guardar el resultado").set_file_name(format!("{name}.md")).add_filter("Markdown", &["md"]);
    let Some(file) = dialog.blocking_save_file() else { return Ok(false) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map(|()| true).map_err(|e| format!("No pude guardar «{}»: {e}", path.display()))
}

fn main() {
    let folder = Personal::default_folder().expect("no encuentro tu carpeta personal");
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { personal: Mutex::new(Personal::open(folder)), current: Mutex::new(None), unsaved: AtomicBool::new(false) })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<AppState>().unsaved.load(Ordering::Relaxed)
                && window.emit("close-asked", ()).is_ok()
            {
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            startup,
            set_unsaved,
            close_window,
            choose_folder,
            open,
            read,
            review_document,
            save_document,
            structure,
            received_instructions,
            outline,
            set_permission,
            save_appearance,
            save_canvas,
            notebook,
            add_pieces,
            decline_pieces,
            pending_moves,
            accept_move,
            project_index,
            review_index,
            save_index,
            project_architecture,
            preparation,
            accept_preparation,
            proposals,
            accept_proposal,
            reject_proposal,
            edit_proposal,
            approve_notebook,
            read_prompt,
            create_prompt,
            save_prompt,
            preview_prompt,
            new_block,
            edit_block,
            read_piece,
            check_piece_text,
            save_piece,
            create_piece,
            set_purpose,
            mark_used,
            logbook,
            plan_log,
            save_log,
            mark_in_log,
            read_used,
            export_text
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}
