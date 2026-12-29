//! On Windows the window reaches no machine yet: the network is only seen and written down.

use super::AppState;
use app_core::network::{RemoteReview, RemoteScript, RemoteWrote, RestartReview};
use app_core::scripts::AgentText;
use app_requests::Reply;
use std::path::PathBuf;
use tauri::State;
use tauri::ipc::{Channel, InvokeResponseBody};

const NOT_YET: &str = "En Windows todavía no se conecta a los equipos.";

#[tauri::command(async)]
pub fn create_network(name: String, state: State<AppState>) -> Reply<String> {
    state.app.create_network(&name)
}

#[tauri::command(async)]
pub fn permit_machine(_project: PathBuf, _id: String, _level: u8, _allows: Vec<String>) -> Reply<()> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn forget_permits(_project: PathBuf) -> Reply<()> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn check_machine(_project: PathBuf, _id: String) -> Reply<()> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn search_network(_project: PathBuf) -> Reply<usize> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn review_remote(_project: PathBuf, _asked: RemoteScript) -> Reply<RemoteReview> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn run_remote(_project: PathBuf, _asked: RemoteScript, _out: Channel<InvokeResponseBody>) -> Reply<u32> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn open_machine_terminal(_project: PathBuf, _id: String, _out: Channel<InvokeResponseBody>) -> Reply<u32> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn review_restart(_project: PathBuf, _id: String, _service: String) -> Reply<RestartReview> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn restart_service(_project: PathBuf, _id: String, _service: String) -> Reply<()> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn accept_wanted(_project: PathBuf, _id: String) -> Reply<Option<String>> {
    Err(NOT_YET.into())
}

#[tauri::command(async)]
pub fn network_for_agent(_project: PathBuf, _about: RemoteWrote) -> Reply<AgentText> {
    Err(NOT_YET.into())
}
