//! What a person writes about a project, like the changes they build with tests first or what they say about a spec. It is kept in
//! the project's own `.ai-orchestra/`, so that it reaches their other computers; without that folder, in the personal one.

use crate::files;
use crate::notebook::showcase;
use crate::places::FOLDER;
use crate::project::Project;
use crate::{runs, scripts, specs, work};
use serde::Serialize;
use serde::de::DeserializeOwned;
use std::fmt::Display;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

/// What the personal folder had and is now in the project. It stays there with this at the end of its name.
pub(crate) const MOVED: &str = "mudado";

/// Moves to a project what the personal folder has about it, from before it had where to keep it. Nothing is deleted, and what can't
/// move keeps working where it is.
pub fn bring_home(project: &Project, personal: &Path) {
    showcase::bring_home(personal, project);
    runs::bring_home(project, personal);
    work::bring_home(project, personal);
    // Reading them is enough.
    let _ = specs::comments(project, personal);
    let _ = scripts::view(project, personal);
}

/// A folder of the app inside a project. `None` if the project has none, or if it would lead somewhere else: another worktree
/// shares the one of its project, and what is said about its files is its own.
pub(crate) fn folder(root: &Path, name: &str) -> Option<PathBuf> {
    let to = root.join(FOLDER).join(name);
    (root.join(FOLDER).is_dir() && files::stays_inside(root, &to)).then_some(to)
}

/// Reads it, and says where it has to be written. What was in the personal folder moves to the project as soon as it has where.
/// If something can't be read, nothing is written over it.
pub(crate) fn load<T: Default + Serialize + DeserializeOwned, E>(
    mine: PathBuf,
    here: Option<PathBuf>,
    join: impl Fn(&mut T, T),
    fail: impl Fn(&Path, &dyn Display) -> E,
) -> Result<(PathBuf, T), E> {
    let read = |file: &Path| match fs::read_to_string(file) {
        Ok(text) => toml::from_str::<T>(&text).map(Some).map_err(|e| fail(file, &e.message())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(fail(file, &e)),
    };
    let before = read(&mine)?;
    let Some(here) = here else { return Ok((mine, before.unwrap_or_default())) };
    let mut all = read(&here)?.unwrap_or_default();
    if let Some(before) = before {
        join(&mut all, before);
        let written = toml::to_string(&all).map_err(io::Error::other).and_then(|text| write(&here, &text));
        if written.is_err() {
            // It can't be there: everything goes on as it was.
            let before = read(&mine)?.unwrap_or_default();
            return Ok((mine, before));
        }
        set_aside(&mine);
    }
    Ok((here, all))
}

pub(crate) fn write(file: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = file.parent().filter(|f| f.components().any(|c| c.as_os_str() == FOLDER)) {
        apart(folder)?;
    }
    files::replace(file, text)
}

/// The Git of the code doesn't see what this folder holds: it only travels with the rest of `.ai-orchestra/`.
pub(crate) fn apart(folder: &Path) -> io::Result<()> {
    fs::create_dir_all(folder)?;
    match files::create(&folder.join(".gitignore"), "*\n") {
        Err(e) if e.kind() != ErrorKind::AlreadyExists => Err(e),
        _ => Ok(()),
    }
}

/// It is already in the project. Nothing that a person wrote is deleted.
pub(crate) fn set_aside(path: &Path) {
    let mut name = path.as_os_str().to_owned();
    name.push(format!(".{MOVED}"));
    let _ = fs::rename(path, name);
}

/// Copies what isn't there yet.
pub(crate) fn copy_missing(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let (kind, to) = (e.file_type()?, to.join(e.file_name()));
        if kind.is_dir() {
            copy_missing(&e.path(), &to)?;
        } else if kind.is_file() && !to.exists() {
            fs::copy(e.path(), to)?;
        }
    }
    Ok(())
}
