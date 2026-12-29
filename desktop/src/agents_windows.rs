//! On Windows nothing runs yet, so there is nothing that an agent can ask for.

use super::AppState;
use app_requests::Reply;
use std::path::PathBuf;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, State};

const NOT_YET: &str = "En Windows todavía no se corren.";

#[derive(Default)]
pub struct Agents;

pub struct Caller;

pub fn refresh(_: &AppHandle) -> Reply<()> {
    Ok(())
}

pub fn close(_: &AppHandle) {}

#[tauri::command(async)]
pub fn let_agents(_project: PathBuf, _allowed: bool) -> Reply<()> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn run_asked(_ask: u32, _cols: u16, _rows: u16, _out: Channel<InvokeResponseBody>) -> Reply<(u32, bool)> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn refuse_asked(_ask: u32, _state: State<AppState>) {}
