//! A file that a person drops on the app. It is only read: the original is never touched, and nothing is written here.

use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::paths;
use crate::project::Project;
use serde::Serialize;
use std::path::Path;
use ts_rs::TS;

/// Much more than this is too much for a prompt.
const MAX_SIZE: u64 = 256 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ReceivedFile {
    pub name: String,
    /// Without the marks some systems add.
    pub text: String,
    /// The files of the project that are this one: same name and same content.
    pub paths: Vec<String>,
}

/// What the window says while files are dragged over it. A browser finds it out by itself.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DraggedFiles {
    Over {
        x: f64,
        y: f64,
    },
    Left,
    /// Whoever takes them asks for them.
    Dropped {
        x: f64,
        y: f64,
    },
}

/// `problems` says why the others are not here.
#[derive(Debug, Clone, Default, Serialize, TS)]
#[ts(export)]
pub struct DroppedFiles {
    pub files: Vec<ReceivedFile>,
    pub problems: Vec<String>,
}

/// Before reading it: by its name, whether it may hold secrets, and whether it is too big.
pub fn check(p: &Project, name: &str, size: u64) -> Result<(), Error> {
    if p.config.is_secret(name) {
        return Err(Error::Document(say!(
            "«{name}» puede tener secretos, así que no lo agrego.",
            "`{name}` may hold secrets, so it isn't added."
        )));
    }
    if size > MAX_SIZE {
        let max = MAX_SIZE / 1024;
        return Err(Error::Document(say!("«{name}» pasa de {max} KB. No lo agrego.", "`{name}` is over {max} KB. It isn't added.")));
    }
    Ok(())
}

pub fn receive(p: &Project, name: &str, content: &str) -> Result<ReceivedFile, Error> {
    check(p, name, content.len() as u64)?;
    if content.contains('\0') {
        return Err(Error::Document(say!("«{name}» no es un archivo de texto.", "`{name}` isn't a text file.")));
    }
    let text = content.strip_prefix('\u{feff}').unwrap_or(content).replace("\r\n", "\n").replace('\r', "\n");
    if text.trim().is_empty() {
        return Err(Error::Document(say!("«{name}» está vacío.", "`{name}` is empty.")));
    }
    let hash = files::fingerprint(content.as_bytes());
    let same = |path: &&String| p.read(path).is_ok_and(|f| f.hash == hash);
    let alike = p.files.values().filter(|f| f.points_to.is_none() && f.size == content.len() as u64 && paths::name(&f.path) == name);
    let paths = alike.map(|f| &f.path).filter(same).cloned().collect();
    Ok(ReceivedFile { name: name.into(), text, paths })
}

/// One that is in this computer. It is not opened if its name says that it may hold secrets, nor the one a symlink leads to.
pub fn read(p: &Project, path: &Path) -> Result<ReceivedFile, Error> {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let unreadable = |_| Error::Document(say!("No pude leer «{name}».", "Couldn't read `{name}`."));
    let real = path.canonicalize().map_err(unreadable)?;
    let about = real.metadata().map_err(unreadable)?;
    if about.is_dir() {
        return Err(Error::Document(say!("«{name}» es una carpeta. Suelta sus archivos.", "`{name}` is a folder. Drop its files.")));
    }
    check(p, &real.file_name().unwrap_or_default().to_string_lossy(), about.len())?;
    check(p, &name, about.len())?;
    let bytes = if about.is_file() { std::fs::read(&real).map_err(unreadable)? } else { vec![0] };
    // What is not text has a zero, or is made to have one.
    receive(p, &name, std::str::from_utf8(&bytes).unwrap_or("\0"))
}
