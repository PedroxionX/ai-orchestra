//! How Claude Code loads its instructions, with its factory defaults.
//! Follows https://code.claude.com/docs/en/memory (read on December 22, 2026).

use crate::links;
use crate::model::{ConnectionKind, TargetStatus};
use crate::paths;
use crate::project::{LinkTarget, Project, read_text, with_slashes};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use ts_rs::TS;

const MAX_HOPS: usize = 4;
/// If any of these exists in the folder or above it, `AGENTS.md` is not read.
pub(crate) const CLAUDE_FILES: [&str; 3] = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
const AGENTS_FILES: [&str; 2] = ["AGENTS.md", ".claude/AGENTS.md"];
const RULES_DIR: &str = ".claude/rules";
const SKILLS_DIR: &str = ".claude/skills";
/// What makes a folder a skill, or a plugin with its own.
const SKILL_FILES: [&str; 2] = ["SKILL.md", ".claude-plugin/plugin.json"];

/// Where the administrator of a computer leaves the instructions of the organization.
pub const ORGANIZATION: &str =
    if cfg!(target_os = "macos") { "/Library/Application Support/ClaudeCode/CLAUDE.md" } else { "/etc/claude-code/CLAUDE.md" };

/// Places outside the project that may be read. None by default.
#[derive(Debug, Clone, Default)]
pub struct Permissions {
    /// Claude Code's personal folder, usually `~/.claude`.
    pub personal: Option<PathBuf>,
    /// The organization's instructions, usually `ORGANIZATION`.
    pub organization: Option<PathBuf>,
    /// The folders that contain the project.
    pub parent_folders: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Instructions {
    /// In the order the agent reads them.
    pub items: Vec<Instruction>,
    /// Places that also count but were not checked for lack of permission.
    pub not_permitted: Vec<OutsidePlace>,
    /// Where the ones of the organization would be in this computer.
    pub organization: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum OutsidePlace {
    Organization,
    Personal,
    ParentFolders,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Instruction {
    pub path: String,
    pub outside_project: bool,
    pub when: When,
    /// The file that imports it, if it comes in through an import.
    pub imported_by: Option<String>,
    /// What the agent receives: no front matter and no comments.
    pub text: String,
    /// Where each link in the text goes.
    pub link_targets: BTreeMap<String, LinkTarget>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum When {
    AtStart,
    /// When touching a file that matches one of these patterns.
    OnTouch(Vec<String>),
    /// When working in this subfolder.
    OnEnter(String),
}

/// Files in a folder that the agent would read even if Git ignores them.
pub(crate) fn candidates(root: &Path, folder: &str) -> Vec<String> {
    if folder.split('/').any(|p| p == ".claude") {
        return vec![];
    }
    let base = root.join(folder);
    let loose = CLAUDE_FILES.iter().chain(&AGENTS_FILES).map(|n| base.join(n)).filter(|r| r.is_file());
    let rules = markdown_files(&base.join(RULES_DIR));
    loose.chain(rules).filter_map(|r| r.strip_prefix(root).ok().map(with_slashes)).collect()
}

/// Every `.md` in a folder, without following symlinks to other folders.
fn markdown_files(folder: &Path) -> Vec<PathBuf> {
    let mut v = vec![];
    let mut entries: Vec<_> = std::fs::read_dir(folder).into_iter().flatten().flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        let path = e.path();
        if e.file_type().is_ok_and(|t| t.is_dir()) {
            v.extend(markdown_files(&path));
        } else if path.extension().is_some_and(|x| x == "md") && path.is_file() {
            v.push(path);
        }
    }
    v
}

fn at(folder: &str, name: &str) -> String {
    if folder.is_empty() { name.into() } else { format!("{folder}/{name}") }
}

/// The folder an instruction file applies to, if it is one.
pub(crate) fn guided_folder(path: &str) -> Option<String> {
    CLAUDE_FILES.iter().chain(&AGENTS_FILES).find_map(|n| {
        let rest = path.strip_suffix(n)?;
        let c = rest.strip_suffix('/').unwrap_or(rest);
        (rest.is_empty() || rest.ends_with('/'))
            .then(|| c.strip_suffix("/.claude").unwrap_or(if c == ".claude" { "" } else { c }).to_string())
    })
}

/// Does Claude Code find it by itself, without anyone mentioning it?
pub(crate) fn loads_by_itself(path: &str) -> bool {
    guided_folder(path).is_some() || path.split('/').any(|p| p == ".claude")
}

/// Files whose `@path` lines are imported: instruction files and whatever they import.
pub(crate) fn importers(p: &Project) -> BTreeSet<String> {
    let mut all: BTreeSet<String> = p.files.keys().filter(|r| guided_folder(r).is_some()).cloned().collect();
    let mut frontier = all.clone();
    for _ in 1..MAX_HOPS {
        let mut fresh = BTreeSet::new();
        for r in &frontier {
            let Ok(l) = p.read(r) else { continue };
            for (text, _) in links::analyze(&l.text).imports {
                let (d, status) = p.import_target(paths::folder(r), &text);
                if status == TargetStatus::Exists && all.insert(d.clone()) {
                    fresh.insert(d);
                }
            }
        }
        frontier = fresh;
    }
    all
}

/// `AGENTS.md` files that Claude Code never reads, with the file that prevents it.
pub(crate) fn unread(p: &Project) -> Vec<(String, String)> {
    let imported: BTreeSet<&str> = p.connections.iter().filter(|c| c.kind == ConnectionKind::Imports).map(|c| c.to.as_str()).collect();
    let linked: BTreeSet<&str> =
        p.files.values().filter(|a| CLAUDE_FILES.iter().any(|n| a.path.ends_with(n))).filter_map(|a| a.points_to.as_deref()).collect();
    p.files
        .keys()
        .filter(|r| AGENTS_FILES.contains(&paths::name(r)) || r.ends_with(AGENTS_FILES[1]))
        .filter(|r| !imported.contains(r.as_str()) && !linked.contains(r.as_str()))
        .filter_map(|r| {
            let cause = paths::ancestry(&guided_folder(r)?).iter().rev().find_map(|c| own_file(p, c))?;
            Some((r.clone(), cause))
        })
        .collect()
}

/// Skills that Claude Code doesn't load, with the file that each one should be. From https://code.claude.com/docs/en/skills (read
/// on December 29, 2026): a skill is a folder with its `SKILL.md`.
pub(crate) fn loose_skills(p: &Project) -> Vec<(String, String)> {
    let loose: BTreeMap<&str, String> = p.files.keys().filter_map(|r| Some((r.as_str(), skill_file(p, r)?))).collect();
    // One that a guide leads to is read from there, if Claude Code reads that guide.
    let mut guides = importers(p);
    for (r, _) in unread(p) {
        guides.remove(&r);
    }
    let mentioned: BTreeSet<&str> = p.connections.iter().filter(|c| guides.contains(&c.from)).map(|c| c.to.as_str()).collect();
    loose.into_iter().filter(|(r, _)| !mentioned.contains(r)).map(|(r, file)| (r.into(), file)).collect()
}

/// Where a loose one should be. `None` if it isn't one: what is next to a `SKILL.md`, at any depth, is part of that skill.
fn skill_file(p: &Project, path: &str) -> Option<String> {
    let folder = paths::folder(path);
    let ancestry = paths::ancestry(folder);
    let base = ancestry.iter().position(|f| f == SKILLS_DIR || f.ends_with(&format!("/{SKILLS_DIR}")))?;
    let has_home = ancestry[base + 1..].iter().any(|f| SKILL_FILES.iter().any(|n| p.files.contains_key(&at(f, n))));
    let name = paths::name(path);
    let stem = name.strip_suffix(".md").filter(|s| !has_home && !s.eq_ignore_ascii_case("readme"))?;
    let skill = if stem.eq_ignore_ascii_case("skill") { paths::name(folder) } else { stem };
    Some(format!("{}/{skill}/{}", ancestry[base], SKILL_FILES[0]))
}

fn own_file(p: &Project, folder: &str) -> Option<String> {
    CLAUDE_FILES.iter().map(|n| at(folder, n)).find(|r| p.files.contains_key(r))
}

/// What an agent that starts working in `folder` receives.
pub fn instructions(p: &Project, folder: &str, permissions: &Permissions) -> Instructions {
    let mut c = Loader { p, items: vec![], seen: BTreeSet::new() };
    let mut not_permitted = vec![];

    match &permissions.organization {
        Some(r) => c.add_outside_file(r, When::AtStart),
        None => not_permitted.push(OutsidePlace::Organization),
    }
    // Rules with paths wait: they come in when the agent touches a matching file.
    let mut later = vec![];
    match &permissions.personal {
        Some(r) => {
            c.add_outside_file(&r.join("CLAUDE.md"), When::AtStart);
            for rule in markdown_files(&r.join("rules")) {
                c.add_outside_rule(&rule, &mut later);
            }
        }
        None => not_permitted.push(OutsidePlace::Personal),
    }

    let parent_folders: Vec<PathBuf> = if permissions.parent_folders {
        let mut v: Vec<_> = p.root().ancestors().skip(1).filter(|a| a.parent().is_some()).map(Path::to_path_buf).collect();
        v.reverse();
        v
    } else {
        not_permitted.push(OutsidePlace::ParentFolders);
        vec![]
    };
    let ancestry = paths::ancestry(folder);
    let has_claude_files = parent_folders.iter().any(|a| CLAUDE_FILES.iter().any(|n| a.join(n).is_file()))
        || ancestry.iter().any(|x| own_file(p, x).is_some());
    let names: &[&str] = if has_claude_files { &CLAUDE_FILES[..2] } else { &AGENTS_FILES };

    for a in &parent_folders {
        for n in names {
            c.add_outside_file(&a.join(n), When::AtStart);
        }
        for rule in markdown_files(&a.join(RULES_DIR)) {
            c.add_outside_rule(&rule, &mut later);
        }
        if has_claude_files {
            c.add_outside_file(&a.join(CLAUDE_FILES[2]), When::AtStart);
        }
    }
    for x in &ancestry {
        for n in names {
            c.add_project_file(&at(x, n), When::AtStart, None, 0);
        }
        c.rules(x, &When::AtStart, &mut later);
        if has_claude_files {
            c.add_project_file(&at(x, CLAUDE_FILES[2]), When::AtStart, None, 0);
        }
    }
    for d in later {
        match d {
            Pending::InProject(r, m) => c.add_project_file(&r, m, None, 0),
            Pending::Outside(r, m) => c.add_outside_file(&r, m),
        }
    }

    // Subfolders: each one comes in when the agent works in it.
    for x in p.folders.iter().filter(|x| !x.is_empty() && *x != folder && paths::inside(x, folder)) {
        let when = When::OnEnter(x.clone());
        let names: &[&str] = if own_file(p, x).is_some() {
            &CLAUDE_FILES
        } else if has_claude_files {
            &[]
        } else {
            &AGENTS_FILES
        };
        for n in names {
            c.add_project_file(&at(x, n), when.clone(), None, 0);
        }
        let mut with_paths = vec![];
        c.rules(x, &when, &mut with_paths);
        for d in with_paths {
            if let Pending::InProject(r, m) = d {
                c.add_project_file(&r, m, None, 0);
            }
        }
    }
    Instructions { items: c.items, not_permitted, organization: ORGANIZATION.into() }
}

enum Pending {
    InProject(String, When),
    Outside(PathBuf, When),
}

struct Loader<'a> {
    p: &'a Project,
    items: Vec<Instruction>,
    seen: BTreeSet<PathBuf>,
}

impl Loader<'_> {
    /// `true` the first time a file shows up, even if it is reached by another name.
    fn first_time(&mut self, path: &Path) -> bool {
        self.seen.insert(path.canonicalize().unwrap_or_else(|_| path.to_path_buf()))
    }

    fn add_project_file(&mut self, path: &str, when: When, via: Option<&str>, hop: usize) {
        // Imports can bring in any text file of the project.
        if via.is_none() && !self.p.files.contains_key(path) {
            return;
        }
        let Ok(l) = self.p.read(path) else { return };
        if !self.first_time(&self.p.root().join(path)) {
            return;
        }
        let a = links::analyze(&l.text);
        self.items.push(Instruction {
            path: path.into(),
            outside_project: false,
            when: when.clone(),
            imported_by: via.map(String::from),
            link_targets: self.p.link_targets(path, &a.links),
            text: a.clean,
        });
        if hop == MAX_HOPS {
            return;
        }
        for (text, _) in a.imports {
            let (target, status) = self.p.import_target(paths::folder(path), &text);
            if status == TargetStatus::Exists {
                self.add_project_file(&target, when.clone(), Some(path), hop + 1);
            }
        }
    }

    fn rules(&mut self, folder: &str, when: &When, later: &mut Vec<Pending>) {
        let base = format!("{}/", at(folder, RULES_DIR));
        let rules: Vec<String> = self.p.files.keys().filter(|r| r.starts_with(&base) && r.ends_with(".md")).cloned().collect();
        for r in rules {
            let Ok(l) = self.p.read(&r) else { continue };
            match links::rule_paths(&l.text) {
                Some(paths) => {
                    let paths = paths.iter().map(|x| at(folder, &from_base(x))).collect();
                    later.push(Pending::InProject(r, When::OnTouch(paths)));
                }
                None => self.add_project_file(&r, when.clone(), None, 0),
            }
        }
    }

    fn add_outside_file(&mut self, path: &Path, when: When) {
        self.add_outside_file_via(path, when, None, 0);
    }

    fn add_outside_file_via(&mut self, path: &Path, when: When, via: Option<&str>, hop: usize) {
        if path.file_name().is_some_and(|n| self.p.config.is_secret(&n.to_string_lossy())) {
            return;
        }
        let Some(l) = read_text(path).filter(|_| self.first_time(path)) else { return };
        let name = path.display().to_string();
        let a = links::analyze(&l.text);
        self.items.push(Instruction {
            path: name.clone(),
            outside_project: true,
            when: when.clone(),
            imported_by: via.map(String::from),
            link_targets: BTreeMap::new(),
            text: a.clean,
        });
        // Only imports that stay next to the permitted file are followed.
        let Some(folder) = path.parent() else { return };
        if hop == MAX_HOPS {
            return;
        }
        for (text, _) in a.imports {
            let target = folder.join(text.strip_prefix("~/.claude/").unwrap_or(&text));
            let allowed = target.canonicalize().is_ok_and(|d| folder.canonicalize().is_ok_and(|c| d.starts_with(c)));
            if allowed {
                self.add_outside_file_via(&target, when.clone(), Some(&name), hop + 1);
            }
        }
    }

    fn add_outside_rule(&mut self, path: &Path, later: &mut Vec<Pending>) {
        let Some(l) = read_text(path) else { return };
        match links::rule_paths(&l.text) {
            Some(r) => later.push(Pending::Outside(path.into(), When::OnTouch(r.iter().map(|x| from_base(x)).collect()))),
            None => self.add_outside_file(path, When::AtStart),
        }
    }
}

/// A pattern without `/` applies at any depth; one starting with `/`, only at its base.
fn from_base(pattern: &str) -> String {
    match pattern.strip_prefix('/') {
        Some(p) => p.into(),
        None if pattern.contains('/') => pattern.into(),
        None => format!("**/{pattern}"),
    }
}
