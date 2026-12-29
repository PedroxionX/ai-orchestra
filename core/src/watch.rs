//! Reads the project again when its files change.

use crate::model::Error;
use crate::network;
use crate::notebook::showcase;
use crate::places;
use crate::project::Project;
use crate::runs;
use crate::specs;
use crate::work;
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

/// Gathers changes that come together, such as a save or a branch switch.
const DEBOUNCE: Duration = Duration::from_millis(250);
/// If the changes never stop, notify anyway.
const MAX_WAIT: Duration = Duration::from_secs(2);

enum Signal {
    Change,
    Stop,
}

/// While it exists, it reports changes. Dropping it stops the watching.
pub struct ProjectWatcher(Sender<Signal>);

impl Drop for ProjectWatcher {
    fn drop(&mut self) {
        let _ = self.0.send(Signal::Stop);
    }
}

/// Calls `on_change` with the updated project every time something changes, or with why it can't be read anymore.
/// Only watches folders the project shows: neither ignored nor outside ones, except for the trays, the runs of the tests, the specs and the work.
pub fn watch(project: &Project, on_change: impl Fn(Result<Project, Error>) + Send + 'static) -> Result<ProjectWatcher, Error> {
    let fail = |e: notify::Error| Error::Watch(e.to_string());
    let (tx, rx) = channel();
    let from_os = tx.clone();
    let mut os_watcher = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        if !matches!(&e, Ok(e) if matches!(e.kind, EventKind::Access(_))) {
            let _ = from_os.send(Signal::Change);
        }
    })
    .map_err(fail)?;
    let root = project.root().to_path_buf();
    os_watcher.watch(&root, RecursiveMode::NonRecursive).map_err(fail)?;
    let mut watched = BTreeSet::from([String::new()]);
    watch_new(&mut os_watcher, &root, &mut watched, project);
    let mut cache = project.cache();
    std::thread::spawn(move || {
        while wait_for_change(&rx) {
            let now = loop {
                let p = match Project::open_with_cache(&root, &cache) {
                    Ok(p) => p,
                    Err(e) => break Err(e),
                };
                cache = p.cache();
                // Whatever was created inside a new folder before it was watched
                // raised no event: read again.
                if !watch_new(&mut os_watcher, &root, &mut watched, &p) {
                    break Ok(p);
                }
            };
            on_change(now);
        }
    });
    Ok(ProjectWatcher(tx))
}

/// Returns whether it started watching any new folder.
fn watch_new(os_watcher: &mut RecommendedWatcher, root: &Path, watched: &mut BTreeSet<String>, p: &Project) -> bool {
    // Git ignores the trays and the runs, and it may ignore the specs: then they are not among the project's folders.
    let mut others = showcase::trays(p);
    others.push(format!("{}/propuestas", places::in_project(root).notebook));
    // Git may ignore all of the app's folder, and there the first run creates its own.
    others.push(places::FOLDER.into());
    others.push(runs::folder_in_project());
    others.extend([specs::COMMENTS, runs::CHANGES, network::WANTED].map(|f| format!("{}/{f}", places::FOLDER)));
    others.extend(work::folders(p));
    others.extend(specs::folders(p));
    others.retain(|f| root.join(f).is_dir());
    let folders = || p.folders.iter().chain(&others);
    watched.retain(|c| folders().any(|f| f == c));
    let mut any_new = false;
    for c in folders() {
        if !watched.contains(c) && os_watcher.watch(&root.join(c), RecursiveMode::NonRecursive).is_ok() {
            any_new = watched.insert(c.clone());
        }
    }
    any_new
}

/// Waits for a change and for the ones right behind it. `false` when there is nothing left to watch.
fn wait_for_change(rx: &Receiver<Signal>) -> bool {
    let Ok(Signal::Change) = rx.recv() else { return false };
    let start = Instant::now();
    while start.elapsed() < MAX_WAIT {
        match rx.recv_timeout(DEBOUNCE) {
            Ok(Signal::Change) => {}
            Ok(Signal::Stop) => return false,
            Err(_) => break,
        }
    }
    true
}
