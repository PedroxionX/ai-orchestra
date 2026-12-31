//! Desktop window. Forwards the UI's requests to the core and has no rules of its own.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(unix)]
mod agents;
#[cfg(windows)]
#[path = "agents_windows.rs"]
mod agents;
#[cfg(all(target_os = "macos", feature = "driven"))]
mod driven;
#[cfg(unix)]
mod network;
#[cfg(windows)]
#[path = "network_windows.rs"]
mod network;
#[cfg(target_os = "macos")]
mod quit;
#[cfg(target_os = "macos")]
mod shut;
mod terminal;

use app_core::personal::data_folder;
use app_core::received::{DraggedFiles, DroppedFiles};
use app_core::update::{self, Update};
use app_requests::{App, Reply, lock};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::http;
use tauri::ipc::{InvokeResponseBody, Response};
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, PhysicalPosition, RunEvent, State, WebviewWindow, Window, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct AppState {
    app: App,
    /// Where the files that were dropped last are. The UI never knows it: it only asks for what they have.
    dropped: Mutex<Vec<PathBuf>>,
    /// The UI has something that isn't saved, so it is asked before closing.
    unsaved: AtomicBool,
    terminals: terminal::Terminals,
    agents: agents::Agents,
}

/// Everything that the browser can ask for too. `project` is the folder of the one it is about.
#[tauri::command(async)]
fn request(project: Option<PathBuf>, name: String, args: Value, app: AppHandle, state: State<AppState>) -> Reply<Response> {
    let reply = state.app.call(project.as_deref(), &name, args)?;
    if let ("close", Some(project)) = (name.as_str(), &project) {
        state.terminals.close_project(project);
    }
    if name == "open" {
        // Another window may have allowed the agents in it. If this one can't listen, `ai-orchestra run` says that nobody does.
        let _ = agents::refresh(&app);
    }
    Ok(Response::new(InvokeResponseBody::Json(reply)))
}

/// The files that were just dropped on the screen of a project. Only once.
#[tauri::command(async)]
fn take_dropped(project: PathBuf, state: State<AppState>) -> Reply<DroppedFiles> {
    let paths = std::mem::take(&mut *lock(&state.dropped));
    state.app.dropped(&project, &paths)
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

/// The window takes the files that are dropped: on Linux, its web view would only see that there is something.
fn dragged(window: &Window, event: &DragDropEvent) {
    // Only Windows counts real pixels here.
    let scale = if cfg!(windows) { window.scale_factor().unwrap_or(1.0) } else { 1.0 };
    let place = |p: &PhysicalPosition<f64>| (p.x / scale, p.y / scale);
    let app = window.app_handle().clone();
    let tell = move |what: DraggedFiles| {
        let _ = app.emit("files-dragged", what);
    };
    match event {
        DragDropEvent::Enter { position, .. } | DragDropEvent::Over { position } => {
            let (x, y) = place(position);
            tell(DraggedFiles::Over { x, y });
        }
        DragDropEvent::Drop { paths, position } => {
            let (x, y) = place(position);
            *lock(&window.state::<AppState>().dropped) = paths.clone();
            tell(DraggedFiles::Dropped { x, y });
        }
        _ => tell(DraggedFiles::Left),
    }
}

/// The address of the mockups, which is not the one of the UI. This is all that a frame reaches.
const MOCKUPS: &str = if cfg!(windows) { "http://vitrina.localhost/" } else { "vitrina://localhost/" };

fn mockup(app: &AppHandle, asked: &str) -> http::Response<Vec<u8>> {
    #[cfg(target_os = "macos")]
    let shut = tauri::is_dev() || shut::is_shut();
    #[cfg(not(target_os = "macos"))]
    let shut = true;
    let file = app.state::<AppState>().app.mockup_file(MOCKUPS, asked.trim_start_matches('/')).filter(|_| shut);
    let Some((rules, bytes)) = file else { return http::Response::builder().status(404).body(vec![]).unwrap_or_default() };
    let response = rules.into_iter().fold(http::Response::builder(), |r, (name, value)| r.header(name, value));
    response.body(bytes).unwrap_or_default()
}

/// Something isn't saved, or is still running.
fn would_be_lost(state: &AppState) -> bool {
    state.unsaved.load(Ordering::Relaxed) || !terminal::busy(&state.terminals, None).is_empty()
}

fn main() {
    let mut context = tauri::generate_context!();
    if !tauri::is_dev() {
        // The window never needs the network: with nobody at the other side, not even a mockup finds a way out.
        for window in &mut context.config_mut().app.windows {
            window.proxy_url = "http://127.0.0.1:9".parse().ok();
        }
    }
    let data = data_folder().expect("no encuentro tu carpeta personal");
    // Until the window exists there is no project open either.
    let window = Arc::new(OnceLock::<AppHandle>::new());
    let there = window.clone();
    let app = App::new(data, true, Arc::new(move |change| drop(there.get().map(|w| w.emit("project-changed", change)))));
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("vitrina", |cx, request, responder| {
            let app = cx.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || responder.respond(mockup(&app, request.uri().path())));
        })
        .manage(AppState {
            app,
            dropped: Mutex::default(),
            unsaved: AtomicBool::new(false),
            terminals: Default::default(),
            agents: Default::default(),
        })
        .setup(move |app| {
            let _ = window.set(app.handle().clone());
            let _ = agents::refresh(app.handle());
            #[cfg(target_os = "macos")]
            quit::ask_first(app.handle());
            // While developing, the UI comes from an address that these rules would stop.
            #[cfg(target_os = "macos")]
            if !tauri::is_dev() {
                for window in app.webview_windows().values() {
                    shut::shut(window)?;
                }
            }
            #[cfg(all(target_os = "macos", feature = "driven"))]
            driven::listen(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(event) = event {
                dragged(window, event);
            }
            if let WindowEvent::CloseRequested { api, .. } = event
                && would_be_lost(&window.state::<AppState>())
                && window.emit("close-asked", ()).is_ok()
            {
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            request,
            take_dropped,
            set_unsaved,
            close_window,
            choose_folder,
            export_text,
            look_for_update,
            install_update,
            reopen,
            agents::let_agents,
            agents::run_asked,
            agents::refuse_asked,
            network::create_network,
            network::permit_machine,
            network::forget_permits,
            network::check_machine,
            network::search_network,
            network::review_remote,
            network::run_remote,
            network::open_machine_terminal,
            network::review_restart,
            network::restart_service,
            network::accept_wanted,
            network::network_for_agent,
            terminal::open_terminal,
            terminal::review_script,
            terminal::run_script,
            terminal::running_terminals,
            terminal::project_shells,
            terminal::close_terminal,
            terminal::script_for_agent,
            terminal::save_written,
            terminal::outside_terminals,
            terminal::choose_outside_terminal,
            terminal::open_outside,
            terminal::stop_terminal,
            terminal::force_terminal,
            terminal::write_terminal,
            terminal::resize_terminal,
            terminal::drawn_terminal
        ])
        .build(context)
        .expect("no se pudo abrir la ventana")
        .run(|app, event| {
            // Nothing that was opened here goes on without the window.
            if let RunEvent::Exit = event {
                agents::close(app);
                app.state::<AppState>().terminals.close_all();
            }
        });
}
