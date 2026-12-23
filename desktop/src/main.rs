//! Desktop window. Forwards the UI's requests to the core and has no rules of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use app_core::claude::{Instructions, OutsidePlace, instructions};
use app_core::personal::{Appearance, CanvasLayout, Personal, RecentProject, home};
use app_core::{FileContent, Project, ProjectView, ProjectWatcher};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use ts_rs::TS;

/// Errors reach the UI as text that can be shown as is.
type Reply<T> = Result<T, String>;

struct AppState {
    personal: Mutex<Personal>,
    current: Mutex<Option<OpenProject>>,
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
    fn project(&self) -> Reply<Arc<Project>> {
        lock(&self.current).as_ref().map(|a| a.project.clone()).ok_or("No hay ningún proyecto abierto.".into())
    }
}

fn text(e: app_core::model::Error) -> String {
    e.to_string()
}

#[tauri::command]
fn startup(app: State<AppState>) -> Startup {
    let p = lock(&app.personal);
    Startup {
        recent: p.recent(),
        appearance: p.state.appearance.clone(),
        home: home().map(|c| c.display().to_string()).unwrap_or_default(),
    }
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

    let mut personal = lock(&app.personal);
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

#[tauri::command(async)]
fn received_instructions(folder: String, app: State<AppState>) -> Reply<Instructions> {
    let permissions = lock(&app.personal).permissions();
    Ok(instructions(&*app.project()?, &folder, &permissions))
}

#[tauri::command(async)]
fn outline(folder: String, app: State<AppState>) -> Reply<String> {
    let permissions = lock(&app.personal).permissions();
    Ok(app_core::outline::outline(&*app.project()?, &folder, &permissions))
}

#[tauri::command]
fn set_permission(place: OutsidePlace, allowed: bool, app: State<AppState>) -> Reply<()> {
    let mut p = lock(&app.personal);
    p.set_permission(place, allowed);
    p.save().map_err(text)
}

#[tauri::command]
fn save_appearance(appearance: Appearance, app: State<AppState>) -> Reply<()> {
    let mut p = lock(&app.personal);
    p.state.appearance = appearance;
    p.save().map_err(text)
}

#[tauri::command]
fn save_canvas(canvas: CanvasLayout, app: State<AppState>) -> Reply<()> {
    let project = app.project()?;
    lock(&app.personal).save_canvas(project.root(), &canvas).map_err(text)
}

fn main() {
    let folder = Personal::default_folder().expect("no encuentro tu carpeta personal");
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { personal: Mutex::new(Personal::open(folder)), current: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![
            startup,
            choose_folder,
            open,
            read,
            received_instructions,
            outline,
            set_permission,
            save_appearance,
            save_canvas
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}
