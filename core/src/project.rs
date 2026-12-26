//! An open project: its files, their kinds and how they connect.
//! Read only. Never leaves its folder nor opens files with secrets.

use crate::config::{Config, SettingsError, extension};
use crate::documents;
use crate::files;
use crate::language::{Language, say};
use crate::model::*;
use crate::structure::Structure;
use crate::{claude, issues, links, paths, places, structure};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::UNIX_EPOCH;

const MAX_READ: u64 = 2 * 1024 * 1024;
/// Larger ones are generated code: their classes are not worth the wait when opening a project.
const MAX_CLASSES: u64 = 512 * 1024;

pub struct Project {
    root: PathBuf,
    pub config: Config,
    pub files: BTreeMap<String, ProjectFile>,
    /// Includes the root, which is the empty string.
    pub folders: BTreeSet<String>,
    pub connections: Vec<Connection>,
    pub issues: Vec<Issue>,
    /// By file. Only for languages that have a grammar.
    pub classes: BTreeMap<String, Vec<Class>>,
    /// How many files are not shown because they may hold secrets.
    pub hidden_files: usize,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct FileText {
    pub text: String,
    /// Changes with the content; used to avoid overwriting someone else's edits.
    pub hash: String,
}

/// Classes already read, with the size and date of the file they came from.
#[derive(Default)]
pub(crate) struct ClassCache(BTreeMap<String, (u64, u64, Vec<Class>)>);

/// A file to be shown on screen.
#[derive(Debug, Clone, PartialEq, serde::Serialize, ts_rs::TS)]
#[ts(export)]
pub struct FileContent {
    pub text: String,
    pub hash: String,
    /// Where each link goes, keyed as written.
    pub link_targets: BTreeMap<String, LinkTarget>,
    /// May a person correct it from here?
    pub editable: bool,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize, ts_rs::TS)]
#[ts(export)]
pub struct LinkTarget {
    pub path: String,
    pub status: TargetStatus,
}

impl Project {
    pub fn open(root: &Path) -> Result<Self, Error> {
        Self::open_with_cache(root, &ClassCache::default())
    }

    /// Same as `open`, without reading again the classes of files that did not change.
    pub(crate) fn open_with_cache(root: &Path, cache: &ClassCache) -> Result<Self, Error> {
        let (mut p, error) = Self::unlisted(root)?;
        p.scan();
        p.read_classes(cache)?;
        p.connect();
        p.issues = issues::find_issues(&p);
        if let Some(e) = error {
            p.issues.insert(
                0,
                Issue {
                    kind: IssueKind::InvalidSettings,
                    severity: Severity::Error,
                    path: places::in_project(&p.root).settings.into(),
                    line: e.line,
                    message: say!(
                        "Los ajustes del proyecto no se aplicaron: {}.",
                        "The project's settings weren't applied: {}.",
                        e.message
                    ),
                    fix: say!(
                        "Corrige ese punto. Mientras tanto se usan las reglas generales.",
                        "Fix that point. Meanwhile, the general rules are used."
                    ),
                },
            );
        }
        Ok(p)
    }

    /// To read one file without waiting for all the others.
    pub fn to_read(root: &Path) -> Result<Self, Error> {
        Ok(Self::unlisted(root)?.0)
    }

    fn unlisted(root: &Path) -> Result<(Self, Option<SettingsError>), Error> {
        let root = root.canonicalize().ok().filter(|r| r.is_dir()).ok_or_else(|| Error::NotAFolder(root.display().to_string()))?;
        let base = Self {
            root,
            config: Config::general()?,
            files: BTreeMap::new(),
            folders: BTreeSet::from([String::new()]),
            connections: vec![],
            issues: vec![],
            classes: BTreeMap::new(),
            hidden_files: 0,
        };
        let settings_file = places::in_project(&base.root).settings;
        let settings = base.read(settings_file).ok();
        let (config, error) = Config::with_settings(settings.as_ref().map(|l| l.text.as_str()))?;
        Ok((Self { config, ..base }, error))
    }

    pub(crate) fn cache(&self) -> ClassCache {
        let classes = |r: &String| self.classes.get(r).cloned().unwrap_or_default();
        ClassCache(self.files.iter().map(|(r, a)| (r.clone(), (a.size, a.modified, classes(r)))).collect())
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// The one of what the app writes here. Files that already exist stay as they are.
    pub fn language(&self) -> Language {
        self.config.language
    }

    pub fn name(&self) -> String {
        self.root.file_name().map_or_else(|| self.root.display().to_string(), |n| n.to_string_lossy().into_owned())
    }

    /// Reads one of the project's text files.
    pub fn read(&self, path: &str) -> Result<FileText, Error> {
        let unavailable = || Error::Unavailable(path.into());
        let clean = paths::join("", path).filter(|r| !r.is_empty()).ok_or_else(unavailable)?;
        let real = self.root.join(&clean).canonicalize().map_err(|_| unavailable())?;
        let inside = real.strip_prefix(&self.root).map_err(|_| unavailable())?;
        if self.config.is_secret(&clean) || self.config.is_secret(&with_slashes(inside)) {
            return Err(Error::Secret(path.into()));
        }
        read_text(&real).ok_or_else(|| Error::NotText(path.into()))
    }

    /// Reads a file and resolves its links.
    pub fn content(&self, path: &str) -> Result<FileContent, Error> {
        let file = self.read(path)?;
        let editable = documents::place(self, path).is_some() && documents::faithful(&file);
        let FileText { text, hash } = file;
        let link_targets = if is_markdown(path) { self.link_targets(path, &links::analyze(&text).links) } else { BTreeMap::new() };
        Ok(FileContent { text, hash, link_targets, editable })
    }

    /// What a code file declares. It is read when asked: only its classes are kept.
    pub fn structure(&self, path: &str) -> Result<Structure, Error> {
        let text = self.read(path)?.text;
        let language = self.config.language(path).ok_or_else(|| Error::NoStructure(path.into()))?;
        let reader = structure::Reader::new(&self.config, |l| l == language)?;
        if !reader.supports(language) {
            return Err(Error::NoStructure(path.into()));
        }
        Ok(reader.structure(language, &text))
    }

    pub(crate) fn link_targets(&self, path: &str, links: &[(String, usize)]) -> BTreeMap<String, LinkTarget> {
        let resolve = |e: &str| {
            let d = link_target(e)?;
            Some(match paths::join(paths::folder(path), &d) {
                Some(r) => LinkTarget { status: self.status(&r), path: r },
                None => LinkTarget { path: d, status: TargetStatus::Outside },
            })
        };
        links.iter().filter_map(|(e, _)| Some((percent_decode(e), resolve(e)?))).collect()
    }

    /// Folders with many similar files, to show them as one.
    pub fn groups(&self) -> Vec<FileGroup> {
        let mut counts: BTreeMap<(&str, &str, &str), usize> = BTreeMap::new();
        for a in self.files.values() {
            *counts.entry((paths::folder(&a.path), &a.kind, extension(&a.path).unwrap_or(""))).or_default() += 1;
        }
        counts
            .into_iter()
            .filter(|(_, n)| *n > self.config.group_above)
            .map(|((c, t, e), count)| FileGroup { folder: c.into(), kind: t.into(), extension: e.into(), count })
            .collect()
    }

    /// What is at this path of the project?
    pub(crate) fn status(&self, path: &str) -> TargetStatus {
        if self.files.contains_key(path) || self.folders.contains(path) {
            TargetStatus::Exists
        } else if self.config.is_secret(path) {
            TargetStatus::Hidden
        } else if self.root.join(path).symlink_metadata().is_ok() {
            // It exists, even if Git ignores it.
            TargetStatus::Exists
        } else {
            TargetStatus::Missing
        }
    }

    /// Goes through a folder without looking at anything outside the project nor at what its settings leave out.
    pub(crate) fn walker(&self, folder: &Path) -> ignore::WalkBuilder {
        let mut walker = ignore::WalkBuilder::new(folder);
        // `parents` and `git_global` would look at files outside the project.
        walker.hidden(false).parents(false).git_global(false).require_git(false).follow_links(false);
        walker.overrides(self.left_out());
        walker
    }

    fn left_out(&self) -> ignore::overrides::Override {
        let mut outside = ignore::overrides::OverrideBuilder::new(&self.root);
        for p in &self.config.ignored {
            // One that isn't understood was already said when reading the settings.
            let _ = outside.add(&format!("!{p}"));
        }
        outside.build().unwrap_or_else(|_| ignore::overrides::Override::empty())
    }

    /// Do its settings leave out this folder?
    pub(crate) fn is_left_out(&self, folder: &str) -> bool {
        let rules = self.left_out();
        paths::ancestry(folder).iter().any(|f| !f.is_empty() && rules.matched(self.root.join(f), true).is_ignore())
    }

    fn scan(&mut self) {
        let mut walker = self.walker(&self.root);
        walker.filter_entry(|e| e.file_name() != ".git");
        let mut entries: Vec<_> = walker.build().flatten().filter(|e| e.depth() > 0).collect();
        // Kept in its own branch, the others ignore it: it is still part of the project.
        let apart = self.root.join(places::FOLDER);
        if apart.join(".git").is_file() && !self.is_left_out(places::FOLDER) && !entries.iter().any(|e| e.path() == apart) {
            let mut walker = self.walker(&apart);
            walker.filter_entry(|e| e.file_name() != ".git");
            entries.extend(walker.build().flatten());
        }
        for e in entries {
            let Ok(r) = e.path().strip_prefix(&self.root) else { continue };
            let path = with_slashes(r);
            if e.file_type().is_some_and(|t| t.is_dir()) {
                self.folders.insert(path);
            } else {
                self.add(path, false);
            }
        }
        // An agent reads these files even if Git ignores them.
        for c in self.folders.clone() {
            for path in claude::candidates(self.root(), &c) {
                if !self.files.contains_key(&path) {
                    self.add(path, true);
                }
            }
        }
    }

    fn add(&mut self, path: String, ignored_by_git: bool) {
        let full = self.root.join(&path);
        let Ok(meta) = full.symlink_metadata() else { return };
        let mut points_to = None;
        if meta.is_symlink() {
            // A symlink only counts if it leads to a file in this same project.
            let Some(real) = full.canonicalize().ok().filter(|r| r.is_file()) else { return };
            let Ok(r) = real.strip_prefix(&self.root) else { return };
            let target = with_slashes(r);
            if self.config.is_secret(&target) {
                self.hidden_files += 1;
                return;
            }
            points_to = Some(target);
        } else if !meta.is_file() {
            return;
        }
        if self.config.is_secret(&path) {
            self.hidden_files += 1;
            return;
        }
        for c in paths::ancestry(paths::folder(&path)) {
            self.folders.insert(c);
        }
        let (kind, reason) = self.config.classify(&path);
        let file = ProjectFile {
            kind,
            reason,
            language: self.config.language(&path).map(String::from),
            size: meta.len(),
            modified: modified(&meta),
            points_to,
            ignored_by_git,
            path: path.clone(),
        };
        self.files.insert(path, file);
    }

    /// Reads the classes on several threads: it is the slowest part of opening a project.
    fn read_classes(&mut self, cache: &ClassCache) -> Result<(), Error> {
        let used: BTreeSet<&str> = self.files.values().filter_map(|a| a.language.as_deref()).collect();
        let reader = structure::Reader::new(&self.config, |l| used.contains(l))?;
        let mut classes: BTreeMap<String, Vec<Class>> = BTreeMap::new();
        let mut code: Vec<(&str, &str)> = vec![];
        for a in self.files.values().filter(|a| a.points_to.is_none() && a.size <= MAX_CLASSES) {
            let Some(l) = a.language.as_deref().filter(|l| reader.supports(l)) else { continue };
            match cache.0.get(&a.path) {
                Some((size, modified, k)) if (*size, *modified) == (a.size, a.modified) => {
                    classes.insert(a.path.clone(), k.clone());
                }
                _ => code.push((&a.path, l)),
            }
        }
        // One file at a time: with equal parts, a thread could be left with all the big ones.
        let next = AtomicUsize::new(0);
        let work = || {
            let mut done = vec![];
            while let Some((path, l)) = code.get(next.fetch_add(1, Ordering::Relaxed)) {
                if let Ok(file) = self.read(path) {
                    done.push((path.to_string(), reader.classes(l, &file.text)));
                }
            }
            done
        };
        let threads = std::thread::available_parallelism().map_or(1, |n| n.get()).min(code.len());
        classes.extend(std::thread::scope(|s| {
            let tasks: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            tasks.into_iter().flat_map(|t| t.join().unwrap_or_default()).collect::<Vec<_>>()
        }));
        classes.retain(|_, c| !c.is_empty());
        self.classes = classes;
        Ok(())
    }

    fn connect(&mut self) {
        let mut c = BTreeSet::new();
        self.connect_texts(&mut c);
        self.connect_tests(&mut c);
        self.connect_classes(&mut c);
        // Two mentions of the same thing in one file count once, with the first line.
        let mut seen = BTreeSet::new();
        c.retain(|x| seen.insert((x.from.clone(), x.to.clone(), x.kind)));
        // If it already imports it, there is no need to say it also mentions it.
        let imports: BTreeSet<_> = c.iter().filter(|x| x.kind == ConnectionKind::Imports).map(|x| (x.from.clone(), x.to.clone())).collect();
        c.retain(|x| x.kind != ConnectionKind::Mentions || !imports.contains(&(x.from.clone(), x.to.clone())));
        self.connections = c.into_iter().collect();
    }

    fn connect_texts(&self, c: &mut BTreeSet<Connection>) {
        let importers = claude::importers(self);
        for a in self.files.values().filter(|a| a.points_to.is_none() && is_markdown(&a.path)) {
            let Ok(l) = self.read(&a.path) else { continue };
            let analysis = links::analyze(&l.text);
            let folder = paths::folder(&a.path);
            let mut put = |target: String, kind, line, status| {
                if target != a.path {
                    c.insert(Connection { from: a.path.clone(), to: target, kind, line: Some(line), status });
                }
            };
            for (target, line) in &analysis.links {
                let Some(d) = link_target(target) else { continue };
                match paths::join(folder, &d) {
                    Some(r) => put(r.clone(), ConnectionKind::Mentions, *line, self.status(&r)),
                    None => put(d, ConnectionKind::Mentions, *line, TargetStatus::Outside),
                }
            }
            for (text, line) in &analysis.paths {
                // It may be written from the file's folder or from the root.
                let found = [folder, ""]
                    .iter()
                    .filter_map(|b| paths::join(b, text))
                    .find(|r| !r.is_empty() && (self.files.contains_key(r) || self.folders.contains(r)));
                if let Some(r) = found {
                    put(r, ConnectionKind::Mentions, *line, TargetStatus::Exists);
                }
            }
            if importers.contains(&a.path) {
                for (text, line) in &analysis.imports {
                    let (r, status) = self.import_target(folder, text);
                    put(r, ConnectionKind::Imports, *line, status);
                }
            }
        }
    }

    /// In an import, `~/` and `/` belong to the computer, not to the project.
    pub(crate) fn import_target(&self, folder: &str, text: &str) -> (String, TargetStatus) {
        if text.starts_with("~/") {
            return (text.into(), TargetStatus::Outside);
        }
        if text.starts_with('/') {
            return match Path::new(text).strip_prefix(&self.root) {
                Ok(r) => (with_slashes(r), self.status(&with_slashes(r))),
                Err(_) => (text.into(), TargetStatus::Outside),
            };
        }
        match paths::join(folder, text) {
            Some(r) => (r.clone(), self.status(&r)),
            None => (text.into(), TargetStatus::Outside),
        }
    }

    fn connect_tests(&self, c: &mut BTreeSet<Connection>) {
        let mut by_name: BTreeMap<(&str, &str), Vec<&str>> = BTreeMap::new();
        for a in self.files.values().filter(|a| a.kind != "prueba") {
            if let Some(l) = &a.language {
                by_name.entry((family(self, l), stem(&a.path))).or_default().push(&a.path);
            }
        }
        for a in self.files.values().filter(|a| a.kind == "prueba") {
            let Some(l) = a.language.as_deref() else { continue };
            let name = stem(&a.path);
            let tested = self.config.languages[l].tests.iter().find_map(|p| {
                let (before, later) = p.split_once("{}")?;
                let n = name.strip_prefix(before)?.strip_suffix(later)?;
                by_name.get(&(family(self, l), n))
            });
            // If several share the name, do not guess which one it is.
            if let Some([only]) = tested.map(Vec::as_slice) {
                c.insert(Connection {
                    from: a.path.clone(),
                    to: only.to_string(),
                    kind: ConnectionKind::Tests,
                    line: None,
                    status: TargetStatus::Exists,
                });
            }
        }
    }

    fn connect_classes(&self, c: &mut BTreeSet<Connection>) {
        let mut place: BTreeMap<(&str, &str), BTreeSet<&str>> = BTreeMap::new();
        for (path, classes) in &self.classes {
            let m = family(self, self.files[path].language.as_deref().unwrap_or(""));
            for k in classes {
                place.entry((m, &k.name)).or_default().insert(path);
            }
        }
        for (path, classes) in &self.classes {
            let m = family(self, self.files[path].language.as_deref().unwrap_or(""));
            let mut put = |text: &str, kind, line| {
                for n in text.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|n| !n.is_empty()) {
                    let Some(d) = place.get(&(m, n)).filter(|d| d.len() == 1).and_then(|d| d.first()) else { continue };
                    if d != path {
                        c.insert(Connection {
                            from: path.clone(),
                            to: d.to_string(),
                            kind,
                            line: Some(line),
                            status: TargetStatus::Exists,
                        });
                    }
                }
            };
            for k in classes {
                for h in &k.inherits {
                    put(h, ConnectionKind::Inherits, k.line);
                }
                for t in k.fields.iter().filter_map(|c| c.type_name.as_ref()) {
                    put(t, ConnectionKind::Uses, k.line);
                }
            }
        }
    }
}

pub(crate) fn family<'a>(p: &'a Project, language: &str) -> &'a str {
    p.config.languages.get(language).map_or("", |l| l.family.as_ref().unwrap_or(&l.badge))
}

pub(crate) fn stem(path: &str) -> &str {
    let n = paths::name(path);
    n.rsplit_once('.').map_or(n, |(a, _)| a)
}

/// Milliseconds since 1970.
pub(crate) fn modified(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64)
}

pub(crate) fn with_slashes(p: &Path) -> String {
    p.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/")
}

/// `None` if the text is too large, binary or unreadable.
pub(crate) fn read_text(path: &Path) -> Option<FileText> {
    let mut data = vec![];
    let file = fs::File::open(path).ok()?;
    if !file.metadata().ok()?.is_file() {
        return None;
    }
    file.take(MAX_READ + 1).read_to_end(&mut data).ok()?;
    if data.len() as u64 > MAX_READ || data.contains(&0) {
        return None;
    }
    let hash = files::fingerprint(&data);
    Some(FileText { text: String::from_utf8_lossy(&data).into_owned(), hash })
}

/// Drops the anchor and escapes of a link. `None` for web pages and same-page anchors.
fn link_target(d: &str) -> Option<String> {
    let has_scheme =
        d.split_once(':').is_some_and(|(e, _)| e.len() > 1 && e.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)));
    if has_scheme || d.starts_with("//") {
        return None;
    }
    let d = d.split(['#', '?']).next().filter(|d| !d.is_empty())?;
    Some(percent_decode(d))
}

pub(crate) fn is_markdown(path: &str) -> bool {
    matches!(extension(path), Some("md" | "mdx" | "mdc" | "markdown"))
}

/// Turns `%20` and the like into their character.
pub(crate) fn percent_decode(d: &str) -> String {
    let (b, mut output, mut i) = (d.as_bytes(), vec![], 0);
    while i < b.len() {
        let pair = (b[i] == b'%').then(|| d.get(i + 1..i + 3)).flatten().and_then(|h| u8::from_str_radix(h, 16).ok());
        output.push(pair.unwrap_or(b[i]));
        i += if pair.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&output).into_owned()
}
