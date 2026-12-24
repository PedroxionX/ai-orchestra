//! Desktop window. Forwards the UI's requests to the core and has no rules of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use app_core::personal::data_folder;
use app_core::update::{self, Update};
use app_core::{Project, ProjectView, ProjectWatcher};
use app_requests::{App, Reply, json, lock, path_of, text};
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::ipc::{InvokeResponseBody, Response};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct AppState {
    app: App,
    current: Mutex<Option<OpenProject>>,
    /// The UI has something that would be lost, so it is asked before closing.
    unsaved: AtomicBool,
}

struct OpenProject {
    project: Arc<Project>,
    /// Dropping it stops the watching.
    _watcher: Option<ProjectWatcher>,
}

/// Everything that the browser can ask for too.
#[tauri::command(async)]
fn request(name: String, args: Value, window: AppHandle, state: State<AppState>) -> Reply<Response> {
    let answer = match name.as_str() {
        "startup" => json(&state.app.startup()),
        "open" => open(args["path"].as_str().unwrap_or_default(), window, &state),
        _ => {
            let project = lock(&state.current).as_ref().map(|c| c.project.clone());
            state.app.call(project, &name, args)
        }
    }?;
    Ok(Response::new(InvokeResponseBody::Json(answer)))
}

fn open(path: &str, window: AppHandle, state: &AppState) -> Reply<String> {
    let project = Project::open(&path_of(path)).map_err(text)?;
    let watcher = app_core::watch(&project, move |p| {
        let state = window.state::<AppState>();
        let mut current = lock(&state.current);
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
    let project = Arc::new(project);
    *lock(&state.current) = Some(OpenProject { project: project.clone(), _watcher: watcher });
    json(&state.app.opened(&project, watch_error))
}

#[tauri::command]
fn set_unsaved(unsaved: bool, state: State<AppState>) {
    state.unsaved.store(unsaved, Ordering::Relaxed);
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

/// Saves the final text wherever the user chooses in the system's dialog. `false` if they cancel.
#[tauri::command(async)]
fn export_text(name: String, content: String, app: AppHandle) -> Reply<bool> {
    let dialog = app.dialog().file().set_title("Guardar el resultado").set_file_name(format!("{name}.md")).add_filter("Markdown", &["md"]);
    let Some(file) = dialog.blocking_save_file() else { return Ok(false) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map(|()| true).map_err(|e| format!("No pude guardar «{}»: {e}", path.display()))
}

/// Asks GitHub, and only because the person asked. Only the window has this: a browser must not install programs.
#[tauri::command(async)]
fn look_for_update() -> Reply<Update> {
    update::look()
}

#[tauri::command(async)]
fn install_update(version: String) -> Reply<()> {
    update::install(&version)
}

/// Closes and opens again, now with the new version.
#[tauri::command]
fn reopen(app: AppHandle) {
    app.request_restart();
}

fn main() {
    let data = data_folder().expect("no encuentro tu carpeta personal");
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { app: App::new(data), current: Mutex::new(None), unsaved: AtomicBool::new(false) })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<AppState>().unsaved.load(Ordering::Relaxed)
                && window.emit("close-asked", ()).is_ok()
            {
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            request,
            set_unsaved,
            close_window,
            choose_folder,
            export_text,
            look_for_update,
            install_update,
            reopen
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo abrir la ventana");
}
