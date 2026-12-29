//! What the window asks of its terminals. None of this goes in `requests/`, which the browser uses too.

use super::AppState;
use super::agents::Caller;
#[cfg(unix)]
use app_core::outside::{self, Outside};
use app_core::runs::Listening;
#[cfg(unix)]
use app_core::scripts::Told;
use app_core::scripts::{self, AgentText, Order, Outcome, ScriptReview};
use app_requests::Reply;
#[cfg(unix)]
use app_requests::lock;
use serde::Serialize;
#[cfg(unix)]
use serde_json::json;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::sync::Mutex;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(unix)]
pub use ::terminal::Terminals;
#[cfg(unix)]
use ::terminal::outside::find;
#[cfg(unix)]
use ::terminal::{Said, Script, Size, What};

/// Something that closing would stop. `script` is the one it is; the rest is what the person ran in their shell.
#[derive(Serialize)]
pub struct Busy {
    /// Which terminal.
    id: u32,
    project: PathBuf,
    script: Option<String>,
    name: String,
    /// The one of the network where it runs, if it isn't this computer.
    machine: Option<String>,
}

#[cfg(unix)]
pub fn busy(all: &Terminals, project: Option<&Path>) -> Vec<Busy> {
    let one = |r: ::terminal::Running| match r.what {
        What::Script(script) => Busy { id: r.id, project: r.project, script: Some(script), name: String::new(), machine: r.machine },
        What::Order(name) => Busy { id: r.id, project: r.project, script: None, name, machine: r.machine },
        What::Away => Busy { id: r.id, project: r.project, script: None, name: String::new(), machine: r.machine },
    };
    all.running(project).into_iter().map(one).collect()
}

/// What the program writes goes as it is; the rest, as JSON.
#[cfg(unix)]
pub fn tell(out: &Channel<InvokeResponseBody>, said: Said) {
    let _ = out.send(match said {
        Said::Wrote(bytes) => InvokeResponseBody::Raw(bytes),
        Said::Asks(now) => InvokeResponseBody::Json(json!({ "asks": now }).to_string()),
        Said::Ended { code, signal, .. } => InvokeResponseBody::Json(json!({ "ended": { "code": code, "signal": signal } }).to_string()),
    });
}

#[cfg(unix)]
fn outcome(code: u32, signal: Option<&String>, stopped: bool) -> Outcome {
    match (code, signal) {
        // A shell says 130 for what Control C ended.
        _ if stopped || code == 130 => Outcome::Stopped,
        (0, None) => Outcome::Good,
        _ => Outcome::Failed { code, signal: signal.cloned() },
    }
}

/// Besides the screen, what a script writes may matter to Pruebas and to the agent that asked for it.
#[cfg(unix)]
fn telling(
    out: Channel<InvokeResponseBody>,
    app: AppHandle,
    project: PathBuf,
    listening: Option<Listening>,
    caller: Option<Caller>,
) -> impl Fn(Said) + Send + Sync + 'static {
    let listening = Mutex::new(listening);
    move |said| {
        let mut ended = None;
        match &said {
            Said::Wrote(bytes) => {
                if let Some(l) = lock(&listening).as_mut() {
                    l.hear(bytes);
                }
                if let Some(c) = &caller {
                    c.hear(bytes);
                }
            }
            Said::Asks(now) => {
                if let Some(c) = caller.as_ref().filter(|_| *now) {
                    c.told(Told::Waits);
                }
            }
            Said::Ended { code, signal, stopped } => ended = Some((outcome(*code, signal.as_ref(), *stopped), *stopped)),
        }
        tell(&out, said);
        let Some((how, stopped)) = ended else { return };
        let mut kept = 0;
        // One of tests has its run kept when it ends by itself. One that was stopped only ran some of them.
        if let Some(l) = lock(&listening).take().filter(|_| !stopped) {
            let saved = app.state::<AppState>().app.keep_run(&project, l);
            let (runs, error) = saved.map_or_else(|e| (0, Some(e)), |n| (n, None));
            kept = runs;
            let _ = out.send(InvokeResponseBody::Json(json!({ "kept": { "runs": runs, "error": error } }).to_string()));
        }
        if let Some(c) = &caller {
            c.ended(how, kept);
        }
    }
}

#[cfg(unix)]
fn opened(all: &Terminals, project: &Path, cols: u16, rows: u16, out: Channel<InvokeResponseBody>) -> Reply<u32> {
    all.open(project, Size { cols, rows }, move |said| tell(&out, said))
}

/// `caller` is the agent that asked for it, if it wasn't the person.
#[cfg(unix)]
pub fn started(
    app: AppHandle,
    project: PathBuf,
    id: String,
    (order, listening): (Order, Option<Listening>),
    size: Size,
    out: Channel<InvokeResponseBody>,
    caller: Option<Caller>,
) -> Reply<(u32, bool)> {
    let adds = listening.as_ref().map(|l| l.adds().to_vec()).unwrap_or_default();
    let script = Script { id, words: order.words, folder: order.folder, machine: None, input: None, adds };
    let telling = telling(out, app.clone(), project.clone(), listening, caller);
    app.state::<AppState>().terminals.run(&project, script, size, telling)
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
    started(app, project, id, order, sized(cols, rows), out, None)
}

/// Of one project, or of all.
#[tauri::command(async)]
pub fn running_terminals(project: Option<PathBuf>, state: State<AppState>) -> Vec<Busy> {
    busy(&state.terminals, project.as_deref())
}

/// Where one of the person is and what they have in front, to tell it from the others.
#[derive(Serialize)]
pub struct ShellNow {
    id: u32,
    /// Only the name of the folder. `None` in the one of the project.
    folder: Option<String>,
    order: Option<String>,
}

#[cfg(unix)]
#[tauri::command(async)]
pub fn project_shells(project: PathBuf, state: State<AppState>) -> Vec<ShellNow> {
    let name = |f: PathBuf| (f != project).then(|| f.file_name().map_or("/".into(), |n| n.to_string_lossy().into_owned()));
    let one = |s: ::terminal::Shell| ShellNow { id: s.id, folder: s.folder.and_then(name), order: s.order.filter(|o| !o.is_empty()) };
    state.terminals.shells(&project).into_iter().map(one).collect()
}

/// Ends one and all that it has running.
#[tauri::command(async)]
pub fn close_terminal(id: u32, state: State<AppState>) {
    state.terminals.close_one(id);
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

/// The ones of the person that are in this computer, and the one that opens.
#[derive(Default, Serialize)]
pub struct OutsideTerminals {
    names: Vec<String>,
    chosen: Option<String>,
}

#[cfg(unix)]
fn outside_ones() -> Vec<(Outside, PathBuf)> {
    outside::known().into_iter().filter_map(|o| find(&o.programs).map(|p| (o, p))).collect()
}

/// The one that they chose, if it is still there. Otherwise, the first one.
#[cfg(unix)]
fn chosen_outside(state: &AppState, mut all: Vec<(Outside, PathBuf)>) -> Option<(Outside, PathBuf)> {
    let wanted = state.app.outside_terminal();
    let at = all.iter().position(|(o, _)| Some(&o.name) == wanted.as_ref()).unwrap_or_default();
    (at < all.len()).then(|| all.swap_remove(at))
}

#[cfg(unix)]
#[tauri::command(async)]
pub fn outside_terminals(state: State<AppState>) -> OutsideTerminals {
    let all = outside_ones();
    let names = all.iter().map(|(o, _)| o.name.clone()).collect();
    OutsideTerminals { names, chosen: chosen_outside(&state, all).map(|(o, _)| o.name) }
}

#[tauri::command(async)]
pub fn choose_outside_terminal(name: String, state: State<AppState>) -> Reply<()> {
    state.app.save_outside_terminal(name)
}

/// In the folder of a tab: the one of its script or, in the shell, where the person is. The screen never says which folder.
#[cfg(unix)]
#[tauri::command(async)]
pub fn open_outside(project: PathBuf, id: Option<u32>, script: Option<String>, state: State<AppState>) -> Reply<()> {
    let folder = match script {
        Some(script) => state.app.script_folder(&project, &script)?,
        None => id.and_then(|id| state.terminals.folder(id)).unwrap_or(project),
    };
    if !folder.is_dir() {
        return Err("Esa carpeta ya no está.".into());
    }
    let (one, program) = chosen_outside(&state, outside_ones()).ok_or("Ya no encontré ninguna terminal que sepa abrir.")?;
    ::terminal::outside::open(&program, &one.args(&folder), &folder).map_err(|e| format!("No pude abrir {}: {e}", one.name))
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
pub fn sized(cols: u16, rows: u16) -> Size {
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
#[tauri::command(async)]
pub fn project_shells(_project: PathBuf) -> Vec<ShellNow> {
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
    _: Option<Caller>,
) -> Reply<(u32, bool)> {
    Err("En Windows todavía no se corren.".into())
}

#[cfg(windows)]
#[tauri::command(async)]
pub fn outside_terminals() -> OutsideTerminals {
    OutsideTerminals::default()
}

#[cfg(windows)]
#[tauri::command(async)]
pub fn open_outside(_project: PathBuf, _id: Option<u32>, _script: Option<String>) -> Reply<()> {
    Err("En Windows todavía no se abre otra terminal.".into())
}

#[cfg(windows)]
impl Terminals {
    pub fn stop(&self, _: u32) {}
    pub fn force(&self, _: u32) {}
    pub fn write(&self, _: u32, _: &str) {}
    pub fn resize(&self, _: u32, _: ()) {}
    pub fn drawn(&self, _: u32, _: usize) {}
    pub fn close_one(&self, _: u32) {}
    pub fn close_project(&self, _: &Path) {}
    pub fn close_all(&self) {}
}
