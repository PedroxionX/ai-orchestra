//! What the window asks of its terminals. None of this goes in `requests/`, which the browser uses too.

use super::AppState;
use app_requests::Reply;
use std::path::{Path, PathBuf};
use tauri::State;
use tauri::ipc::{Channel, InvokeResponseBody};

#[cfg(unix)]
pub use ::terminal::Terminals;
#[cfg(unix)]
use ::terminal::{Said, Size};

/// What the program writes goes as it is; an empty answer says that it ended.
#[cfg(unix)]
fn opened(all: &Terminals, project: &Path, cols: u16, rows: u16, out: Channel<InvokeResponseBody>) -> Reply<u32> {
    all.open(project, Size { cols, rows }, move |said| {
        let _ = out.send(match said {
            Said::Wrote(bytes) => InvokeResponseBody::Raw(bytes),
            Said::Ended => InvokeResponseBody::Json("null".into()),
        });
    })
}

#[tauri::command(async)]
pub fn open_terminal(project: PathBuf, cols: u16, rows: u16, out: Channel<InvokeResponseBody>, state: State<AppState>) -> Reply<u32> {
    opened(&state.terminals, &project, cols, rows, out)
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
fn sized(_: u16, _: u16) {}

#[cfg(windows)]
fn opened(_: &Terminals, _: &Path, _: u16, _: u16, _: Channel<InvokeResponseBody>) -> Reply<u32> {
    Err("En Windows todavía no hay terminal.".into())
}

#[cfg(windows)]
impl Terminals {
    pub fn write(&self, _: u32, _: &str) {}
    pub fn resize(&self, _: u32, _: ()) {}
    pub fn drawn(&self, _: u32, _: usize) {}
    pub fn close_project(&self, _: &Path) {}
    pub fn close_all(&self) {}
}
