//! The terminals of the window: as many shells for each project as the person opens, and one more for each script that runs. This is
//! the only part that runs something of a project or reaches another machine, and only the window has it inside: the browser and the command can't run anything, not even by mistake.
//! What is written here stays in memory.
#![cfg(unix)]

mod environment;
pub mod outside;
pub mod remote;
mod session;

use nix::sys::termios::LocalFlags;
use nix::unistd::Pid;
use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};
use std::collections::HashMap;
use std::ffi::OsString;
use std::fs::File;
use std::io::{Read, Write};
use std::os::fd::BorrowedFd;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, Sender, SyncSender, channel, sync_channel};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, OnceLock};
use std::thread;
use std::time::Duration;

/// What the screen may have pending to draw. With more, the program waits, so a fast one doesn't fill the memory.
const AHEAD: usize = 256 * 1024;
const PACKET: usize = 64 * 1024;
/// A frame of the screen has 16 ms: what arrives in half of it goes together.
const GATHER: Duration = Duration::from_millis(8);

/// How often it is seen whether a script asks for a password.
const LOOK: Duration = Duration::from_millis(200);

#[derive(Debug, PartialEq)]
pub enum Said {
    Wrote(Vec<u8>),
    /// A script asks for something that must not be seen, or not anymore.
    Asks(bool),
    /// It ended, and nothing that it opened is left. If something ended it, `signal` says what. `stopped`: the person asked for it.
    Ended {
        code: u32,
        signal: Option<String>,
        stopped: bool,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct Running {
    /// Which terminal.
    pub id: u32,
    pub project: PathBuf,
    /// The one of the network where it runs. `None` is this computer.
    pub machine: Option<String>,
    pub what: What,
}

#[derive(Debug, Clone, PartialEq)]
pub enum What {
    Script(String),
    /// What the person ran in their shell, by its name. Nothing if it just ended.
    Order(String),
    /// A shell in another machine: from here nobody knows what runs in it.
    Away,
}

/// Where a shell of the person is and what they have in front. Neither is known if the system doesn't say it.
#[derive(Debug, Clone, PartialEq)]
pub struct Shell {
    pub id: u32,
    pub folder: Option<PathBuf>,
    pub order: Option<String>,
}

/// What a script needs to run.
pub struct Script {
    pub id: String,
    /// The order, word by word.
    pub words: Vec<String>,
    pub folder: PathBuf,
    /// The machine of the network where it runs, if it isn't this computer.
    pub machine: Option<String>,
    /// A file that is given to it, instead of what is written.
    pub input: Option<PathBuf>,
    /// What goes at the end of a variable, after what the person has there.
    pub adds: Vec<(String, String)>,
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
    /// `None` is the shell of the person.
    script: Option<String>,
    machine: Option<String>,
    /// The shell. What it opens belongs to its session.
    leader: Pid,
    master: Box<dyn MasterPty + Send>,
    keys: Sender<Vec<u8>>,
    pace: Arc<Pace>,
    /// Somebody pressed Control C.
    stopped: bool,
}

impl Terminal {
    /// What the person has running in their shell, if it isn't waiting for an order.
    fn in_front(&self) -> Option<Pid> {
        self.master.process_group_leader().map(Pid::from_raw).filter(|front| *front != self.leader)
    }
}

fn folder_of(leader: Pid) -> Option<PathBuf> {
    std::fs::read_link(format!("/proc/{leader}/cwd")).ok().filter(|f| f.is_dir())
}

#[derive(Default)]
struct Open {
    last: u32,
    all: HashMap<u32, Terminal>,
}

#[derive(Default)]
pub struct Terminals {
    open: Arc<Mutex<Open>>,
    /// What the person has in their shell, since the first script that ran.
    environment: OnceLock<Option<environment::Environment>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// The one of the person.
fn shell() -> CommandBuilder {
    CommandBuilder::new(CommandBuilder::new_default_prog().get_shell())
}

fn placed(mut c: CommandBuilder, folder: &Path) -> CommandBuilder {
    c.cwd(folder);
    c.env("TERM", "xterm-256color");
    c.env("COLORTERM", "truecolor");
    c
}

fn failed(e: &dyn std::fmt::Display) -> String {
    format!("No pude abrir la terminal: {e:#}")
}

impl Terminals {
    /// Opens another shell of a project, in its folder.
    pub fn open(&self, project: &Path, size: Size, tell: impl Fn(Said) + Send + Sync + 'static) -> Result<u32, String> {
        let mut c = shell();
        // On a Mac each terminal starts its session again; on Linux the desktop already did.
        if cfg!(target_os = "macos") {
            c.arg("-l");
        }
        self.open_with(project, placed(c, project), size, tell)
    }

    fn open_with(&self, project: &Path, c: CommandBuilder, size: Size, tell: impl Fn(Said) + Send + Sync + 'static) -> Result<u32, String> {
        self.start(project, None, None, c, size, tell)
    }

    /// A shell in another machine, through SSH. What SSH asks, like a password, is only between it and the person.
    pub fn open_away(
        &self,
        project: &Path,
        machine: &str,
        words: Vec<String>,
        size: Size,
        tell: impl Fn(Said) + Send + Sync + 'static,
    ) -> Result<u32, String> {
        let c = CommandBuilder::from_argv(words.into_iter().map(Into::into).collect());
        self.start(project, None, Some(machine.into()), placed(c, project), size, tell)
    }

    /// Runs what a person asked for, exactly as they saw it. Also says whether it goes with what they have in their shell.
    pub fn run(
        &self,
        project: &Path,
        script: Script,
        size: Size,
        tell: impl Fn(Said) + Send + Sync + 'static,
    ) -> Result<(u32, bool), String> {
        let environment = self.environment.get_or_init(|| environment::ask(shell()));
        self.run_with(project, script, environment.as_ref(), size, tell).map(|id| (id, environment.is_some()))
    }

    fn run_with(
        &self,
        project: &Path,
        script: Script,
        environment: Option<&environment::Environment>,
        size: Size,
        tell: impl Fn(Said) + Send + Sync + 'static,
    ) -> Result<u32, String> {
        if lock(&self.open).all.values().any(|t| t.project == project && t.script.as_ref() == Some(&script.id)) {
            return Err("Ese script ya está corriendo.".into());
        }
        let mut words: Vec<OsString> = script.words.into_iter().map(Into::into).collect();
        if let Some(file) = script.input {
            // The file goes as one more word: nothing in its name can be taken as an order.
            let give = ["sh".into(), "-c".into(), r#"exec "$@" < "$0""#.into(), file.into_os_string()];
            words = give.into_iter().chain(words).collect();
        }
        let mut c = CommandBuilder::from_argv(words);
        if let Some(all) = environment {
            c.env_clear();
            for (name, value) in all {
                c.env(name, value);
            }
        }
        for (name, value) in script.adds {
            let mut all = c.get_env(&name).filter(|v| !v.is_empty()).map(|v| v.to_os_string()).unwrap_or_default();
            if !all.is_empty() {
                all.push(" ");
            }
            all.push(value);
            c.env(name, all);
        }
        self.start(project, Some(script.id), script.machine, placed(c, &script.folder), size, tell)
    }

    fn start(
        &self,
        project: &Path,
        script: Option<String>,
        machine: Option<String>,
        command: CommandBuilder,
        size: Size,
        tell: impl Fn(Said) + Send + Sync + 'static,
    ) -> Result<u32, String> {
        if !command.get_cwd().is_some_and(|f| Path::new(f).is_dir()) {
            return Err(failed(&"la carpeta ya no está"));
        }
        let pair = native_pty_system().openpty(size.into()).map_err(|e| failed(&e))?;
        let reader = pair.master.try_clone_reader().map_err(|e| failed(&e))?;
        let writer = writer_of(&*pair.master).map_err(|e| failed(&e))?;
        let program = command.get_argv().first().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(|_| format!("No pude correr «{program}»: no lo encontré, o no se puede ejecutar."))?;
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
        let asks = script.is_some();
        let id = {
            let mut open = lock(&self.open);
            open.last += 1;
            let id = open.last;
            open.all.insert(
                id,
                Terminal {
                    project: project.to_path_buf(),
                    script,
                    machine,
                    leader,
                    master: pair.master,
                    keys,
                    pace: pace.clone(),
                    stopped: false,
                },
            );
            id
        };
        thread::spawn(move || write_keys(writer, &typed));
        thread::spawn(move || read_chunks(reader, &chunks));
        let tell = Arc::new(tell);
        let (finished, how) = channel();
        let (open, told) = (self.open.clone(), tell.clone());
        thread::spawn(move || {
            send_packets(&read, &pace, &*told);
            let (code, signal) = how.recv().unwrap_or((1, None));
            // One that isn't there was closed.
            let stopped = lock(&open).all.remove(&id).is_none_or(|t| t.stopped);
            told(Said::Ended { code, signal, stopped });
        });
        thread::spawn(move || {
            let how = child.wait().map_or((1, None), |s| (s.exit_code(), s.signal().map(String::from)));
            // What it left behind would keep the terminal open, with nobody in front of it.
            session::end(&[leader]);
            let _ = finished.send(how);
        });
        if asks {
            let open = self.open.clone();
            thread::spawn(move || watch(&open, id, &*tell));
        }
        Ok(id)
    }

    /// One that ended has nobody to hear it.
    pub fn write(&self, id: u32, text: &str) {
        if let Some(t) = lock(&self.open).all.get_mut(&id) {
            t.stopped |= text == "\x03";
            let _ = t.keys.send(text.as_bytes().to_vec());
        }
    }

    pub fn resize(&self, id: u32, size: Size) {
        if let Some(t) = lock(&self.open).all.get(&id) {
            let _ = t.master.resize(size.into());
        }
    }

    /// The screen drew that much, so more can go.
    pub fn drawn(&self, id: u32, bytes: usize) {
        if let Some(t) = lock(&self.open).all.get(&id) {
            t.pace.moved_on(bytes);
        }
    }

    /// As the person would do it. What doesn't listen can be forced.
    pub fn stop(&self, id: u32) {
        self.write(id, "\x03");
    }

    pub fn force(&self, id: u32) {
        let leader = lock(&self.open).all.get(&id).map(|t| t.leader);
        session::force(leader.as_slice());
    }

    /// Where the one of the person is now, if the system says it.
    pub fn folder(&self, id: u32) -> Option<PathBuf> {
        let leader = lock(&self.open).all.get(&id)?.leader;
        folder_of(leader)
    }

    /// The ones of the person in a project, in the order they opened.
    pub fn shells(&self, project: &Path) -> Vec<Shell> {
        let open = lock(&self.open);
        let own = open.all.iter().filter(|(_, t)| t.project == project && t.script.is_none());
        let mut all: Vec<Shell> = own
            .filter(|(_, t)| t.machine.is_none())
            .map(|(id, t)| Shell { id: *id, folder: folder_of(t.leader), order: t.in_front().map(session::name) })
            .collect();
        all.sort_by_key(|s| s.id);
        all
    }

    /// What closing would stop: the scripts, and what the person has in front in their shell. A shell that waits for an
    /// order isn't doing anything, and what it left behind goes with it, as in any other terminal.
    pub fn running(&self, project: Option<&Path>) -> Vec<Running> {
        let open = lock(&self.open);
        let mut found: Vec<Running> = vec![];
        for (id, t) in open.all.iter().filter(|(_, t)| project.is_none_or(|p| p == t.project)) {
            let what = match &t.script {
                Some(script) => What::Script(script.clone()),
                None if t.machine.is_some() => What::Away,
                None => match t.in_front() {
                    Some(front) => What::Order(session::name(front)),
                    None => continue,
                },
            };
            found.push(Running { id: *id, project: t.project.clone(), machine: t.machine.clone(), what });
        }
        found.sort_by_key(|r| r.id);
        found
    }

    /// Ends all that it has running. Returns when nothing is left.
    pub fn close_project(&self, project: &Path) {
        self.close(|_, t| t.project == project);
    }

    /// Ends what is in a machine of the network, because the person doesn't allow it anymore. `None` is all of them.
    pub fn close_machine(&self, project: &Path, machine: Option<&str>, shells: bool, scripts: bool) {
        self.close(|_, t| {
            let there = t.machine.is_some() && (machine.is_none() || t.machine.as_deref() == machine);
            t.project == project && there && if t.script.is_some() { scripts } else { shells }
        });
    }

    /// Ends one, with all that it has running.
    pub fn close_one(&self, id: u32) {
        self.close(|one, _| one == id);
    }

    pub fn close_all(&self) {
        self.close(|_, _| true);
    }

    fn close(&self, which: impl Fn(u32, &Terminal) -> bool) {
        let closed: Vec<Terminal> = {
            let mut open = lock(&self.open);
            let ids: Vec<u32> = open.all.iter().filter(|(id, t)| which(**id, t)).map(|(id, _)| *id).collect();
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

/// Whoever asks for a password turns off that it is seen, and waits for a whole line. An editor turns off both things.
fn watch(open: &Mutex<Open>, id: u32, tell: &impl Fn(Said)) {
    let mut before = false;
    loop {
        thread::sleep(LOOK);
        let Some(t) = lock(open).all.get(&id).map(|t| t.master.get_termios()) else { return };
        let now = t.is_some_and(|t| !t.local_flags.contains(LocalFlags::ECHO) && t.local_flags.contains(LocalFlags::ICANON));
        if now != before {
            before = now;
            tell(Said::Asks(now));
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
