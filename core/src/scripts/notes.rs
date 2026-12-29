//! What a person says of a script: how they call it, what it does and what to be careful with. It lives in the `.ai-orchestra/`
//! of the project or, if there is none, in their personal folder. The script itself is never touched.

use super::view;
use crate::files;
use crate::kept;
use crate::language::say;
use crate::model::Error;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use ts_rs::TS;

const FOLDER: &str = "scripts";
/// Of what a person writes about one.
const MAX_ABOUT: usize = 2000;
const MAX_NAME: usize = 80;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct ScriptNote {
    /// How the person calls it. Empty if they didn't say.
    pub title: String,
    pub group: String,
    /// What it does, in their words.
    pub about: String,
    pub marks: Vec<ScriptMark>,
    /// In a network, the machines where it usually runs.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[ts(as = "Option<Vec<String>>", optional)]
    pub places: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ScriptMark {
    /// It may break or lose something.
    Careful,
    /// It doesn't finish by itself, like a server.
    StaysOpen,
    /// It runs the tests.
    Tests,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    /// For whoever opens the file in the personal folder: its name doesn't say it.
    #[serde(skip_serializing_if = "String::is_empty")]
    project: String,
    scripts: Vec<Stored>,
}

#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Stored {
    pub id: String,
    /// Where it comes from: its identifier alone doesn't say where the name starts.
    pub file: String,
    /// It isn't looked for: a person chose it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub chosen: bool,
    #[serde(flatten)]
    pub note: ScriptNote,
}

pub(super) fn all(p: &Project, personal: &Path) -> Result<Vec<Stored>, Error> {
    Ok(load(p, personal)?.1.scripts)
}

pub(super) fn travels(p: &Project) -> bool {
    kept::folder(p.root(), FOLDER).is_some()
}

/// Changes all that a person says of one. With nothing in it, it is as if they had said nothing.
pub fn note(p: &Project, personal: &Path, id: &str, note: ScriptNote) -> Result<(), Error> {
    let line = |t: &str| t.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut marks = note.marks;
    marks.sort();
    marks.dedup();
    let note = ScriptNote {
        title: line(&note.title),
        group: line(&note.group),
        about: note.about.replace("\r\n", "\n").trim().into(),
        marks,
        places: note.places,
    };
    if [&note.title, &note.group].iter().any(|t| t.chars().count() > MAX_NAME) || note.about.chars().count() > MAX_ABOUT {
        return Err(Error::Script(say!(
            "Es demasiado largo: caben {MAX_NAME} letras en el nombre y en el grupo, y {MAX_ABOUT} en lo que hace.",
            "It is too long: {MAX_NAME} characters fit in the name and in the group, and {MAX_ABOUT} in what it does."
        )));
    }
    let (file, mut saved) = load(p, personal)?;
    match saved.scripts.iter_mut().find(|s| s.id == id) {
        Some(s) => s.note = note,
        None => {
            let known = view(p, personal)?.scripts.into_iter().find(|s| s.id == id).ok_or_else(|| Error::Unavailable(id.into()))?;
            saved.scripts.push(Stored { id: id.into(), file: known.file, chosen: false, note });
        }
    }
    let careful = saved.scripts.iter().any(|s| s.id == id && s.note.marks.contains(&ScriptMark::Careful));
    saved.scripts.retain(|s| s.chosen || s.note != ScriptNote::default());
    save(&file, saved)?;
    if careful {
        super::reviewed::is_delicate(p, personal, id)?;
    }
    Ok(())
}

/// Adds a file that wasn't recognized. Returns how it is identified.
pub fn choose(p: &Project, personal: &Path, path: &str) -> Result<String, Error> {
    let known = p.files.get(path).ok_or_else(|| Error::Unavailable(path.into()))?;
    // A shortcut to another file of the project is that file.
    let path = known.points_to.as_deref().unwrap_or(path);
    if view(p, personal)?.scripts.iter().any(|s| s.id == path && !s.gone) {
        return Ok(path.into());
    }
    // It says so if it can't run.
    super::source(p, path)?;
    let (file, mut saved) = load(p, personal)?;
    match saved.scripts.iter_mut().find(|s| s.id == path) {
        Some(s) => s.chosen = true,
        None => saved.scripts.push(Stored { id: path.into(), file: path.into(), chosen: true, note: ScriptNote::default() }),
    }
    save(&file, saved)?;
    Ok(path.into())
}

/// All that was said of it, and that it was chosen. One that is looked for stays in the list.
pub fn forget(p: &Project, personal: &Path, id: &str) -> Result<(), Error> {
    let (file, mut saved) = load(p, personal)?;
    saved.scripts.retain(|s| s.id != id);
    save(&file, saved)
}

fn load(p: &Project, personal: &Path) -> Result<(PathBuf, Saved), Error> {
    let name = &files::fingerprint(p.root().as_os_str().as_encoded_bytes())[..16];
    let mine = personal.join(FOLDER).join(format!("{name}.toml"));
    let here = kept::folder(p.root(), FOLDER).map(|f| f.join("fichas.toml"));
    // What the project already says wins: it is what the other computers see.
    let join = |all: &mut Saved, more: Saved| {
        let new = more.scripts.into_iter().filter(|m| !all.scripts.iter().any(|s| s.id == m.id)).collect::<Vec<_>>();
        all.scripts.extend(new);
    };
    let (file, mut saved) = kept::load(mine.clone(), here, join, |file, e| {
        Error::Script(say!("No pude leer tus fichas, en {}: {e}", "Couldn't read what you say of the scripts, in {}: {e}", file.display()))
    })?;
    // In the project it would say where it is in this computer.
    saved.project = if file == mine { p.root().display().to_string() } else { String::new() };
    Ok((file, saved))
}

/// Always in the same order: two computers that change different ones don't collide.
fn save(file: &Path, mut saved: Saved) -> Result<(), Error> {
    saved.scripts.sort_by(|a, b| a.id.cmp(&b.id));
    let fail = |e: &dyn std::fmt::Display| Error::Script(say!("No pude guardar la ficha: {e}", "Couldn't save it: {e}"));
    let text = toml::to_string(&saved).map_err(|e| fail(&e))?;
    kept::write(file, &text).map_err(|e| fail(&e))
}
