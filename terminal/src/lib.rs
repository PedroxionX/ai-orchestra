//! The terminals of the window: one shell for each project. This is the only part that runs something of a project,
//! and only the window has it inside: the browser and the command can't run anything, not even by mistake.
//! What is written here stays in memory.
#![cfg(unix)]

mod session;

use nix::unistd::Pid;
use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Write};
use std::os::fd::BorrowedFd;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, Sender, SyncSender, channel, sync_channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

/// What the screen may have pending to draw. With more, the program waits, so a fast one doesn't fill the memory.
const AHEAD: usize = 256 * 1024;
const PACKET: usize = 64 * 1024;
/// A frame of the screen has 16 ms: what arrives in half of it goes together.
const GATHER: Duration = Duration::from_millis(8);

pub enum Said {
    Wrote(Vec<u8>),
    /// The shell ended, and nothing that it opened is left.
    Ended,
}

#[derive(Clone, Copy)]
pub struct Size {
    pub cols: u16,
    pub rows: u16,
}

impl From<Size> for PtySize {
    fn from(s: Size) -> Self {
        // A hidden panel measures nothing, and with zero some programs divide by it.
        Self { rows: s.rows.max(1), cols: s.cols.max(2), pixel_width: 0, pixel_height: 0 }
    }
}

/// How much was sent to the screen and it hasn't drawn yet.
#[derive(Default)]
struct Pace {
    ahead: Mutex<usize>,
    moved: Condvar,
}

struct Terminal {
    project: PathBuf,
    /// The shell. What it opens belongs to its session.
    leader: Pid,
    master: Box<dyn MasterPty + Send>,
    keys: Sender<Vec<u8>>,
    pace: Arc<Pace>,
}

#[derive(Default)]
struct Open {
    last: u32,
    all: HashMap<u32, Terminal>,
}

#[derive(Default)]
pub struct Terminals(Arc<Mutex<Open>>);

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// The one of the person. On a Mac each terminal starts its session again; on Linux the desktop already did.
fn shell(folder: &Path) -> CommandBuilder {
    let program = CommandBuilder::new_default_prog().get_shell();
    let mut c = CommandBuilder::new(program);
    if cfg!(target_os = "macos") {
        c.arg("-l");
    }
    c.cwd(folder);
    c.env("TERM", "xterm-256color");
    c.env("COLORTERM", "truecolor");
    c
}

impl Terminals {
    /// Opens the shell of a project in its folder. There is one for each: if it had another, that one ends.
    pub fn open(&self, project: &Path, size: Size, tell: impl Fn(Said) + Send + 'static) -> Result<u32, String> {
        self.start(project, shell(project), size, tell)
    }

    fn start(&self, project: &Path, command: CommandBuilder, size: Size, tell: impl Fn(Said) + Send + 'static) -> Result<u32, String> {
        self.close_project(project);
        let failed = |e: &dyn std::fmt::Display| format!("No pude abrir la terminal: {e:#}");
        if !project.is_dir() {
            return Err(failed(&"la carpeta del proyecto ya no está"));
        }
        let pair = native_pty_system().openpty(size.into()).map_err(|e| failed(&e))?;
        let reader = pair.master.try_clone_reader().map_err(|e| failed(&e))?;
        let writer = writer_of(&*pair.master).map_err(|e| failed(&e))?;
        let mut child = pair.slave.spawn_command(command).map_err(|e| failed(&e))?;
        // Only the shell keeps it: when it is gone, reading ends.
        drop(pair.slave);
        let leader = child
            .process_id()
            .and_then(|id| i32::try_from(id).ok())
            .map(Pid::from_raw)
            .ok_or_else(|| failed(&"no se sabe cuál es su proceso"))?;

        let (keys, typed) = channel();
        let (chunks, read) = sync_channel(16);
        let pace = Arc::new(Pace::default());
        let id = {
            let mut open = lock(&self.0);
            open.last += 1;
            let id = open.last;
            open.all.insert(id, Terminal { project: project.to_path_buf(), leader, master: pair.master, keys, pace: pace.clone() });
            id
        };
        thread::spawn(move || write_keys(writer, &typed));
        thread::spawn(move || read_chunks(reader, &chunks));
        let open = self.0.clone();
        thread::spawn(move || {
            send_packets(&read, &pace, &tell);
            lock(&open).all.remove(&id);
            tell(Said::Ended);
        });
        thread::spawn(move || {
            let _ = child.wait();
            // What the shell left behind would keep the terminal open, with nobody in front of it.
            session::end(&[leader]);
        });
        Ok(id)
    }

    /// One that ended has nobody to hear it.
    pub fn write(&self, id: u32, text: &str) {
        if let Some(t) = lock(&self.0).all.get(&id) {
            let _ = t.keys.send(text.as_bytes().to_vec());
        }
    }

    pub fn resize(&self, id: u32, size: Size) {
        if let Some(t) = lock(&self.0).all.get(&id) {
            let _ = t.master.resize(size.into());
        }
    }

    /// The screen drew that much, so more can go.
    pub fn drawn(&self, id: u32, bytes: usize) {
        if let Some(t) = lock(&self.0).all.get(&id) {
            t.pace.moved_on(bytes);
        }
    }

    /// Ends all that it has running. Returns when nothing is left.
    pub fn close_project(&self, project: &Path) {
        self.close(|t| t.project == project);
    }

    pub fn close_all(&self) {
        self.close(|_| true);
    }

    fn close(&self, which: impl Fn(&Terminal) -> bool) {
        let closed: Vec<Terminal> = {
            let mut open = lock(&self.0);
            let ids: Vec<u32> = open.all.iter().filter(|(_, t)| which(t)).map(|(id, _)| *id).collect();
            ids.iter().filter_map(|id| open.all.remove(id)).collect()
        };
        for t in &closed {
            // Nobody draws it anymore: what was waiting for the screen goes on, and ends.
            t.pace.moved_on(usize::MAX);
        }
        session::end(&closed.iter().map(|t| t.leader).collect::<Vec<_>>());
    }
}

/// Not the one of `portable-pty`: when that one is let go it presses Enter. A shell opened with `sudo` can't be ended
/// from here, so an order half written in it would run.
fn writer_of(master: &dyn MasterPty) -> Result<File, String> {
    let fd = master.as_raw_fd().ok_or("no se puede escribir en ella")?;
    // SAFETY: `master` is alive during the whole call, and what is kept is a copy.
    unsafe { BorrowedFd::borrow_raw(fd) }.try_clone_to_owned().map(File::from).map_err(|e| e.to_string())
}

/// Apart from who asks: a program that doesn't read what is pasted must not stop the rest.
fn write_keys(mut to: File, typed: &Receiver<Vec<u8>>) {
    while let Ok(keys) = typed.recv() {
        if to.write_all(&keys).is_err() {
            return;
        }
    }
}

fn read_chunks(mut from: Box<dyn Read + Send>, chunks: &SyncSender<Vec<u8>>) {
    let mut buffer = vec![0; PACKET];
    // On Linux the end arrives as an error.
    while let Ok(n @ 1..) = from.read(&mut buffer) {
        if chunks.send(buffer[..n].to_vec()).is_err() {
            return;
        }
    }
}

/// A letter goes at once; what comes in a stream goes together.
fn send_packets(read: &Receiver<Vec<u8>>, pace: &Pace, tell: &impl Fn(Said)) {
    while let Ok(mut packet) = read.recv() {
        if packet.len() > 1024 {
            thread::sleep(GATHER);
        }
        while packet.len() < PACKET {
            let Ok(more) = read.try_recv() else { break };
            packet.extend(more);
        }
        if pace.wait_for_room(packet.len()) {
            tell(Said::Wrote(packet));
        }
    }
}

impl Pace {
    /// `false` when nobody draws it anymore.
    fn wait_for_room(&self, bytes: usize) -> bool {
        let mut ahead = self.moved.wait_while(lock(&self.ahead), |a| *a > AHEAD && *a != usize::MAX).unwrap_or_else(|e| e.into_inner());
        if *ahead == usize::MAX {
            return false;
        }
        *ahead += bytes;
        true
    }

    /// With `usize::MAX` it stays free for ever.
    fn moved_on(&self, bytes: usize) {
        let mut ahead = lock(&self.ahead);
        *ahead = match (*ahead, bytes) {
            (usize::MAX, _) | (_, usize::MAX) => usize::MAX,
            (a, b) => a.saturating_sub(b),
        };
        self.moved.notify_all();
    }
}

#[cfg(test)]
mod tests;
