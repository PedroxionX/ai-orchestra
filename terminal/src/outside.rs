//! Opens the terminal that the person already uses, in a window of its own. From then on it isn't of the application: closing this window
//! doesn't close it.

use std::ffi::OsStr;
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

/// One that can't open says so at once.
const TO_FAIL: Duration = Duration::from_millis(600);

/// The first one that is there.
pub fn find(programs: &[String]) -> Option<PathBuf> {
    find_in(programs, std::env::var_os("PATH").as_deref(), std::env::var_os("HOME").map(PathBuf::from).as_deref())
}

pub(super) fn find_in(programs: &[String], path: Option<&OsStr>, home: Option<&Path>) -> Option<PathBuf> {
    // A window that was opened from the menu may not have the one of the person.
    let own = home.map(|h| h.join(".local/bin"));
    // A folder that isn't written whole would depend on where this was opened: it could be one of a project.
    let folders: Vec<PathBuf> = path.map(|p| std::env::split_paths(p).collect()).unwrap_or_default();
    let folders: Vec<PathBuf> = folders.into_iter().chain(own).filter(|f| f.is_absolute()).collect();
    let places = |program: &String| match program.strip_prefix("~/") {
        Some(rest) => home.map(|h| h.join(rest)).into_iter().collect(),
        None if program.starts_with('/') => vec![PathBuf::from(program)],
        None => folders.iter().map(|f| f.join(program)).collect::<Vec<_>>(),
    };
    programs.iter().flat_map(places).find(|f| f.metadata().is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0))
}

pub fn open(program: &Path, args: &[String], folder: &Path) -> Result<(), String> {
    let mut c = Command::new(program);
    c.args(args).current_dir(folder).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    // What ends this one, such as Control C where it was opened, doesn't reach it.
    c.process_group(0);
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    let step = Duration::from_millis(50);
    for _ in 0..TO_FAIL.as_millis() / step.as_millis() {
        match child.try_wait() {
            Ok(Some(how)) if how.success() => return Ok(()),
            Ok(Some(how)) => return Err(format!("terminó enseguida ({how})")),
            _ => thread::sleep(step),
        }
    }
    // So that it doesn't stay as a dead process when it ends.
    thread::spawn(move || child.wait());
    Ok(())
}
