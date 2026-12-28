//! What a card can be linked to. Each thing is read where it lives, and here it only gets a name.

use super::WorkLinkKind;
use crate::model::Error;
use crate::notebook::showcase::{self, MockupState};
use crate::notebook::{Notebooks, Origin, PromptState};
use crate::places;
use crate::project::Project;
use crate::{runs, specs};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// Of the last commits.
const MAX_COMMITS: usize = 60;
/// Of a commit, as Git shortens them.
const SHORT: usize = 7;
const MAX_TITLE: usize = 90;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct WorkTarget {
    pub kind: WorkLinkKind,
    pub to: String,
    pub title: String,
    /// From the root of the project, if it is a file or a folder.
    pub path: Option<String>,
    /// How many of its tasks are done, in a spec that has them.
    pub tasks: Option<(usize, usize)>,
    /// It is no longer in use: an archived prompt, or a mockup that was discarded.
    pub old: bool,
}

/// All of them: first the ones that are more likely to be looked for.
pub fn targets(p: &Project, personal: &Path) -> Result<Vec<WorkTarget>, Error> {
    let mut all = vec![];
    let notebooks = Notebooks::open(personal.into(), Some(p.root()));
    let folder = places::in_project(p.root()).notebook;
    for s in notebooks.prompts().into_iter().filter(|s| s.origin == Origin::Project) {
        let (title, old) = s.content.map_or_else(|_| (s.name.clone(), false), |c| (c.title, c.state == PromptState::Archived));
        all.push(WorkTarget { path: Some(format!("{folder}/prompts/{}.md", s.name)), old, ..of(WorkLinkKind::Prompt, &s.name, &title) });
    }
    for s in specs::view(p).kits.into_iter().flat_map(|k| k.specs) {
        let tasks = s.tasks.as_ref().map(|t| (t.done, t.total));
        let title = format!("{} {}", s.key, s.name);
        all.push(WorkTarget { path: Some(s.folder.clone()), tasks, ..of(WorkLinkKind::Spec, &s.folder, title.trim()) });
    }
    for m in showcase::list(personal, p) {
        // The same one delivered twice is the same file.
        if !all.iter().any(|t| t.kind == WorkLinkKind::Mockup && t.to == m.file) {
            let old = m.state == MockupState::Discarded;
            all.push(WorkTarget { path: Some(m.file.clone()), old, ..of(WorkLinkKind::Mockup, &m.file, &m.title) });
        }
    }
    for (number, text) in runs::names(p, personal)?.into_iter().rev() {
        all.push(of(WorkLinkKind::Tdd, &number.to_string(), text.lines().next().unwrap_or_default()));
    }
    all.extend(commits(p.root()).into_iter().map(|(id, title)| of(WorkLinkKind::Commit, &id, &title)));
    all.sort_by_key(|t| t.old);
    Ok(all)
}

fn of(kind: WorkLinkKind, to: &str, title: &str) -> WorkTarget {
    let mut short: String = title.chars().take(MAX_TITLE).collect();
    if short.len() < title.len() {
        short += "…";
    }
    WorkTarget { kind, to: to.into(), title: short, path: None, tasks: None, old: false }
}

/// The ones made in this computer, the last one first, out of the log that Git keeps. Git isn't run: the ones that came from
/// somewhere else aren't there, and a person can write them.
fn commits(root: &Path) -> Vec<(String, String)> {
    let Ok(log) = fs::read_to_string(git_folder(root).join("logs/HEAD")) else { return vec![] };
    let mut found: Vec<(&str, &str)> = vec![];
    for line in log.lines() {
        let Some((who, what)) = line.split_once('\t') else { continue };
        let mut ids = who.split(' ');
        let (Some(before), Some(id)) = (ids.next(), ids.next()) else { continue };
        let Some((action, title)) = what.split_once(": ").filter(|(a, _)| *a == "commit" || a.starts_with("commit (")) else { continue };
        if id.len() < 40 || !id.chars().all(|c| c.is_ascii_hexdigit()) {
            continue;
        }
        if action == "commit (amend)" {
            // This one took its place.
            found.retain(|(x, _)| *x != before);
        }
        found.push((id, title));
    }
    found.iter().rev().take(MAX_COMMITS).map(|(id, title)| (id[..SHORT].to_string(), title.to_string())).collect()
}

/// In another worktree, `.git` is a file that says where its own is.
fn git_folder(root: &Path) -> PathBuf {
    let mark = root.join(".git");
    let there = fs::read_to_string(&mark).ok().and_then(|t| Some(root.join(t.strip_prefix("gitdir:")?.trim())));
    there.unwrap_or(mark)
}
