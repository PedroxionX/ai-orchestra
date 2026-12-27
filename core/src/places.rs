//! The app's folders: where they are, what they were called before, and how to move them with permission.

use crate::language::say;
use crate::model::Error;
use crate::notebook::Origin;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// The app's folder inside a project.
pub const FOLDER: &str = ".ai-orchestra";
/// Where to work, by task. It is the first thing `AGENTS.md` links to.
pub const INDEX: &str = ".ai-orchestra/INDICE.md";
/// How an agent uses and designs pieces.
pub const GUIDE: &str = ".ai-orchestra/cuaderno/CUADERNO.md";
/// Where an agent leaves its mockups, each one in its folder.
pub const MOCKUPS: &str = ".ai-orchestra/mockups";
/// Where an agent writes what it will propose. The Git of the code doesn't see it.
pub const DRAFTS: &str = ".ai-orchestra/borradores";
const OLD_FOLDER: &str = ".cuaderno";
/// The app's folder inside the user's data folder.
const PERSONAL: &str = "ai-orchestra";
const OLD_PERSONAL: &str = "cuaderno";
/// Inside a project, these live together in the notebook's folder.
const NOTEBOOK: [&str; 5] = ["piezas", "prompts", "propuestas", "vitrina", "usados"];

/// Where a project keeps what the app uses, from the project's root.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Place {
    pub notebook: &'static str,
    pub settings: &'static str,
}

const NOW: Place = Place { notebook: ".ai-orchestra/cuaderno", settings: ".ai-orchestra/ajustes.toml" };
const BEFORE: Place = Place { notebook: ".cuaderno", settings: ".cuaderno/ajustes.toml" };

/// The earlier folder keeps working, whole, until the user accepts moving it.
pub fn in_project(root: &Path) -> Place {
    if only_old(root, Origin::Project) { BEFORE } else { NOW }
}

/// Is this one of the notebook's own files? Its guide is not: it is a document like any other.
pub(crate) fn in_notebook(root: &Path, path: &str) -> bool {
    let rest = path.strip_prefix(in_project(root).notebook).and_then(|r| r.strip_prefix('/'));
    rest.and_then(|r| r.split_once('/')).is_some_and(|(folder, _)| NOTEBOOK.contains(&folder))
}

/// `data` is the folder where the system keeps what programs save.
pub fn personal(data: &Path) -> PathBuf {
    data.join(if only_old(data, Origin::Personal) { OLD_PERSONAL } else { PERSONAL })
}

/// Does this folder have one of the app's, with either name?
pub fn is_project(folder: &Path) -> bool {
    [FOLDER, OLD_FOLDER].iter().any(|f| folder.join(f).exists())
}

/// The new name and the earlier one.
fn names(whose: Origin) -> (&'static str, &'static str) {
    match whose {
        Origin::Personal => (PERSONAL, OLD_PERSONAL),
        Origin::Project => (FOLDER, OLD_FOLDER),
    }
}

fn only_old(base: &Path, whose: Origin) -> bool {
    let (new, old) = names(whose);
    has_anything(&base.join(old)) && !has_anything(&base.join(new))
}

fn has_anything(folder: &Path) -> bool {
    fs::read_dir(folder).is_ok_and(|mut d| d.next().is_some())
}

/// An earlier folder and where each of its files would go. Nothing moves until the user accepts it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Move {
    pub whose: Origin,
    /// The folder where both are: the earlier one and the new one.
    pub base: PathBuf,
    pub files: Vec<MovedFile>,
    /// Why it cannot be done. If both folders exist, `files` has what is not the same in the new one.
    pub blocked: Option<String>,
}

/// From `base`. An empty folder ends with `/`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MovedFile {
    pub from: String,
    pub to: String,
}

/// `None` if there is no earlier folder. `base` is the project's root or the user's data folder.
pub fn pending(whose: Origin, base: &Path) -> Option<Move> {
    let (new, old) = names(whose);
    if !has_anything(&base.join(old)) {
        return None;
    }
    let mut m = Move { whose, base: base.into(), files: vec![], blocked: None };
    match list(base, old) {
        Ok(files) => m.files = files.into_iter().map(|from| MovedFile { to: destination(whose, &from), from }).collect(),
        Err(why) => {
            m.blocked = Some(say!("{why} No moví nada: «{old}» sigue funcionando.", "{why} Nothing was moved: `{old}` keeps working."))
        }
    }
    if has_anything(&base.join(new)) {
        m.files.retain(|f| !same(base, f));
        m.blocked = Some(if m.files.is_empty() && m.blocked.is_none() {
            say!(
                "Existen «{old}» y «{new}». Uso la nueva, que ya tiene todo lo de la anterior. Puedes borrar «{old}».",
                "Both `{old}` and `{new}` exist. The new one is used, and it already has everything from the earlier one. You can delete `{old}`."
            )
        } else {
            say!(
                "Existen «{old}» y «{new}». Uso la nueva y no toqué ninguna. Junta tú lo que falte y borra la anterior.",
                "Both `{old}` and `{new}` exist. The new one is used and neither was touched. Bring together what is missing and delete the earlier one."
            )
        });
    }
    Some(m)
}

/// Why nothing can be written yet in the new folder: the project still uses the earlier one.
pub(crate) fn must_move_first(root: &Path) -> Option<String> {
    let waiting = !root.join(FOLDER).exists() && pending(Origin::Project, root).is_some();
    waiting.then(|| say!("Este proyecto todavía usa la carpeta con el nombre anterior. Primero múdala: la ventana lo ofrece al abrir el proyecto y, en la terminal, `ai-orchestra migrate`.", "This project still uses the folder with its earlier name. Move it first: the window offers it when you open the project and, in the terminal, `ai-orchestra migrate`."))
}

fn destination(whose: Origin, from: &str) -> String {
    let (new, _) = names(whose);
    let inner = from.split_once('/').map_or("", |(_, r)| r);
    let in_notebook = whose == Origin::Project && inner.split_once('/').is_some_and(|(first, _)| NOTEBOOK.contains(&first));
    if in_notebook { format!("{}/{inner}", NOW.notebook) } else { format!("{new}/{inner}") }
}

/// Every file inside, and the folders that have none. Shortcuts are not followed nor guessed.
fn list(base: &Path, folder: &str) -> Result<Vec<String>, String> {
    let shortcut = |path: &str| {
        Err(say!(
            "«{path}» es un acceso directo, y esos los tienes que mudar tú.",
            "`{path}` is a symlink, and you have to move those yourself."
        ))
    };
    if base.join(folder).is_symlink() {
        return shortcut(folder);
    }
    let unreadable = |e: io::Error| say!("No puedo leer «{folder}»: {e}.", "Can't read `{folder}`: {e}.");
    let mut entries = fs::read_dir(base.join(folder)).and_then(Iterator::collect::<io::Result<Vec<_>>>).map_err(unreadable)?;
    entries.sort_by_key(fs::DirEntry::file_name);
    let mut found = vec![];
    for e in entries {
        let name = e
            .file_name()
            .into_string()
            .map_err(|n| say!("No entiendo el nombre «{}».", "Can't understand the name `{}`.", n.to_string_lossy()))?;
        let path = format!("{folder}/{name}");
        let kind = e.file_type().map_err(unreadable)?;
        if kind.is_dir() {
            let inside = list(base, &path)?;
            found.extend(if inside.is_empty() { vec![format!("{path}/")] } else { inside });
        } else if kind.is_file() {
            found.push(path);
        } else {
            return shortcut(&path);
        }
    }
    Ok(found)
}

fn same(base: &Path, f: &MovedFile) -> bool {
    let (from, to) = (base.join(&f.from), base.join(&f.to));
    if f.from.ends_with('/') { to.is_dir() } else { fs::read(from).is_ok_and(|a| fs::read(to).is_ok_and(|b| a == b)) }
}

/// Moves what the user saw and accepted. The earlier folder is only deleted, file by file, after checking
/// that the new one is complete. What changed meanwhile stays there, and `pending` says so.
pub fn accept(seen: &Move) -> Result<(), Error> {
    let now = pending(seen.whose, &seen.base);
    if let Some(why) = now.as_ref().and_then(|m| m.blocked.clone()) {
        return Err(Error::Move(why));
    }
    if now.as_ref() != Some(seen) {
        return Err(Error::Move(say!(
            "La carpeta cambió mientras la revisabas. No moví nada: vuelve a verla.",
            "The folder changed while you were reviewing it. Nothing was moved: look at it again."
        )));
    }
    let (new, old) = names(seen.whose);
    let side = format!("{new}.nueva");
    let folder = seen.base.join(&side);
    let failed = |e: io::Error| {
        Error::Move(say!(
            "No pude mudar «{old}»: {e}. Todo sigue donde estaba.",
            "Couldn't move `{old}`: {e}. Everything is still where it was."
        ))
    };
    fs::create_dir(&folder).map_err(|e| match e.kind() {
        io::ErrorKind::AlreadyExists => Error::Move(say!(
            "Ya existe «{side}», de un intento anterior. Revísala, bórrala y prueba otra vez.",
            "`{side}` already exists, from an earlier attempt. Review it, delete it and try again."
        )),
        _ => failed(e),
    })?;
    // Until it has its final name it is only a copy.
    let aside: Vec<MovedFile> = seen.files.iter().map(|f| MovedFile { from: f.from.clone(), to: f.to.replacen(new, &side, 1) }).collect();
    let copied = copy(&seen.base, old, &side, &aside).and_then(|()| {
        let complete = aside.iter().all(|f| same(&seen.base, f)) && pending(seen.whose, &seen.base).as_ref() == Some(seen);
        if !complete {
            return Err(io::Error::other(say!("cambió mientras la copiaba", "it changed while it was being copied")));
        }
        // Only goes away if it is empty. Some systems do not rename over it.
        let _ = fs::remove_dir(seen.base.join(new));
        fs::rename(&folder, seen.base.join(new))
    });
    if let Err(e) = copied {
        let _ = fs::remove_dir_all(&folder);
        return Err(failed(e));
    }
    for f in seen.files.iter().filter(|f| !f.from.ends_with('/') && same(&seen.base, f)) {
        let _ = fs::remove_file(seen.base.join(&f.from));
    }
    remove_empty(&seen.base.join(old));
    Ok(())
}

/// With their dates, which say when something was used, and their permissions.
fn copy(base: &Path, old: &str, side: &str, files: &[MovedFile]) -> io::Result<()> {
    let mut folders = vec![(base.join(old), base.join(side))];
    for f in files {
        let (from, to) = (base.join(&f.from), base.join(&f.to));
        if f.from.ends_with('/') {
            fs::create_dir_all(&to)?;
            folders.push((from, to));
            continue;
        }
        if let (Some(a), Some(b)) = (from.parent(), to.parent()) {
            fs::create_dir_all(b)?;
            folders.push((a.into(), b.into()));
        }
        let mut source = fs::File::open(&from)?;
        let about = source.metadata()?;
        let mut target = fs::File::create_new(&to)?;
        io::copy(&mut source, &mut target)?;
        target.set_modified(about.modified()?)?;
        target.set_permissions(about.permissions())?;
        target.sync_all()?;
    }
    folders.iter().try_for_each(|(from, to)| fs::set_permissions(to, fs::metadata(from)?.permissions()))
}

/// Never deletes a file.
fn remove_empty(folder: &Path) {
    for e in fs::read_dir(folder).into_iter().flatten().flatten() {
        if e.file_type().is_ok_and(|t| t.is_dir()) {
            remove_empty(&e.path());
        }
    }
    let _ = fs::remove_dir(folder);
}
