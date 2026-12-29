//! What the app remembers about the user, in their personal folder. Never stored in a project:
//! what they write about one is in its own `.ai-orchestra/`.

use crate::claude::{OutsidePlace, Permissions};
use crate::files;
use crate::index::Zone;
use crate::model::Error;
use crate::notebook::{Notebooks, OfferedPiece};
use crate::places;
use crate::sync::SyncSettings;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use ts_rs::TS;

const MAX_RECENT: usize = 12;
const MAX_TASKS: usize = 500;

pub struct Personal {
    folder: PathBuf,
    pub state: PersonalState,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PersonalState {
    pub appearance: Appearance,
    /// The sections of the bar, as they were left. Empty until somebody changes one: `sections()` gives all of them.
    #[serde(deserialize_with = "known_sections")]
    sections: Vec<SectionChoice>,
    /// How two of them were turned off before the rest could be. Only read, for who comes from an earlier version.
    #[serde(skip_serializing)]
    hide_specs: bool,
    #[serde(skip_serializing)]
    hide_tests: bool,
    /// With several projects open, the user prefers to see only their initials.
    pub narrow_column: bool,
    /// The folders of the projects that are open in the window, in their order.
    pub open_projects: Vec<String>,
    /// The one of them on screen.
    pub current_project: Option<String>,
    pub permissions: GrantedPermissions,
    /// Projects whose notebook the user allowed to be written.
    pub notebooks: Vec<String>,
    /// Projects whose `.ai-orchestra/` the user keeps up to date with Git.
    pub sync: BTreeMap<String, SyncSettings>,
    /// Fingerprints of lines that looked like a secret and the user said they aren't.
    pub not_secrets: Vec<String>,
    /// Fingerprints of the index's tasks that came from an agent.
    pub agent_tasks: Vec<String>,
    /// Pieces that came with a later version and the user did not want.
    pub declined_pieces: Vec<String>,
    /// The ones that may come in through the browser, besides this computer.
    pub devices: Vec<Device>,
    /// The terminal that opens a folder in its own window, by its name. `None` until the person chooses.
    pub outside_terminal: Option<String>,
    /// The last one opened goes first.
    pub recent: Vec<RecentProject>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct Appearance {
    pub mode: ThemeMode,
    pub palette: Palette,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ThemeMode {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum Palette {
    #[default]
    Lagoon,
    Cobalt,
    Plum,
    Graphite,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Device {
    pub name: String,
    /// Whose it is, as Tailscale says.
    pub user: String,
    /// Fingerprint of its key. The key itself is only in the device.
    pub key: String,
    /// Milliseconds since 1970.
    pub added_at: u64,
}

/// A section of the bar. The proposals are not one: what waits for an answer is always at hand.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SectionId {
    Project,
    Notebook,
    Architecture,
    Specs,
    Tests,
    Mockups,
    Scripts,
    Work,
}

impl SectionId {
    /// In the order they come at first.
    const ALL: [Self; 8] =
        [Self::Project, Self::Notebook, Self::Architecture, Self::Specs, Self::Tests, Self::Mockups, Self::Scripts, Self::Work];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SectionChoice {
    pub id: SectionId,
    pub shown: bool,
}

/// One of a later version is skipped: it must not take with it everything else that is remembered.
fn known_sections<'de, D: serde::Deserializer<'de>>(from: D) -> Result<Vec<SectionChoice>, D::Error> {
    let all = Vec::<toml::Value>::deserialize(from)?;
    Ok(all.into_iter().filter_map(|v| v.try_into().ok()).collect())
}

impl PersonalState {
    /// All of them, in the order the user wants. One that is new since they were saved goes last, and shown.
    pub fn sections(&self) -> Vec<SectionChoice> {
        let hidden =
            |id| self.sections.is_empty() && ((id == SectionId::Specs && self.hide_specs) || (id == SectionId::Tests && self.hide_tests));
        let mut all: Vec<SectionChoice> = vec![];
        for one in self.sections.iter().copied().chain(SectionId::ALL.map(|id| SectionChoice { id, shown: !hidden(id) })) {
            if !all.iter().any(|s| s.id == one.id) {
                // There must be somewhere to be.
                all.push(SectionChoice { shown: one.shown || one.id == SectionId::Project, ..one });
            }
        }
        all
    }

    pub fn set_sections(&mut self, sections: Vec<SectionChoice>) {
        self.sections = sections;
        self.sections = self.sections();
    }

    pub fn shows(&self, id: SectionId) -> bool {
        self.sections().iter().any(|s| s.id == id && s.shown)
    }
}

/// Places outside a project the user allowed to be read. Asked once.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GrantedPermissions {
    pub organization: bool,
    pub personal: bool,
    pub parent_folders: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RecentProject {
    pub path: String,
    pub name: String,
    pub files: usize,
    pub issues: usize,
    /// Milliseconds since 1970.
    pub opened_at: u64,
    /// Checked when shown; not stored.
    #[serde(skip_deserializing, default)]
    pub exists: bool,
}

/// How the user left a project's canvas.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct CanvasLayout {
    /// `None` if it was never arranged: the UI picks what to open.
    pub open_folders: Option<Vec<String>>,
    /// How far each tile was moved from its place.
    pub moved: BTreeMap<String, (f64, f64)>,
    /// Of a network, the last way in which it was seen: `plan` or `lanes`.
    pub look: Option<String>,
}

impl Personal {
    /// `~/.local/share/ai-orchestra`, or wherever the system says.
    pub fn default_folder() -> Option<PathBuf> {
        Some(places::personal(&data_folder()?))
    }

    pub fn open(folder: PathBuf) -> Self {
        let mut state: PersonalState = read(&folder.join("state.toml"));
        if state.sections.is_empty() && (state.hide_specs || state.hide_tests) {
            state.sections = state.sections();
        }
        Self { folder, state }
    }

    pub fn folder(&self) -> &Path {
        &self.folder
    }

    pub fn save(&self) -> Result<(), Error> {
        save(&self.folder.join("state.toml"), &self.state)
    }

    pub fn remember(&mut self, r: RecentProject) {
        self.state.recent.retain(|x| x.path != r.path);
        self.state.recent.insert(0, r);
        self.state.recent.truncate(MAX_RECENT);
    }

    /// It comes back with the window: nobody opened it now, so it keeps its place.
    pub fn refresh(&mut self, r: RecentProject) {
        if let Some(old) = self.state.recent.iter_mut().find(|x| x.path == r.path) {
            *old = RecentProject { opened_at: old.opened_at, ..r };
        }
    }

    pub fn recent(&self) -> Vec<RecentProject> {
        self.state.recent.iter().map(|r| RecentProject { exists: Path::new(&r.path).is_dir(), ..r.clone() }).collect()
    }

    pub fn set_permission(&mut self, place: OutsidePlace, allowed: bool) {
        let p = &mut self.state.permissions;
        match place {
            OutsidePlace::Organization => p.organization = allowed,
            OutsidePlace::Personal => p.personal = allowed,
            OutsidePlace::ParentFolders => p.parent_folders = allowed,
        }
    }

    /// The permissions, resolved to this computer's locations.
    pub fn permissions(&self) -> Permissions {
        let p = self.state.permissions;
        Permissions {
            personal: home().filter(|_| p.personal).map(|c| c.join(".claude")),
            organization: p.organization.then(|| "/etc/claude-code/CLAUDE.md".into()),
            parent_folders: p.parent_folders,
        }
    }

    pub fn notebooks(&self, root: &Path) -> Notebooks {
        Notebooks::open(self.folder.clone(), Some(root)).with_approval(self.approved(root))
    }

    /// The pieces to offer: the ones missing in the notebook that the user has not declined.
    pub fn offered(&self, notebooks: &Notebooks) -> Vec<OfferedPiece> {
        notebooks.missing_pieces().into_iter().filter(|p| !self.state.declined_pieces.contains(&p.name)).collect()
    }

    pub fn decline(&mut self, names: Vec<String>) {
        self.state.declined_pieces.extend(names);
        self.state.declined_pieces.sort();
        self.state.declined_pieces.dedup();
    }

    /// With a number after its name if there is another one called the same.
    pub fn add_device(&mut self, mut d: Device) {
        let name = d.name.clone();
        for n in 2.. {
            if !self.state.devices.iter().any(|x| x.name == d.name) {
                break;
            }
            d.name = format!("{name} {n}");
        }
        self.state.devices.push(d);
    }

    /// Whether there was one with that name.
    pub fn remove_device(&mut self, name: &str) -> bool {
        let before = self.state.devices.len();
        self.state.devices.retain(|d| d.name != name);
        self.state.devices.len() < before
    }

    pub fn approved(&self, root: &Path) -> bool {
        self.state.notebooks.iter().any(|n| Path::new(n) == root)
    }

    pub fn approve(&mut self, root: &Path) {
        if !self.approved(root) {
            self.state.notebooks.push(root.display().to_string());
        }
    }

    /// Does the user keep its `.ai-orchestra/` up to date with Git? Asking this doesn't use Git.
    pub fn synced(&self, root: &Path) -> bool {
        self.sync(root).is_some_and(|s| s.on)
    }

    /// `None` until it is turned on for the first time.
    pub fn sync(&self, root: &Path) -> Option<SyncSettings> {
        self.state.sync.get(&*root.to_string_lossy()).copied()
    }

    pub fn set_sync(&mut self, root: &Path, settings: SyncSettings) {
        self.state.sync.insert(root.display().to_string(), settings);
    }

    /// Remembers which tasks an agent proposed, the most recent ones.
    pub fn remember_tasks(&mut self, tasks: Vec<String>) {
        let list = &mut self.state.agent_tasks;
        list.extend(tasks);
        list.drain(..list.len().saturating_sub(MAX_TASKS));
    }

    /// Says which tasks came from an agent and nobody has changed since.
    pub fn mark_tasks(&self, zones: &mut [Zone]) {
        for z in zones {
            z.from_agent = self.state.agent_tasks.contains(&files::fingerprint(z.raw.as_bytes()));
        }
    }

    pub fn canvas(&self, root: &Path) -> CanvasLayout {
        read(&self.canvas_file(root))
    }

    pub fn save_canvas(&self, root: &Path, l: &CanvasLayout) -> Result<(), Error> {
        save(&self.canvas_file(root), l)
    }

    fn canvas_file(&self, root: &Path) -> PathBuf {
        let hash = files::fingerprint(root.as_os_str().as_encoded_bytes());
        self.folder.join("canvases").join(format!("{}.toml", &hash[..16]))
    }
}

pub fn home() -> Option<PathBuf> {
    // Windows calls it by another name.
    ["HOME", "USERPROFILE"].iter().find_map(|v| std::env::var_os(v).map(PathBuf::from).filter(|p| p.is_absolute()))
}

/// Where the system keeps what programs save for this user.
pub fn data_folder() -> Option<PathBuf> {
    let data = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).filter(|p| p.is_absolute());
    data.or_else(|| Some(home()?.join(".local/share")))
}

/// Starts from scratch if missing or damaged: these are conveniences, and permissions stay off.
fn read<T: DeserializeOwned + Default>(path: &Path) -> T {
    std::fs::read_to_string(path).ok().and_then(|t| toml::from_str(&t).ok()).unwrap_or_default()
}

fn save<T: Serialize>(path: &Path, value: &T) -> Result<(), Error> {
    let fail = |e: &dyn std::fmt::Display| Error::Save(format!("{}: {e}", path.display()));
    let text = toml::to_string(value).map_err(|e| fail(&e))?;
    files::replace(path, &text).map_err(|e| fail(&e))
}
