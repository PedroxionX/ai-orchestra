//! What the window asks of its terminals. None of this goes in `requests/`, which the browser uses too.

use super::AppState;
use app_core::runs::Listening;
use app_core::scripts::{self, AgentText, Order, Outcome, ScriptReview};
use app_requests::Reply;
use serde::Serialize;
#[cfg(unix)]
use serde_json::json;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::sync::{Mutex, MutexGuard};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(unix)]
pub use ::terminal::Terminals;
#[cfg(unix)]
use ::terminal::{Said, Script, Size, What};

/// Something that closing would stop. `script` is the one it is; the rest is what the person ran in their shell.
#[derive(Serialize)]
pub struct Busy {
    project: PathBuf,
    script: Option<String>,
    name: String,
}

#[cfg(unix)]
pub fn busy(all: &Terminals, project: Option<&Path>) -> Vec<Busy> {
    let one = |r: ::terminal::Running| match r.what {
        What::Script(id) => Busy { project: r.project, script: Some(id), name: String::new() },
        What::Order(name) => Busy { project: r.project, script: None, name },
    };
    all.running(project).into_iter().map(one).collect()
}

/// What the program writes goes as it is; the rest, as JSON.
#[cfg(unix)]
fn telling(out: Channel<InvokeResponseBody>) -> impl Fn(Said) + Send + Sync + 'static {
    move |said| tell(&out, said)
}

#[cfg(unix)]
fn tell(out: &Channel<InvokeResponseBody>, said: Said) {
    let _ = out.send(match said {
        Said::Wrote(bytes) => InvokeResponseBody::Raw(bytes),
        Said::Asks(now) => InvokeResponseBody::Json(json!({ "asks": now }).to_string()),
        Said::Ended { code, signal, .. } => InvokeResponseBody::Json(json!({ "ended": { "code": code, "signal": signal } }).to_string()),
    });
}

#[cfg(unix)]
fn listener(l: &Mutex<Option<Listening>>) -> MutexGuard<'_, Option<Listening>> {
    l.lock().unwrap_or_else(|e| e.into_inner())
}

/// One of tests also has its run kept when it ends by itself. One that was stopped only ran some of them.
#[cfg(unix)]
fn telling_tests(
    out: Channel<InvokeResponseBody>,
    app: AppHandle,
    project: PathBuf,
    listening: Listening,
) -> impl Fn(Said) + Send + Sync + 'static {
    let listening = Mutex::new(Some(listening));
    move |said| {
        if let (Said::Wrote(bytes), Some(l)) = (&said, listener(&listening).as_mut()) {
            l.hear(bytes);
        }
        let whole = match &said {
            Said::Ended { stopped, .. } => Some(!stopped),
            _ => None,
        };
        tell(&out, said);
        let Some(whole) = whole else { return };
        let Some(l) = listener(&listening).take().filter(|_| whole) else { return };
        let kept = app.state::<AppState>().app.keep_run(&project, l);
        let (runs, error) = kept.map_or_else(|e| (0, Some(e)), |n| (n, None));
        let _ = out.send(InvokeResponseBody::Json(json!({ "kept": { "runs": runs, "error": error } }).to_string()));
    }
}

#[cfg(unix)]
fn opened(all: &Terminals, project: &Path, cols: u16, rows: u16, out: Channel<InvokeResponseBody>) -> Reply<u32> {
    all.open(project, Size { cols, rows }, telling(out))
}

#[cfg(unix)]
fn started(
    app: AppHandle,
    project: PathBuf,
    id: String,
    (order, listening): (Order, Option<Listening>),
    size: Size,
    out: Channel<InvokeResponseBody>,
) -> Reply<(u32, bool)> {
    let state = app.state::<AppState>();
    let adds = listening.as_ref().map(|l| l.adds().to_vec()).unwrap_or_default();
    let script = Script { id, words: order.words, folder: order.folder, adds };
    match listening {
        None => state.terminals.run(&project, script, size, telling(out)),
        Some(l) => state.terminals.run(&project, script, size, telling_tests(out, app.clone(), project.clone(), l)),
    }
}

#[tauri::command(async)]
pub fn open_terminal(project: PathBuf, cols: u16, rows: u16, out: Channel<InvokeResponseBody>, state: State<AppState>) -> Reply<u32> {
    opened(&state.terminals, &project, cols, rows, out)
}

/// All that a person has to see before it runs.
#[tauri::command(async)]
pub fn review_script(project: PathBuf, id: String, state: State<AppState>) -> Reply<ScriptReview> {
    state.app.review_script(&project, &id)
}

/// The screen never says what to run: only which script, and what the person saw of it. If it isn't that anymore, it doesn't run.
#[expect(clippy::too_many_arguments, reason = "they are the ones of the request")]
#[tauri::command(async)]
pub fn run_script(
    project: PathBuf,
    id: String,
    seal: String,
    read: bool,
    cols: u16,
    rows: u16,
    out: Channel<InvokeResponseBody>,
    app: AppHandle,
) -> Reply<(u32, bool)> {
    let order = app.state::<AppState>().app.script_to_run(&project, &id, &seal, read)?;
    started(app, project, id, order, sized(cols, rows), out)
}

/// Of one project, or of all.
#[tauri::command(async)]
pub fn running_terminals(project: Option<PathBuf>, state: State<AppState>) -> Vec<Busy> {
    busy(&state.terminals, project.as_deref())
}

/// What it wrote, for an agent. It isn't kept anywhere.
#[tauri::command(async)]
pub fn script_for_agent(project: PathBuf, id: String, how: Outcome, written: String, state: State<AppState>) -> Reply<AgentText> {
    state.app.script_for_agent(&project, &id, &how, &written)
}

/// What it wrote, wherever the person chooses in the dialog of the system. `false` if they cancel.
#[tauri::command(async)]
pub fn save_written(name: String, written: String, app: AppHandle) -> Reply<bool> {
    let dialog =
        app.dialog().file().set_title("Guardar lo que escribió").set_file_name(format!("{name}.txt")).add_filter("Texto", &["txt"]);
    let Some(file) = dialog.blocking_save_file() else { return Ok(false) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, scripts::to_save(&written)).map(|()| true).map_err(|e| format!("No pude guardar «{}»: {e}", path.display()))
}

#[tauri::command(async)]
pub fn stop_terminal(id: u32, state: State<AppState>) {
    state.terminals.stop(id);
}

#[tauri::command(async)]
pub fn force_terminal(id: u32, state: State<AppState>) {
    state.terminals.force(id);
}

#[tauri::command(async)]
pub fn write_terminal(id: u32, text: String, state: State<AppState>) {
    state.terminals.write(id, &text);
}

#[tauri::command(async)]
pub fn resize_terminal(id: u32, cols: u16, rows: u16, state: State<AppState>) {
    state.terminals.resize(id, sized(cols, rows));
}

/// The screen drew that much, so more can go.
#[tauri::command(async)]
pub fn drawn_terminal(id: u32, bytes: usize, state: State<AppState>) {
    state.terminals.drawn(id, bytes);
}

#[cfg(unix)]
fn sized(cols: u16, rows: u16) -> Size {
    Size { cols, rows }
}

/// There nothing runs yet, and the screen doesn't offer it.
#[cfg(windows)]
#[derive(Default)]
pub struct Terminals;

#[cfg(windows)]
pub fn busy(_: &Terminals, _: Option<&Path>) -> Vec<Busy> {
    vec![]
}

#[cfg(windows)]
fn sized(_: u16, _: u16) {}

#[cfg(windows)]
fn opened(_: &Terminals, _: &Path, _: u16, _: u16, _: Channel<InvokeResponseBody>) -> Reply<u32> {
    Err("En Windows todavía no hay terminal.".into())
}

#[cfg(windows)]
fn started(
    _: AppHandle,
    _: PathBuf,
    _: String,
    _: (Order, Option<Listening>),
    _: (),
    _: Channel<InvokeResponseBody>,
) -> Reply<(u32, bool)> {
    Err("En Windows todavía no se corren.".into())
}

#[cfg(windows)]
impl Terminals {
    pub fn stop(&self, _: u32) {}
    pub fn force(&self, _: u32) {}
    pub fn write(&self, _: u32, _: &str) {}
    pub fn resize(&self, _: u32, _: ()) {}
    pub fn drawn(&self, _: u32, _: usize) {}
    pub fn close_project(&self, _: &Path) {}
    pub fn close_all(&self) {}
}
