//! How `ai-orchestra run` reaches the window: a local connection that only this account can open. It is there only while the
//! window is open and somebody allowed the agents. **Nothing runs here**, and nothing that goes through it is written.

use super::asked::{Ask, Refusal, Told};
use std::fs::{self, DirBuilder, Permissions};
use std::io::{self, BufRead, BufReader, ErrorKind, Read, Write};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

/// More than any project and script need.
const LONGEST: u64 = 64 * 1024;
/// Whoever comes in says at once what they want.
const PATIENCE: Duration = Duration::from_secs(5);

/// Where the ones of all the windows are.
fn folder(personal: &Path) -> PathBuf {
    personal.join("agents")
}

/// While it exists, this window listens.
pub struct Door {
    path: PathBuf,
    closed: Arc<AtomicBool>,
}

impl Door {
    /// `answer` gets each request, in a thread of its own, and how to tell what happens with it.
    pub fn open(personal: &Path, answer: impl Fn(Ask, &mut dyn FnMut(Told)) + Send + Sync + 'static) -> io::Result<Self> {
        let folder = folder(personal);
        DirBuilder::new().recursive(true).mode(0o700).create(&folder)?;
        // It may have been there with others.
        fs::set_permissions(&folder, Permissions::from_mode(0o700))?;
        for left in doors(&folder) {
            sweep(&left);
        }
        let path = folder.join(format!("{}.sock", std::process::id()));
        let listener = UnixListener::bind(&path)?;
        let closed = Arc::new(AtomicBool::new(false));
        let door = Self { path, closed: closed.clone() };
        fs::set_permissions(&door.path, Permissions::from_mode(0o600))?;
        let answer = Arc::new(answer);
        thread::spawn(move || {
            for one in listener.incoming() {
                if closed.load(Ordering::Acquire) {
                    return;
                }
                let Ok(one) = one else {
                    // As with too many files open: trying again at once would only make it worse.
                    thread::sleep(Duration::from_millis(100));
                    continue;
                };
                let answer = answer.clone();
                thread::spawn(move || attend(&one, &*answer));
            }
        });
        Ok(door)
    }
}

impl Drop for Door {
    fn drop(&mut self) {
        self.closed.store(true, Ordering::Release);
        // It is waiting for somebody to come in.
        let _ = UnixStream::connect(&self.path);
        let _ = fs::remove_file(&self.path);
    }
}

fn doors(folder: &Path) -> Vec<PathBuf> {
    let Ok(all) = fs::read_dir(folder) else { return vec![] };
    let mut all: Vec<PathBuf> = all.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "sock")).collect();
    all.sort();
    all
}

/// A window that ended badly leaves its own, and nobody answers there.
fn sweep(door: &Path) {
    if UnixStream::connect(door).is_err_and(|e| e.kind() == ErrorKind::ConnectionRefused) {
        let _ = fs::remove_file(door);
    }
}

fn attend(one: &UnixStream, answer: &impl Fn(Ask, &mut dyn FnMut(Told))) {
    let _ = one.set_read_timeout(Some(PATIENCE));
    // Whoever doesn't read what they asked for must not leave this waiting.
    let _ = one.set_write_timeout(Some(PATIENCE));
    let mut said = String::new();
    if BufReader::new(one.take(LONGEST)).read_line(&mut said).is_err() {
        return;
    }
    let Ok(ask) = serde_json::from_str::<Ask>(&said) else { return };
    answer(ask, &mut |told| {
        if let Ok(line) = serde_json::to_string(&told) {
            // They may have left. What runs goes on: it is in front of the person.
            let _ = { one }.write_all((line + "\n").as_bytes());
        }
    });
}

/// Asks the window that has the project. `heard` gets what happens until the last thing, which is what this returns: `None` if there is
/// no window that listens.
pub fn ask(personal: &Path, asked: &Ask, mut heard: impl FnMut(&Told)) -> Option<Told> {
    let mut last = None;
    for door in doors(&folder(personal)) {
        match through(&door, asked, &mut heard) {
            // Another window may have it.
            Ok(Told::Refused(Refusal::NotOpen)) => last = Some(Told::Refused(Refusal::NotOpen)),
            Ok(told) => return Some(told),
            Err(Broken::Before) => {}
            Err(Broken::During) => return Some(Told::Closed),
        }
    }
    last
}

enum Broken {
    /// Nobody took it.
    Before,
    /// It was closed, and whether it ran isn't known.
    During,
}

fn through(door: &Path, asked: &Ask, heard: &mut impl FnMut(&Told)) -> Result<Told, Broken> {
    let mut one = UnixStream::connect(door).map_err(|_| Broken::Before)?;
    let line = serde_json::to_string(asked).map_err(|_| Broken::Before)? + "\n";
    one.write_all(line.as_bytes()).map_err(|_| Broken::Before)?;
    for line in BufReader::new(one).lines() {
        let told: Told = line.ok().and_then(|l| serde_json::from_str(&l).ok()).ok_or(Broken::During)?;
        if !matches!(told, Told::Started | Told::Waits) {
            return Ok(told);
        }
        heard(&told);
    }
    Err(Broken::During)
}
