//! What a shell opened and is still running. It all belongs to its session, also what is behind;
//! what left it on purpose, as a service does, is no longer ours.

use nix::sys::signal::{Signal, kill};
use nix::unistd::{Pid, getsid};
use std::thread::sleep;
use std::time::{Duration, Instant};

/// What they have to save their things before they are forced.
const PATIENCE: Duration = Duration::from_secs(2);

#[cfg(target_os = "linux")]
fn every() -> Vec<Pid> {
    let names = std::fs::read_dir("/proc").into_iter().flatten().flatten().map(|e| e.file_name());
    names.filter_map(|n| n.to_str()?.parse().ok()).map(Pid::from_raw).collect()
}

#[cfg(not(target_os = "linux"))]
fn every() -> Vec<Pid> {
    let listed = std::process::Command::new("/bin/ps").args(["-axo", "pid="]).output().map(|o| o.stdout).unwrap_or_default();
    String::from_utf8_lossy(&listed).split_whitespace().filter_map(|n| n.parse().ok()).map(Pid::from_raw).collect()
}

#[cfg(target_os = "linux")]
pub fn name(p: Pid) -> String {
    std::fs::read_to_string(format!("/proc/{p}/comm")).unwrap_or_default().trim().into()
}

#[cfg(not(target_os = "linux"))]
pub fn name(p: Pid) -> String {
    let listed =
        std::process::Command::new("/bin/ps").args(["-o", "comm=", "-p", &p.to_string()]).output().map(|o| o.stdout).unwrap_or_default();
    String::from_utf8_lossy(&listed).trim().rsplit('/').next().unwrap_or_default().into()
}

pub fn members(leaders: &[Pid]) -> Vec<Pid> {
    every().into_iter().filter(|p| getsid(Some(*p)).is_ok_and(|s| leaders.contains(&s))).collect()
}

fn tell(leaders: &[Pid], signal: Signal) {
    for p in members(leaders) {
        let _ = kill(p, signal);
    }
}

/// Tells them all that the terminal closed, waits a little and forces what is left. What runs as another user can't be ended from here.
pub fn end(leaders: &[Pid]) {
    if leaders.is_empty() {
        return;
    }
    tell(leaders, Signal::SIGHUP);
    // One that is paused doesn't hear anything until it goes on.
    tell(leaders, Signal::SIGCONT);
    let limit = Instant::now() + PATIENCE;
    while !members(leaders).is_empty() {
        if Instant::now() > limit {
            return force(leaders);
        }
        sleep(Duration::from_millis(10));
    }
}

pub fn force(leaders: &[Pid]) {
    tell(leaders, Signal::SIGKILL);
    // One that was starting another may have left it behind.
    sleep(Duration::from_millis(20));
    tell(leaders, Signal::SIGKILL);
}
