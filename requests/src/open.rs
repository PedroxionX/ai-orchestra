//! The projects that are open, each one watched. The window and the browser keep them the same way.

use crate::{Reply, lock, text};
use app_core::{Pending, Project, ProjectWatcher, watch};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use ts_rs::TS;

/// How long one that nobody looks at stays open, unless it is kept. A browser doesn't say when it leaves.
const IDLE: Duration = Duration::from_secs(60);
/// One that can't be watched is read again if what is known of it is older than this.
const STALE: Duration = Duration::from_secs(5);

/// Something changed outside. It only says what waits there: whoever is looking at that project asks for the rest.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectChange {
    pub root: String,
    pub version: u64,
    pub pending: Pending,
    /// Its folder is not there anymore. What was known of it is still good.
    pub gone: bool,
}

pub type OnChange = Arc<dyn Fn(ProjectChange) + Send + Sync>;

/// A project as it was at some moment.
#[derive(Clone)]
pub struct Version {
    pub project: Arc<Project>,
    /// The later, the higher.
    pub number: u64,
    gone: bool,
}

impl Version {
    /// Never repeated, not even after starting again: a page may have been left open.
    fn new(project: Arc<Project>, gone: bool) -> Self {
        static LAST: AtomicU64 = AtomicU64::new(0);
        LAST.fetch_max(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64), Ordering::Relaxed);
        Self { number: LAST.fetch_add(1, Ordering::Relaxed), project, gone }
    }

    /// Nobody may have noticed yet that its folder is not there.
    pub fn change(&self, personal: &Path) -> ProjectChange {
        let root = self.project.root();
        ProjectChange {
            root: root.display().to_string(),
            version: self.number,
            pending: Pending::of(&self.project, personal),
            gone: self.gone || !root.is_dir(),
        }
    }
}

struct Live {
    now: Version,
    read: Instant,
    /// Which reading started this. One that was replaced has nothing more to say.
    born: u64,
    /// Dropping it stops the watching. `None` if it can't be watched.
    watcher: Option<ProjectWatcher>,
}

/// Empty while it is being read, so whoever asks for the same one waits, and the others don't.
type Slot = Mutex<Option<Live>>;

struct Entry {
    slot: Arc<Slot>,
    used: Instant,
    /// Until it is closed, even if nobody asks for it.
    kept: bool,
}

pub struct OpenProjects {
    /// By its real folder. Never locked while waiting for one of them.
    open: Mutex<HashMap<PathBuf, Entry>>,
    /// The user's own folder, where some of what waits for a project is.
    personal: PathBuf,
    on_change: OnChange,
}

/// One that was open may not be there anymore: what is known of it is still good.
fn real(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

impl OpenProjects {
    pub fn new(personal: PathBuf, on_change: OnChange) -> Self {
        Self { open: Mutex::default(), personal, on_change }
    }

    /// Reads it, even if it was open, and starts watching it. Also says why it can't be watched, if it can't.
    pub fn open(&self, path: &Path, keep: bool) -> Reply<(Version, Option<String>)> {
        let root = real(path);
        let slot = self.slot(&root, keep);
        self.read(&root, &slot, lock(&slot))
    }

    /// As it is now. It is opened if it wasn't.
    pub fn now(&self, path: &Path) -> Reply<Version> {
        let root = real(path);
        let slot = self.slot(&root, false);
        let live = lock(&slot);
        match live.as_ref().filter(|l| l.watcher.is_some() || l.read.elapsed() < STALE) {
            Some(l) => Ok(l.now.clone()),
            None => Ok(self.read(&root, &slot, live)?.0),
        }
    }

    /// The ones that are not as they were seen. One that can't be opened says nothing.
    pub fn changed(&self, seen: &HashMap<PathBuf, u64>) -> Vec<ProjectChange> {
        let now = |root: &PathBuf| {
            // One that can't be watched isn't read again just to see whether it changed: that would never end.
            let known = lock(&self.slot(root, false)).as_ref().map(|l| l.now.clone());
            known.or_else(|| self.now(root).ok())
        };
        seen.iter().filter_map(|(root, had)| now(root).filter(|v| v.number != *had)).map(|v| v.change(&self.personal)).collect()
    }

    pub fn close(&self, path: &Path) {
        let closed = lock(&self.open).remove(&real(path));
        drop(closed);
    }

    fn slot(&self, root: &Path, keep: bool) -> Arc<Slot> {
        let mut open = lock(&self.open);
        open.retain(|r, e| r == root || e.kept || e.used.elapsed() < IDLE);
        let e = open.entry(root.to_path_buf()).or_insert_with(|| Entry { slot: Arc::default(), used: Instant::now(), kept: false });
        e.used = Instant::now();
        e.kept |= keep;
        e.slot.clone()
    }

    fn read(&self, root: &Path, slot: &Arc<Slot>, mut live: MutexGuard<Option<Live>>) -> Reply<(Version, Option<String>)> {
        let now = match Project::open(root) {
            Ok(p) => Version::new(Arc::new(p), false),
            Err(e) => {
                if live.is_none() {
                    lock(&self.open).remove(root);
                }
                return Err(text(e));
            }
        };
        let born = now.number;
        let (tell, personal, slot) = (self.on_change.clone(), self.personal.clone(), Arc::downgrade(slot));
        let watcher = watch(&now.project, move |p| {
            // It may have been closed meanwhile.
            let Some(slot) = slot.upgrade() else { return };
            let mut live = lock(&slot);
            let Some(l) = live.as_mut().filter(|l| l.born == born) else { return };
            l.now = match p {
                Ok(p) => Version::new(Arc::new(p), false),
                // It is said once.
                Err(_) if l.now.gone => return,
                Err(_) => Version::new(l.now.project.clone(), true),
            };
            l.read = Instant::now();
            let now = l.now.clone();
            drop(live);
            tell(now.change(&personal));
        });
        let (watcher, watch_error) = match watcher {
            Ok(w) => (Some(w), None),
            Err(e) => (None, Some(text(e))),
        };
        let before = live.replace(Live { now: now.clone(), read: Instant::now(), born, watcher });
        drop(live);
        if before.is_some() {
            (self.on_change)(now.change(&self.personal));
        }
        Ok((now, watch_error))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Receiver, channel};

    fn projects(names: &[&str]) -> (tempfile::TempDir, Vec<PathBuf>) {
        let dir = tempfile::tempdir().unwrap();
        let roots = names.iter().map(|n| dir.path().join(n)).inspect(|r| std::fs::create_dir(r).unwrap());
        let roots = roots.map(|r| r.canonicalize().unwrap()).collect();
        (dir, roots)
    }

    fn open() -> (OpenProjects, Receiver<ProjectChange>) {
        let (tell, told) = channel();
        let tell = Mutex::new(tell);
        (OpenProjects::new(PathBuf::from("/nobody"), Arc::new(move |c| drop(lock(&tell).send(c)))), told)
    }

    const SOON: Duration = Duration::from_secs(20);

    #[test]
    fn a_change_says_whose_it_is() {
        let (_dir, roots) = projects(&["one", "two"]);
        let (all, told) = open();
        let [one, two] = [0, 1].map(|i| all.open(&roots[i], true).unwrap().0.number);
        std::fs::write(roots[1].join("new.md"), "Nuevo\n").unwrap();
        let change = told.recv_timeout(SOON).unwrap();
        assert_eq!(change.root, roots[1].display().to_string());
        assert!(change.version > two);
        let seen = HashMap::from([(roots[0].clone(), one), (roots[1].clone(), two)]);
        assert_eq!(all.changed(&seen).iter().map(|c| &c.root).collect::<Vec<_>>(), [&change.root]);
        assert_eq!(all.now(&roots[1]).unwrap().project.files.len(), 1);
        assert_eq!(all.now(&roots[0]).unwrap().number, one, "the other one was not read again");
    }

    #[test]
    fn it_says_when_its_folder_goes_and_when_it_is_back() {
        let (dir, roots) = projects(&["one", "two"]);
        let (all, told) = open();
        std::fs::write(roots[0].join("CLAUDE.md"), "[a](a.md)\n").unwrap();
        let first = all.open(&roots[0], true).unwrap().0.number;
        assert_eq!(all.now(&roots[0]).unwrap().change(dir.path()).pending, Pending { issues: 1, errors: true, ..Pending::default() });
        std::fs::rename(&roots[0], dir.path().join("away")).unwrap();
        // The window may ask before it is told.
        assert!(all.now(&roots[0]).unwrap().change(dir.path()).gone);
        let change = told.recv_timeout(SOON).unwrap();
        assert!(change.gone && change.version > first && change.pending.issues == 1);
        assert!(told.recv_timeout(Duration::from_millis(600)).is_err(), "it is said once");
        assert!(all.open(&roots[0], true).is_err());
        assert_eq!(all.now(&roots[0]).unwrap().project.files.len(), 1, "what was known is still good");

        std::fs::rename(dir.path().join("away"), &roots[0]).unwrap();
        all.open(&roots[0], true).unwrap();
        assert!(!told.recv_timeout(SOON).unwrap().gone);
        std::fs::write(roots[0].join("a.md"), "Ya está\n").unwrap();
        assert_eq!(told.recv_timeout(SOON).unwrap().pending, Pending::default());
    }

    #[test]
    fn a_closed_one_says_nothing_more() {
        let (_dir, roots) = projects(&["one", "two"]);
        let (all, told) = open();
        for r in &roots {
            all.open(r, true).unwrap();
        }
        all.close(&roots[0]);
        std::fs::write(roots[0].join("new.md"), "Nuevo\n").unwrap();
        std::fs::write(roots[1].join("new.md"), "Nuevo\n").unwrap();
        assert_eq!(told.recv_timeout(SOON).unwrap().root, roots[1].display().to_string());
        assert!(told.recv_timeout(Duration::from_millis(800)).is_err());
        // Something saved late still gets there.
        assert_eq!(all.now(&roots[0]).unwrap().project.root(), roots[0]);
    }

    #[test]
    fn opening_it_again_reads_it_and_tells_the_others() {
        let (_dir, roots) = projects(&["one"]);
        let (all, told) = open();
        let first = all.open(&roots[0], true).unwrap().0.number;
        assert!(told.try_recv().is_err(), "nobody had it");
        let again = all.open(&roots[0].join("../one"), true).unwrap().0.number;
        assert!(again > first);
        assert_eq!(told.recv_timeout(SOON).unwrap().version, again);
        assert_eq!(lock(&all.open).len(), 1, "it is the same one");
    }

    #[test]
    fn a_folder_that_is_not_there_is_not_kept() {
        let (dir, _) = projects(&[]);
        let (all, _) = open();
        let gone = dir.path().join("gone");
        assert!(all.open(&gone, true).is_err() && all.now(&gone).is_err());
        assert!(all.changed(&HashMap::from([(gone, 1)])).is_empty());
        assert!(lock(&all.open).is_empty());
    }
}
