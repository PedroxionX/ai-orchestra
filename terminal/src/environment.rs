//! What a person has set up in their shell, such as where Node is. A window that was opened from the menu doesn't have it,
//! so it is asked once. The scripts don't run inside that shell: one of its aliases could change what was shown.

use super::{Size, session};
use nix::unistd::Pid;
use portable_pty::{CommandBuilder, native_pty_system};
use std::ffi::OsString;
use std::io::Read;
use std::os::unix::ffi::OsStringExt;
use std::sync::mpsc::channel;
use std::thread;
use std::time::Duration;

/// What it may take. Some shells load a lot, and one may be waiting for an answer.
const PATIENCE: Duration = Duration::from_secs(6);
/// They are of that shell, and not of what runs later.
const ITS_OWN: [&str; 7] = ["_", "SHLVL", "PWD", "OLDPWD", "TERM", "COLUMNS", "LINES"];

pub type Environment = Vec<(OsString, OsString)>;

/// `None` if the shell doesn't answer.
pub fn ask(mut shell: CommandBuilder) -> Option<Environment> {
    let mark = format!("ai-orchestra-{}", std::process::id());
    shell.args(["-l", "-i", "-c", &format!("printf '%s' '<{mark}>'; command env -0; printf '%s' '</{mark}>'")]);
    // In a terminal of its own: an interactive shell takes the one it finds, and that would be the one of the window.
    let pair = native_pty_system().openpty(Size { cols: 80, rows: 24 }.into()).ok()?;
    let mut reader = pair.master.try_clone_reader().ok()?;
    let mut child = pair.slave.spawn_command(shell).ok()?;
    drop(pair.slave);
    let leader = Pid::from_raw(i32::try_from(child.process_id()?).ok()?);
    let (tell, said) = channel();
    let (from, to) = (format!("<{mark}>"), format!("</{mark}>"));
    thread::spawn(move || {
        let (mut all, mut buffer) = (vec![], [0; 16 * 1024]);
        while let Ok(n @ 1..) = reader.read(&mut buffer) {
            all.extend_from_slice(&buffer[..n]);
            if let Some(found) = between(&all, from.as_bytes(), to.as_bytes()) {
                let _ = tell.send(found);
                return;
            }
        }
    });
    let found = said.recv_timeout(PATIENCE).ok();
    thread::spawn(move || {
        session::end(&[leader]);
        let _ = child.wait();
    });
    Some(parse(&found?))
}

fn between(all: &[u8], from: &[u8], to: &[u8]) -> Option<Vec<u8>> {
    let find = |what: &[u8], after: usize| all[after..].windows(what.len()).position(|w| w == what).map(|at| after + at);
    let start = find(from, 0)? + from.len();
    Some(all[start..find(to, start)?].to_vec())
}

fn parse(text: &[u8]) -> Environment {
    // The terminal adds a return to each line.
    let mut plain = Vec::with_capacity(text.len());
    for (i, b) in text.iter().enumerate() {
        if !(*b == b'\r' && text.get(i + 1) == Some(&b'\n')) {
            plain.push(*b);
        }
    }
    let one = |line: &[u8]| {
        let at = line.iter().position(|b| *b == b'=').filter(|at| *at > 0)?;
        Some((OsString::from_vec(line[..at].to_vec()), OsString::from_vec(line[at + 1..].to_vec())))
    };
    plain.split(|b| *b == 0).filter_map(one).filter(|(name, _)| !ITS_OWN.iter().any(|o| name == o)).collect()
}
