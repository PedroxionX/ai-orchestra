//! The showcase: the mockups that agents deliver. The agent works in its own folder; what is kept is where it is, a copy of each
//! version, and what a person said about it. What a mockup can reach is also decided here, for the window and for the browser.

mod review;

pub use review::{MockupNote, MockupPoint, MockupReview, set_notes, set_review};

use super::store::{Notebooks, Origin, only_here};
use super::{FORMAT, name_from};
use crate::config::{Config, extension};
use crate::files;
use crate::kept;
use crate::language::say;
use crate::model::Error;
use crate::paths;
use crate::places;
use crate::project::{Project, percent_decode, read_text, with_slashes};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

const TRAY: &str = "vitrina";
/// How the copy of a version is called until it is complete.
pub(crate) const HALF_DONE: &str = ".nueva";
const HELPER: &str = include_str!("showcase.js");
/// What the app puts next to the files of a mockup.
const OURS: &str = ".vitrina";
const MAX_SIZE: u64 = 256 << 20;
/// How many files are read when something is delivered, to tell what would be missing.
const MAX_LOOKED: usize = 200;
/// Beyond this a version isn't copied: it is only seen while it is the last one.
const MAX_COPY: (u64, usize) = (64 << 20, 5000);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Settings {
    #[serde(rename = "formato")]
    format: i64,
    #[serde(rename = "entrega")]
    delivery: String,
    #[serde(rename = "tipos")]
    kinds: BTreeMap<String, ViewKind>,
    #[serde(rename = "presentar")]
    media: BTreeMap<String, String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ViewKind {
    #[serde(rename = "nombre")]
    _name: String,
    #[serde(rename = "extensiones")]
    extensions: Vec<String>,
    /// The page that knows how to draw it. Without one, the file is a page itself.
    #[serde(rename = "pagina")]
    page: Option<String>,
}

static SETTINGS: LazyLock<Settings> = LazyLock::new(|| {
    let s: Settings = toml::from_str(include_str!("../../../config/vitrina.toml")).expect("config/vitrina.toml is valid");
    assert_eq!(s.format, FORMAT);
    s
});

/// What a marked piece says at the end of its text.
pub(super) fn how_to_deliver() -> &'static str {
    &SETTINGS.delivery
}

fn kind_of(file: &str) -> Option<&'static ViewKind> {
    let ext = extension(file)?.to_lowercase();
    SETTINGS.kinds.values().find(|k| k.extensions.contains(&ext))
}

fn media_of(file: &str) -> &'static str {
    extension(file).and_then(|e| SETTINGS.media.get(&e.to_lowercase())).map_or("application/octet-stream", String::as_str)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum MockupState {
    Pending,
    /// A person asked for changes, and the agent hasn't delivered them yet.
    Waiting,
    Approved,
    /// From when they were only marked as seen.
    Reviewed,
    /// It stays in the library with its reason, and the agent's files stay where they are.
    Discarded,
}

/// The names people see in the files.
const STATES: [(&str, MockupState); 6] = [
    ("por_revisar", MockupState::Pending),
    ("en_correccion", MockupState::Waiting),
    ("aprobado", MockupState::Approved),
    ("revisado", MockupState::Reviewed),
    ("descartado", MockupState::Discarded),
    // Only read: it was the name of the same thing.
    ("quitado", MockupState::Discarded),
];

impl MockupState {
    fn written(self) -> String {
        STATES.iter().find(|(_, s)| *s == self).map_or("", |(n, _)| n).into()
    }

    fn read(text: &str) -> Self {
        STATES.iter().find(|(n, _)| *n == text).map_or(MockupState::Pending, |(_, s)| *s)
    }
}

/// What the command receives. Paths are as the agent wrote them.
#[derive(Debug, Clone, Copy)]
pub struct NewMockup<'a> {
    /// A folder with an `index.html`, or a single file.
    pub path: &'a Path,
    pub title: &'a str,
    pub about: &'a str,
    pub options: &'a [String],
    /// Files from other folders of the project that it also uses.
    pub with: &'a [PathBuf],
    /// What a person runs to see it outside.
    pub run: Option<&'a str>,
    pub author: &'a str,
    /// The version that a person asked to correct, and what was done about each point.
    pub corrects: Option<u32>,
    pub did: &'a [String],
}

/// How it is written. Paths go from the root of its project.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Delivery {
    #[serde(rename = "formato")]
    format: i64,
    #[serde(rename = "archivo")]
    file: String,
    /// Everything inside belongs to the mockup. Without one, only the file does.
    #[serde(rename = "carpeta", default, skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(rename = "ademas", default, skip_serializing_if = "Vec::is_empty")]
    with: Vec<String>,
    /// In the personal tray, the project it belongs to.
    #[serde(rename = "proyecto", default, skip_serializing_if = "Option::is_none")]
    project: Option<String>,
    #[serde(rename = "titulo", default)]
    title: String,
    #[serde(rename = "trata", default)]
    about: String,
    #[serde(rename = "opciones", default, skip_serializing_if = "Vec::is_empty")]
    options: Vec<String>,
    #[serde(rename = "por_fuera", default, skip_serializing_if = "Option::is_none")]
    run: Option<String>,
    #[serde(rename = "autor", default)]
    author: String,
    /// Milliseconds since 1970.
    #[serde(rename = "creada", default)]
    created: u64,
    #[serde(rename = "estado", default)]
    state: String,
    #[serde(rename = "aprobada", default, skip_serializing_if = "Option::is_none")]
    approved: Option<u32>,
    #[serde(rename = "por_que", default, skip_serializing_if = "Option::is_none")]
    why: Option<String>,
    /// From the first one to this one. Always one at least, once it is read.
    #[serde(rename = "versiones", default, skip_serializing_if = "Vec::is_empty")]
    versions: Vec<Version>,
}

impl Delivery {
    fn last(&self) -> &Version {
        self.versions.last().expect("there is always one")
    }

    fn last_mut(&mut self) -> &mut Version {
        self.versions.last_mut().expect("there is always one")
    }
}

/// What was delivered each time.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Version {
    #[serde(rename = "creada", default)]
    created: u64,
    #[serde(rename = "archivo")]
    file: String,
    #[serde(rename = "carpeta", default, skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(rename = "ademas", default, skip_serializing_if = "Vec::is_empty")]
    with: Vec<String>,
    /// Its files are also next to the note, as they were.
    #[serde(rename = "copia", default)]
    copied: bool,
    #[serde(rename = "comentarios", default, skip_serializing_if = "Vec::is_empty")]
    notes: Vec<review::Note>,
}

impl Version {
    /// Does this file of the project belong to the mockup?
    fn has(&self, path: &str) -> bool {
        path == self.file
            || self.with.iter().any(|w| w == path)
            || self.folder.as_ref().is_some_and(|f| !f.is_empty() && paths::inside(path, f))
    }
}

/// Where a delivery is written, and the project that has its files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    file: PathBuf,
    root: PathBuf,
    /// Which version is meant. Without one, the last.
    version: Option<u32>,
}

impl Place {
    /// Tells it apart from any other in this computer.
    pub fn key(&self) -> String {
        format!("{} {}", self.version.unwrap_or_default(), self.file.display())
    }

    /// One of its versions, from 1.
    pub fn at(&self, version: u32) -> Place {
        Place { version: Some(version), ..self.clone() }
    }

    fn read(&self) -> Option<Delivery> {
        let mut d: Delivery = toml::from_str(&read_text(&self.file).filter(|_| !self.file.is_symlink())?.text).ok()?;
        if d.versions.is_empty() {
            let (created, file, folder, with) = (d.created, d.file.clone(), d.folder.clone(), d.with.clone());
            d.versions.push(Version { created, file, folder, with, copied: false, notes: vec![] });
        }
        Some(d)
    }

    /// Where the copy of a version is, as if it were the root of the project.
    fn copy(&self, version: usize) -> PathBuf {
        self.file.with_extension("").join(version.to_string())
    }

    /// Where the files of a version are now. A copy is never a shortcut to somewhere else.
    fn base(&self, d: &Delivery, version: usize) -> Option<PathBuf> {
        let v = d.versions.get(version.checked_sub(1)?)?;
        let copy = self.copy(version);
        if v.copied
            && let (Ok(real), Ok(tray)) = (copy.canonicalize(), self.file.parent()?.canonicalize())
            && real == tray.join(self.file.file_stem()?).join(version.to_string())
        {
            return Some(real);
        }
        (version == d.versions.len()).then(|| self.root.clone())
    }
}

/// Why there is nothing to show.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum MockupProblem {
    /// No kind in the settings has that extension.
    UnknownKind,
    /// The file is no longer there.
    Missing,
    /// An earlier version of which there is no copy.
    NotKept,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Mockup {
    #[serde(skip)]
    pub place: Place,
    pub id: String,
    pub title: String,
    pub about: String,
    pub options: Vec<String>,
    pub author: String,
    /// Milliseconds since 1970.
    pub created_at: u64,
    pub state: MockupState,
    /// Which version was approved.
    pub approved: Option<u32>,
    /// Why it was discarded.
    pub why: String,
    /// From the first one to the last.
    pub versions: Vec<MockupVersion>,
    /// What a person copies for their agent: what to correct or, once approved, what to build.
    pub prompt: String,
    /// The name of its project or, if it is inside the open one, where it is.
    pub project: String,
    /// From the root of its project.
    pub file: String,
    /// What to open, from the address of the mockup. `None` if it can't be shown.
    pub page: Option<String>,
    pub problem: Option<MockupProblem>,
    pub run: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct MockupVersion {
    /// Each one has its own address.
    pub id: String,
    pub number: u32,
    /// Milliseconds since 1970.
    pub created_at: u64,
    pub page: Option<String>,
    pub problem: Option<MockupProblem>,
    /// What a person asked to change in it and, once there is another, what the agent did.
    pub notes: Vec<MockupNote>,
}

/// What was delivered, and what will not look right if it stays like that.
#[derive(Debug, Clone, PartialEq)]
pub struct Delivered {
    pub mockup: Mockup,
    pub again: bool,
    pub notes: Vec<String>,
    /// Where it should be, if the project has a folder for them and this one is somewhere else.
    pub belongs: Option<String>,
}

/// Leaves a note of where a mockup is, and a copy of how it is now. What the agent made isn't changed. Delivering it again is a
/// new version if a person already said something about it; if not, the agent was still getting it ready.
pub fn deliver(notebooks: &Notebooks, project: &Project, new: &NewMockup) -> Result<Delivered, Error> {
    let root = project.root();
    let path = inside(project, new.path)?;
    let real = root.join(&path);
    let (file, folder) = if real.is_dir() {
        if path.is_empty() || real.join(".git").exists() || places::is_project(&real) {
            return Err(Error::Proposal(say!(
                "«{}» es un proyecto entero, y todo lo que se entrega queda al alcance del mockup. Entrega solo su carpeta.",
                "`{}` is a whole project, and a mockup can reach everything that is delivered with it. Deliver only its folder.",
                new.path.display()
            )));
        }
        let index = format!("{path}/index.html");
        if !root.join(&index).is_file() {
            return Err(Error::Proposal(say!(
                "«{path}» no tiene `index.html`. Ponlo o entrega el archivo que se abre.",
                "`{path}` has no `index.html`. Add it, or deliver the file that opens."
            )));
        }
        (inside(project, &root.join(index))?, Some(path))
    } else {
        (path, None)
    };
    let mut with = vec![];
    for w in new.with {
        // From where the agent is or, as it is told when one is missing, from the root.
        let path = inside(project, w).or_else(|e| inside(project, &root.join(w)).map_err(|_| e))?;
        if !root.join(&path).is_file() {
            return Err(Error::Proposal(say!(
                "«{path}» es una carpeta. Con `--with` se nombra cada archivo.",
                "`{path}` is a folder. With `--with`, name each file."
            )));
        }
        with.push(path);
    }
    let run = new.run.map(line).filter(|r| !r.is_empty());
    if kind_of(&file).is_none() && run.is_none() {
        let known = SETTINGS.kinds.values().flat_map(|k| &k.extensions).map(|e| format!(".{e}")).collect::<Vec<_>>().join(", ");
        return Err(Error::Proposal(say!(
            "AI Orchestra no sabe mostrar «{file}»: solo {known}. Entrega una página que lo enseñe, o di cómo verlo por fuera con `--run \"orden\"`.",
            "AI Orchestra can't show `{file}`, only {known}. Deliver a page that shows it, or say how to see it outside with `--run \"command\"`."
        )));
    }
    let name = folder.clone().unwrap_or_else(|| file.rsplit_once('.').map_or(file.as_str(), |(n, _)| n).into());
    let created = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    let mut delivery = Delivery {
        format: FORMAT,
        title: line(new.title),
        about: line(new.about),
        options: new.options.iter().map(|o| line(o)).filter(|o| !o.is_empty()).collect(),
        run,
        author: line(new.author),
        created,
        state: MockupState::Pending.written(),
        approved: None,
        why: None,
        versions: vec![],
        project: None,
        with,
        folder,
        file,
    };
    let personal = notebooks.base(Origin::Personal).unwrap_or_default();
    let mine = |p: &Place| p.root == root && p.read().is_some_and(|d| d.file == delivery.file);
    // It was moved: with the same name, and nothing where it was.
    let base = |d: &Delivery| paths::name(d.folder.as_deref().unwrap_or(&d.file)).to_string();
    let moved = |p: &Place| p.root == root && p.read().is_some_and(|d| base(&d) == base(&delivery) && !root.join(&d.file).exists());
    let all = everywhere(&personal, project);
    let before = all.iter().find(|p| mine(p)).or_else(|| all.iter().find(|p| moved(p))).cloned();
    let again = before.is_some();
    match before.as_ref().and_then(Place::read) {
        Some(earlier) => follow(root, &mut delivery, earlier, new)?,
        None if new.corrects.is_some() => {
            return Err(Error::Proposal(say!(
                "Ese mockup no se ha entregado desde «{name}», así que no hay versión que corregir. Entrégalo desde la carpeta de la que partiste.",
                "That mockup hasn't been delivered from `{name}`, so there is no version to correct. Deliver it from the folder that you started from."
            )));
        }
        None => {}
    }
    if delivery.title.is_empty() {
        delivery.title = title_of(&root.join(&delivery.file)).unwrap_or_else(|| paths::name(&name).into());
    }
    let place = match before {
        Some(p) => p,
        None => free_place(notebooks, root, &personal, &name_from(&name))?,
    };
    let (file, folder, with) = (delivery.file.clone(), delivery.folder.clone(), delivery.with.clone());
    let mut version = Version { created, file, folder, with, copied: false, notes: vec![] };
    version.copied = keep_copy(&place, delivery.versions.len() + 1, &version);
    delivery.versions.push(version);
    delivery.project = place.file.starts_with(&personal).then(|| root.display().to_string());
    write(&place, &delivery)?;
    let notes = look(project, &delivery);
    let outside = root.join(places::FOLDER).is_dir() && !paths::inside(&delivery.file, places::MOCKUPS);
    let belongs = outside.then(|| format!("{}/{}", places::MOCKUPS, base(&delivery)));
    Ok(Delivered { mockup: view(project, place, delivery), again, notes, belongs })
}

/// What it takes from the one that was already there. What the agent doesn't say again stays as it was.
fn follow(root: &Path, now: &mut Delivery, mut earlier: Delivery, new: &NewMockup) -> Result<(), Error> {
    let last = earlier.versions.len() as u32;
    if let Some(n) = new.corrects.filter(|n| *n != last) {
        return Err(Error::Proposal(say!(
            "La última versión de «{}» es la {last}, no la {n}. Parte de esa.",
            "The last version of \"{}\" is {last}, not {n}. Start from that one.",
            earlier.title
        )));
    }
    if new.corrects.is_some() {
        review::answer(earlier.last_mut(), new.did)?;
    }
    let untouched = MockupState::read(&earlier.state) == MockupState::Pending && earlier.last().notes.is_empty();
    if new.corrects.is_none() && untouched {
        earlier.versions.pop();
    }
    now.versions = earlier.versions;
    for (now, before) in [(&mut now.title, earlier.title), (&mut now.about, earlier.about), (&mut now.author, earlier.author)] {
        if now.is_empty() {
            *now = before;
        }
    }
    if now.options.is_empty() {
        now.options = earlier.options;
    }
    if now.with.is_empty() {
        now.with = earlier.with.into_iter().filter(|w| root.join(w).is_file()).collect();
    }
    now.run = now.run.take().or(earlier.run);
    Ok(())
}

/// Leaves the files of a version next to its note, as they are now. `false` if it couldn't: then it is only seen while it is the
/// last one, from where the agent has it.
fn keep_copy(place: &Place, number: usize, v: &Version) -> bool {
    let to = place.copy(number);
    let Some(own) = to.parent() else { return false };
    // Never through a shortcut.
    if own.is_symlink() || to.is_symlink() {
        return false;
    }
    let fresh = own.join(format!("{number}{HALF_DONE}"));
    let clean = |folder: &Path| if folder.is_dir() && !folder.is_symlink() { fs::remove_dir_all(folder).is_ok() } else { !folder.exists() };
    let done = clean(&fresh) && copy_files(place, v, &fresh).is_some() && clean(&to) && fs::rename(&fresh, &to).is_ok();
    if !done {
        clean(&fresh);
    }
    done
}

fn copy_files(place: &Place, v: &Version, to: &Path) -> Option<()> {
    let config = config_of(&place.root);
    let mut files = BTreeSet::from([v.file.clone()]);
    files.extend(v.with.iter().cloned());
    if let Some(folder) = &v.folder {
        for e in ignore::WalkBuilder::new(place.root.join(folder)).standard_filters(false).build().flatten() {
            if e.file_type().is_some_and(|t| !t.is_dir()) {
                files.insert(with_slashes(e.path().strip_prefix(&place.root).ok()?));
            }
            if files.len() > MAX_COPY.1 {
                return None;
            }
        }
    }
    let mut left = MAX_COPY.0;
    for path in files {
        // The same that could be seen, and nothing else.
        let Some(real) = reach(&place.root, &config, v, &path) else { continue };
        left = left.checked_sub(fs::metadata(&real).ok()?.len())?;
        let copy = to.join(&path);
        fs::create_dir_all(copy.parent()?).ok()?;
        fs::write(&copy, fs::read(&real).ok()?).ok()?;
    }
    to.join(&v.file).is_file().then_some(())
}

/// Where a file of a version really is, only if it belongs to it.
fn reach(base: &Path, config: &Config, v: &Version, path: &str) -> Option<PathBuf> {
    // The way there can't be a shortcut to something else either.
    let real = base.join(path).canonicalize().ok()?;
    let inside = with_slashes(real.strip_prefix(base).ok()?);
    let allowed = |p: &str| v.has(p) && !config.is_secret(p) && !p.split('/').any(|part| part == ".git");
    (allowed(path) && allowed(&inside) && real.is_file()).then_some(real)
}

/// Where an agent finds a version: where it works or, if it is an earlier one or that is gone, its copy.
fn folder_of(place: &Place, d: &Delivery, version: usize) -> String {
    let v = &d.versions[version - 1];
    let path = v.folder.as_deref().unwrap_or(&v.file);
    let there = version == d.versions.len() && place.root.join(&v.file).is_file();
    let copy = place.copy(version).join(path);
    if there || !v.copied {
        return path.into();
    }
    copy.strip_prefix(&place.root).map_or_else(|_| copy.display().to_string(), with_slashes)
}

/// The ones of this project and of any other inside its folder. The most recent goes first.
pub fn list(personal: &Path, project: &Project) -> Vec<Mockup> {
    let mut list: Vec<Mockup> = everywhere(personal, project).into_iter().filter_map(|p| p.read().map(|d| view(project, p, d))).collect();
    list.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| a.id.cmp(&b.id)));
    list
}

/// The ones delivered before the project had where to keep them go with it, with their versions and what was said about them.
/// One that can't stays where it was.
pub(crate) fn bring_home(personal: &Path, project: &Project) {
    for old in everywhere(personal, project) {
        let apart = !old.file.starts_with(personal) || !places::is_project(&old.root) || crate::sync::is_shared(&old.root);
        let (false, Some(tray), Some(mut d), Some(name)) = (apart, tray_of(&old.root), old.read(), old.file.file_stem()) else { continue };
        let Ok(new) = free_in(&tray, &old.root, &name.to_string_lossy()) else { continue };
        d.project = None;
        let (from, to) = (old.file.with_extension(""), new.file.with_extension(""));
        let done = (!from.is_dir() || kept::copy_missing(&from, &to).is_ok()) && write(&new, &d).is_ok();
        if done {
            kept::set_aside(&old.file);
        } else {
            // Only what was just made here.
            let _ = fs::remove_file(&new.file);
        }
    }
}

/// How many of those are still to be reviewed.
pub fn waiting(personal: &Path, project: &Project) -> usize {
    let pending = |d: Delivery| MockupState::read(&d.state) == MockupState::Pending;
    everywhere(personal, project).iter().filter(|p| p.read().is_some_and(pending)).count()
}

/// Where mockups are noted down, from the project's root, to know when a new one arrives.
pub(crate) fn trays(project: &Project) -> Vec<String> {
    roots(project).iter().filter_map(|r| Some(with_slashes(tray_of(r)?.strip_prefix(project.root()).ok()?))).collect()
}

/// Headers, by name.
pub type Rules = Vec<(&'static str, String)>;

/// One file of a mockup, ready for the browser.
#[derive(Debug, Clone, PartialEq)]
pub struct Served {
    pub bytes: Vec<u8>,
    pub media: String,
}

/// Only what was delivered exists. `path` is as it comes in an address, from the root of the project.
pub fn serve(place: &Place, path: &str) -> Option<Served> {
    let delivery = place.read()?;
    let number = place.version.map_or(delivery.versions.len(), |n| n as usize);
    let version = delivery.versions.get(number.checked_sub(1)?)?;
    let path = percent_decode(path);
    let text = |bytes: String, media: &str| Some(Served { bytes: bytes.into_bytes(), media: format!("{media}; charset=utf-8") });
    if let Some(ours) = path.strip_prefix(OURS).and_then(|p| p.strip_prefix('/')) {
        return match (ours, kind_of(&version.file).and_then(|k| k.page.as_ref())) {
            ("helper.js", _) => text(HELPER.into(), "text/javascript"),
            ("page.html", Some(page)) => {
                text(with_helper(&page.replace("{{archivo}}", &format!("../{}", percent_encode(&version.file))), 1), "text/html")
            }
            _ => None,
        };
    }
    let path = if path.ends_with('/') { format!("{path}index.html") } else { path };
    let path = paths::join("", &path)?;
    let real = reach(&place.base(&delivery, number)?, &config_of(&place.root), version, &path)?;
    let mut bytes = vec![];
    let file = fs::File::open(&real).ok().filter(|f| f.metadata().is_ok_and(|m| m.is_file() && m.len() <= MAX_SIZE))?;
    file.take(MAX_SIZE).read_to_end(&mut bytes).ok()?;
    let media = media_of(&path);
    match String::from_utf8(bytes) {
        Ok(page) if media == "text/html" => text(with_helper(&adjusted(&page), path.matches('/').count()), media),
        Ok(t) if media.starts_with("text/") => text(t, media),
        Ok(t) => Some(Served { bytes: t.into_bytes(), media: media.into() }),
        // In another encoding, which the page itself says.
        Err(e) => Some(Served { bytes: e.into_bytes(), media: media.into() }),
    }
}

/// What the browser is told with each file, so a mockup stays apart: it has no identity, so it isn't the app nor sees what
/// the app keeps, and it only reaches its own address. `base` is that address, and ends with `/`.
pub fn rules(base: &str) -> Rules {
    let own = |more: &str| format!("{base} {more}");
    let policy = [
        "sandbox allow-scripts allow-forms".into(),
        "default-src 'none'".into(),
        format!("script-src {}", own("'unsafe-inline' 'unsafe-eval' data: blob:")),
        format!("style-src {}", own("'unsafe-inline' data: blob:")),
        format!("img-src {}", own("data: blob:")),
        format!("font-src {}", own("data: blob:")),
        format!("media-src {}", own("data: blob:")),
        format!("connect-src {}", own("data: blob:")),
        format!("worker-src {}", own("data: blob:")),
        format!("frame-src {base}"),
        format!("base-uri {base}"),
        "form-action 'none'".into(),
    ];
    vec![
        ("content-security-policy", policy.join("; ")),
        // The ways out that the policy doesn't cover, in the browsers that know it.
        ("connection-allowlist", "(response-origin)".into()),
        ("x-dns-prefetch-control", "off".into()),
        // Without an identity, its own fonts and modules are somebody else's.
        ("access-control-allow-origin", "*".into()),
        ("x-content-type-options", "nosniff".into()),
        ("referrer-policy", "no-referrer".into()),
        ("cache-control", "no-store".into()),
    ]
}

fn view(project: &Project, place: Place, d: Delivery) -> Mockup {
    let (page, problem) = page_of(Some(&place.root), &d.file);
    let id = place.file.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let version = |(i, v): (usize, &Version)| {
        let (page, problem) = page_of(place.base(&d, i + 1).as_deref(), &v.file);
        let notes = v.notes.iter().map(review::Note::view).collect();
        MockupVersion { id: format!("{id}/{}", i + 1), number: i as u32 + 1, created_at: v.created, page, problem, notes }
    };
    let versions = d.versions.iter().enumerate().map(version).collect();
    let prompt = review::prompt(&place, &d);
    let within = place.root.strip_prefix(project.root()).map(with_slashes).unwrap_or_default();
    Mockup {
        id,
        versions,
        prompt,
        approved: d.approved,
        why: d.why.unwrap_or_default(),
        project: if within.is_empty() { project.name() } else { within },
        state: MockupState::read(&d.state),
        title: d.title,
        about: d.about,
        options: d.options,
        author: d.author,
        created_at: d.created,
        file: d.file,
        run: d.run,
        page,
        problem,
        place,
    }
}

/// What to open of a file, or why there is nothing. `base` is where its files are, if there are any.
fn page_of(base: Option<&Path>, file: &str) -> (Option<String>, Option<MockupProblem>) {
    match (base.map(|b| b.join(file).is_file()), kind_of(file)) {
        (None, _) => (None, Some(MockupProblem::NotKept)),
        (Some(false), _) => (None, Some(MockupProblem::Missing)),
        (Some(true), None) => (None, Some(MockupProblem::UnknownKind)),
        (Some(true), Some(k)) => (Some(if k.page.is_some() { format!("{OURS}/page.html") } else { percent_encode(file) }), None),
    }
}

/// The path from the root of the project, following shortcuts.
fn inside(project: &Project, path: &Path) -> Result<String, Error> {
    let real = path.canonicalize().map_err(|_| Error::Proposal(say!("No encuentro «{}».", "There is nothing at `{}`.", path.display())))?;
    let inside = real.strip_prefix(project.root()).map(with_slashes).map_err(|_| Error::Unavailable(path.display().to_string()))?;
    if project.config.is_secret(&inside) {
        return Err(Error::Secret(inside));
    }
    Ok(inside)
}

/// The open project and the others that are inside its folder.
fn roots(project: &Project) -> Vec<PathBuf> {
    let others = project.folders.iter().filter(|f| !f.is_empty()).map(|f| project.root().join(f)).filter(|f| places::is_project(f));
    std::iter::once(project.root().to_path_buf()).chain(others).collect()
}

/// `None` if it would lead out of the project.
fn tray_of(root: &Path) -> Option<PathBuf> {
    Some(root.join(places::in_project(root).notebook).join(TRAY)).filter(|t| files::stays_inside(root, t))
}

/// Never following shortcuts.
fn deliveries(tray: &Path) -> Vec<PathBuf> {
    let files = fs::read_dir(tray).into_iter().flatten().flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_file()));
    files.map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "toml")).collect()
}

/// What was delivered in the open project and in the ones inside its folder: in their trays and in the personal one.
fn everywhere(personal: &Path, project: &Project) -> Vec<Place> {
    let mut list = vec![];
    for root in roots(project) {
        let files = tray_of(&root).map(|t| deliveries(&t)).unwrap_or_default();
        list.extend(files.into_iter().map(|file| Place { file, root: root.clone(), version: None }));
    }
    for file in deliveries(&personal.join(TRAY)) {
        let place = Place { file, root: PathBuf::new(), version: None };
        let Some(root) = place.read().and_then(|d| d.project).map(PathBuf::from) else { continue };
        // Where it really is: it could have become a shortcut to another place.
        if root.starts_with(project.root()) && root.canonicalize().is_ok_and(|r| r == root) {
            list.push(Place { root, ..place });
        }
    }
    list
}

/// In the project's tray, if it has the app's folder; if not, in the personal one. Never over another.
fn free_place(notebooks: &Notebooks, root: &Path, personal: &Path, name: &str) -> Result<Place, Error> {
    let notebook = notebooks.base(Origin::Project).filter(|_| places::is_project(root));
    let folder = match notebook {
        // Another worktree shares the notebook of its project, but not its files: what it delivers is its own.
        Some(_) if crate::sync::is_shared(root) => personal.join(TRAY),
        Some(_) => tray_of(root).ok_or_else(|| Error::Unavailable(TRAY.into()))?,
        None => personal.join(TRAY),
    };
    free_in(&folder, root, name)
}

fn free_in(folder: &Path, root: &Path, name: &str) -> Result<Place, Error> {
    only_here(folder)?;
    let names = std::iter::once(name.to_string()).chain((2..).map(|n| format!("{name}-{n}")));
    for name in names {
        let file = folder.join(format!("{name}.toml"));
        match fs::File::create_new(&file) {
            Ok(_) => return Ok(Place { file, root: root.into(), version: None }),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
            Err(e) => return Err(save_error(e)),
        }
    }
    unreachable!("there is always a free number")
}

fn write(place: &Place, delivery: &Delivery) -> Result<(), Error> {
    let text = toml::to_string(delivery).map_err(|e| Error::Notebook(e.to_string()))?;
    files::replace(&place.file, &text).map_err(save_error)
}

fn save_error(e: std::io::Error) -> Error {
    Error::Proposal(say!("No pude anotar el mockup: {e}", "Couldn't note down the mockup: {e}"))
}

fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A project adds its own secrets in its settings.
fn config_of(root: &Path) -> Config {
    let settings = read_text(&root.join(places::in_project(root).settings)).map(|s| s.text);
    let general = || Config::general().expect("the built-in configuration is valid");
    Config::with_settings(settings.as_deref()).map_or_else(|_| general(), |(c, _)| c)
}

fn title_of(file: &Path) -> Option<String> {
    let page = read_text(file)?.text;
    let from = page.find("<title>")? + "<title>".len();
    Some(line(page[from..].split('<').next()?)).filter(|t| !t.is_empty())
}

/// Everything but what an address can have as it is.
fn percent_encode(path: &str) -> String {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"/-_.~".contains(&b);
    path.bytes().map(|b| if plain(b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// The helper goes before anything else, but after the line that says that it is a modern page.
fn with_helper(page: &str, depth: usize) -> String {
    let start = page.len() - page.trim_start_matches('\u{feff}').trim_start().len();
    let doctype = page[start..].get(..9).is_some_and(|d| d.eq_ignore_ascii_case("<!doctype"));
    let at = if doctype { page[start..].find('>').map_or(start, |n| start + n + 1) } else { 0 };
    format!("{}<script src=\"{}{OURS}/helper.js\"></script>{}", &page[..at], "../".repeat(depth), &page[at..])
}

/// A page without an identity sees its own files as if they were somebody else's: it can show them, but not read their
/// pixels nor their errors, unless it asks for them this way. Early connections leave: browsers obey them even when
/// nothing else can go out, and they draw nothing.
fn adjusted(page: &str) -> String {
    let mut kept = String::with_capacity(page.len());
    let mut from = 0;
    for t in tags(page) {
        let shows = matches!(t.name.as_str(), "script" | "img" | "audio" | "video") || t.name == "link" && t.rel(&["stylesheet"]);
        if t.name == "link" && t.rel(&["preconnect", "dns-prefetch"]) {
            kept.push_str(&page[from..t.start]);
            from = t.end;
        } else if shows && t.get("crossorigin").is_none() {
            let name = t.start + 1 + t.name.len();
            kept.push_str(&page[from..name]);
            kept.push_str(" crossorigin");
            from = name;
        }
    }
    kept + &page[from..]
}

struct Tag<'a> {
    name: String,
    attributes: Vec<(String, &'a str)>,
    start: usize,
    end: usize,
}

impl Tag<'_> {
    fn get(&self, name: &str) -> Option<&str> {
        self.attributes.iter().find(|(n, _)| n == name).map(|(_, v)| *v)
    }

    fn rel(&self, any: &[&str]) -> bool {
        self.get("rel").is_some_and(|r| r.to_lowercase().split_whitespace().any(|w| any.contains(&w)))
    }
}

/// The opening tags of a page, without comments nor what is inside of its code.
fn tags(page: &str) -> impl Iterator<Item = Tag<'_>> {
    let mut at = 0;
    std::iter::from_fn(move || {
        loop {
            let start = at + page.get(at..)?.find('<')?;
            let rest = &page[start..];
            if rest.starts_with("<!--") {
                at = start + rest.find("-->").map_or(rest.len(), |n| n + 3);
                continue;
            }
            at = start + 1;
            let name: String = rest[1..].chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-').collect::<String>().to_lowercase();
            if name.is_empty() {
                continue;
            }
            let (attributes, length) = attributes(&rest[1 + name.len()..]);
            let end = start + 1 + name.len() + length;
            at = end;
            if name == "script" {
                let close = page[end..].to_ascii_lowercase().find("</script").unwrap_or(page.len() - end);
                at = end + close;
            }
            return Some(Tag { name, attributes, start, end });
        }
    })
}

/// What a tag says, and how long it is until its `>`, included.
fn attributes(text: &str) -> (Vec<(String, &str)>, usize) {
    let mut list = vec![];
    let mut at = 0;
    loop {
        let rest = &text[at..];
        let skipped = rest.len() - rest.trim_start_matches(|c: char| c.is_whitespace() || c == '/').len();
        at += skipped;
        let rest = &text[at..];
        if rest.is_empty() {
            return (list, at);
        }
        if rest.starts_with('>') {
            return (list, at + 1);
        }
        let first = rest.chars().next().map_or(0, char::len_utf8);
        let length = first + rest[first..].find(|c: char| c.is_whitespace() || "=/>".contains(c)).unwrap_or(rest.len() - first);
        let name = rest[..length].to_lowercase();
        at += length;
        let after = text[at..].trim_start();
        let Some(value) = after.strip_prefix('=').map(str::trim_start) else {
            list.push((name, ""));
            continue;
        };
        at = text.len() - value.len();
        let quote = value.chars().next().filter(|c| "\"'".contains(*c));
        let (value, length) = match quote {
            Some(q) => value[1..].find(q).map_or((&value[1..], value.len()), |n| (&value[1..1 + n], n + 2)),
            None => {
                let n = value.find(|c: char| c.is_whitespace() || c == '>').unwrap_or(value.len());
                (&value[..n], n)
            }
        };
        at += length;
        list.push((name, value));
    }
}

/// The addresses a style sheet asks for.
fn styles(css: &str) -> Vec<&str> {
    let clean = |t: &'_ str| -> usize { t.len() - t.trim_start_matches(['"', '\'', ' ']).len() };
    let urls = css.split("url(").skip(1).filter_map(|t| {
        let t = &t[clean(t)..];
        // Data can have parentheses, and it is not asked to anyone.
        (!t.starts_with("data:")).then(|| t.split([')', '"', '\'']).next())?
    });
    let imports = css.split("@import").skip(1).filter_map(|t| t.trim_start().strip_prefix(['"', '\''])?.split(['"', '\'']).next());
    urls.chain(imports).map(str::trim).collect()
}

fn asked(file: &str, text: &str) -> Vec<String> {
    if media_of(file) == "text/css" {
        return styles(text).into_iter().map(String::from).collect();
    }
    let mut list: Vec<String> = vec![];
    for t in tags(text) {
        let links = t.name == "link" && t.rel(&["stylesheet", "icon", "preload", "modulepreload"]);
        let shows = ["script", "img", "source", "video", "audio", "iframe", "embed", "track"].contains(&t.name.as_str());
        list.extend(links.then(|| t.get("href")).flatten().or_else(|| shows.then(|| t.get("src")).flatten()).map(String::from));
        list.extend(t.get("style").map(styles).unwrap_or_default().into_iter().map(String::from));
        if t.name == "style" {
            list.extend(styles(text[t.end..].split("</style").next().unwrap_or_default()).into_iter().map(String::from));
        }
    }
    list
}

/// Reads its pages and style sheets to say what they ask for and will not get.
fn look(project: &Project, d: &Delivery) -> Vec<String> {
    let root = project.root();
    let mut pages = BTreeSet::from([d.file.clone()]);
    if let Some(folder) = &d.folder {
        let walker = ignore::WalkBuilder::new(root.join(folder)).standard_filters(false).build();
        let files = walker.flatten().filter(|e| e.file_type().is_some_and(|t| t.is_file()));
        pages.extend(
            files.filter_map(|e| Some(with_slashes(e.path().strip_prefix(root).ok()?))).filter(|p| is_readable(p)).take(MAX_LOOKED),
        );
    }
    let mut notes = BTreeSet::new();
    for page in pages.iter().filter(|p| is_readable(p)) {
        let Some(text) = read_text(&root.join(page)) else { continue };
        for address in asked(page, &text.text) {
            notes.extend(missing(root, d, page, address.trim()));
        }
    }
    notes.into_iter().collect()
}

fn is_readable(file: &str) -> bool {
    ["text/html", "text/css"].contains(&media_of(file))
}

/// What to do about an address that will not be answered.
fn missing(root: &Path, d: &Delivery, page: &str, address: &str) -> Option<String> {
    let scheme = address.split_once(':').filter(|(s, _)| s.len() > 1 && s.chars().all(|c| c.is_ascii_alphanumeric())).map(|(s, _)| s);
    if address.starts_with("//") || matches!(scheme, Some("http" | "https")) {
        return Some(say!(
            "`{page}` pide `{address}` de internet, y ahí no se conecta. Ponlo dentro de la carpeta.",
            "`{page}` asks the internet for `{address}`, and it has no connection there. Put it inside the folder."
        ));
    }
    let clean = address.split(['#', '?']).next().unwrap_or_default();
    if scheme.is_some() || clean.is_empty() || clean.contains("${") {
        return None;
    }
    if clean.starts_with('/') {
        return Some(say!(
            "`{page}` pide `{address}` desde la raíz, y ahí no hay nada. Usa una dirección que empiece en su carpeta, como `./{}`.",
            "`{page}` asks for `{address}` from the root, and there is nothing there. Use an address from its own folder, like `./{}`.",
            clean.trim_start_matches('/')
        ));
    }
    let Some(path) = paths::join(paths::folder(page), &percent_decode(clean)) else {
        return Some(say!(
            "`{page}` pide `{address}`, que está fuera del proyecto. Pon una copia en su carpeta.",
            "`{page}` asks for `{address}`, which is outside the project. Put a copy in its folder."
        ));
    };
    if !root.join(&path).exists() {
        return Some(say!("`{page}` pide `{address}`, que no existe.", "`{page}` asks for `{address}`, which doesn't exist."));
    }
    (!d.last().has(&path)).then(|| {
        say!(
            "`{page}` pide `{address}`, que no se entregó. Agrega `--with {path}`.",
            "`{page}` asks for `{address}`, which wasn't delivered. Add `--with {path}`."
        )
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_is_ready_to_open_apart() {
        let page = "\u{feff}<!DOCTYPE html>\n<link rel=\"preconnect\" href=\"https://x\"><LINK href=y rel='dns-prefetch'>\n<link rel=stylesheet href=a.css><title>É</title><IMG src=a><img crossOrigin src=b><script>'<img src=c>'</script>";
        let clean = adjusted(page);
        assert_eq!(
            clean,
            "\u{feff}<!DOCTYPE html>\n\n<link crossorigin rel=stylesheet href=a.css><title>É</title><IMG crossorigin src=a><img crossOrigin src=b><script crossorigin>'<img src=c>'</script>"
        );
        assert!(with_helper(&clean, 2).starts_with("\u{feff}<!DOCTYPE html><script src=\"../../.vitrina/helper.js\"></script>\n"));
        assert_eq!(with_helper("<p>é", 0), "<script src=\".vitrina/helper.js\"></script><p>é");
        assert_eq!(with_helper("", 0), "<script src=\".vitrina/helper.js\"></script>");
    }

    #[test]
    fn finds_what_a_page_asks_for() {
        let page = r#"<!-- <img src="no.png"> --><link rel="stylesheet" href="a.css"/><link rel=canonical href=https://x/>
            <script>if (a < b) x = '<img src="no.png">'</script><script type=module src='b.js'></script><img alt="a > b" src=c.png>
            <style>@import "d.css"; p { background: url( "e.png" ) } q { background: url(data:image/svg+xml,(x)) }</style><p style="background:url('f.png')">"#;
        assert_eq!(asked("i.html", page), ["a.css", "b.js", "c.png", "e.png", "d.css", "f.png"]);
        assert_eq!(asked("i.html", "<img src=\"sin cerrar"), ["sin cerrar"]);
        assert_eq!(asked("i.html", "a < b <"), [""; 0]);
    }

    #[test]
    fn the_settings_can_be_read() {
        assert!(kind_of("A.HTML").is_some_and(|k| k.page.is_none()) && kind_of("a.png").is_some_and(|k| k.page.is_some()));
        assert!(kind_of("a.fig").is_none() && media_of("a.fig") == "application/octet-stream");
        for ext in SETTINGS.kinds.values().flat_map(|k| &k.extensions) {
            assert!(SETTINGS.media.contains_key(ext), "{ext} doesn't say what it is");
        }
    }
}
