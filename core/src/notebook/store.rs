//! Where pieces and prompts live: a personal notebook and one inside the project.

use super::assemble::{Library, Prompt, check_piece};
use super::piece::Piece;
use super::{Diagnostic, is_name};
use crate::files;
use crate::model::Error;
use serde::Serialize;
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

/// The notebook's folder inside a project.
pub const PROJECT_FOLDER: &str = ".cuaderno";
const MAX_SIZE: u64 = 1024 * 1024;

/// What a personal notebook starts with. They are written the first time something is saved in it.
const INITIAL_PIECES: [(&str, &str); 7] = [
    ("mockups", include_str!("../../../pieces/mockups.md")),
    ("limites", include_str!("../../../pieces/limites.md")),
    ("primer-mensaje", include_str!("../../../pieces/primer-mensaje.md")),
    ("entrega-por-partes", include_str!("../../../pieces/entrega-por-partes.md")),
    ("revision-visual", include_str!("../../../pieces/revision-visual.md")),
    ("forma-de-hablar", include_str!("../../../pieces/forma-de-hablar.md")),
    ("terminado-cuando", include_str!("../../../pieces/terminado-cuando.md")),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    Personal,
    Project,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Piece,
    Prompt,
}

impl Kind {
    fn folder(self) -> &'static str {
        match self {
            Kind::Piece => "piezas",
            Kind::Prompt => "prompts",
        }
    }
}

const USED: &str = "usados";

/// The text of a file, with what is needed to notice whether it changed.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Document {
    pub text: String,
    pub hash: String,
}

/// A piece or a prompt found in a notebook. If it is wrong, it says why instead.
#[derive(Debug, Clone)]
pub struct Stored<T> {
    pub name: String,
    pub origin: Origin,
    /// The project has another with the same name, and that one wins.
    pub overridden: bool,
    pub content: Result<T, Vec<Diagnostic>>,
}

/// Who would change if a piece changes.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Usage {
    pub kind: Kind,
    pub name: String,
    pub origin: Origin,
}

pub struct Notebooks {
    personal: PathBuf,
    project: Option<PathBuf>,
}

impl Notebooks {
    /// The project's is used if its folder exists; nothing is created here.
    pub fn open(personal: PathBuf, project_root: Option<&Path>) -> Self {
        Self { personal, project: project_root.map(|r| r.join(PROJECT_FOLDER)) }
    }

    pub fn pieces(&self) -> Vec<Stored<Piece>> {
        let mut list = self.stored(Kind::Piece, |name, text| Piece::parse(text)?.named(name));
        let library = library_of(&list);
        for s in &mut list {
            if let Ok(p) = &s.content {
                let errors = check_piece(p, &library);
                if !errors.is_empty() {
                    s.content = Err(errors);
                }
            }
        }
        list
    }

    pub fn library(&self) -> Library {
        library_of(&self.stored(Kind::Piece, |name, text| Piece::parse(text)?.named(name)))
    }

    pub fn prompts(&self) -> Vec<Stored<Prompt>> {
        self.stored(Kind::Prompt, |_, text| Prompt::parse(text))
    }

    /// Prompts and pieces that include this one directly.
    pub fn uses(&self, piece: &str) -> Vec<Usage> {
        let prompts = self.prompts().into_iter().filter(|s| s.content.as_ref().is_ok_and(|p| p.uses(piece)));
        let prompts = prompts.map(|s| Usage { kind: Kind::Prompt, name: s.name, origin: s.origin });
        let pieces = self.pieces().into_iter().filter(|s| s.content.as_ref().is_ok_and(|p| p.uses(piece)));
        prompts.chain(pieces.map(|s| Usage { kind: Kind::Piece, name: s.name, origin: s.origin })).collect()
    }

    pub fn read(&self, origin: Origin, kind: Kind, name: &str) -> Result<Document, Error> {
        let text = self.text(origin, kind, name).ok_or_else(|| Error::Unavailable(name.into()))??;
        Ok(Document { hash: files::fingerprint(text.as_bytes()), text })
    }

    /// Saves over the version that was read, whose fingerprint is `expected`; `None` to create.
    /// If it changed meanwhile, it is left alone.
    pub fn save(&self, origin: Origin, kind: Kind, name: &str, text: &str, expected: Option<&str>) -> Result<String, Error> {
        if !is_name(name) {
            return Err(Error::BadName(name.into()));
        }
        if origin == Origin::Personal && kind == Kind::Piece {
            self.seed()?;
        }
        let folder = self.writable(origin, kind.folder())?;
        let current = self.text(origin, kind, name).transpose()?.map(|t| files::fingerprint(t.as_bytes()));
        match (current.as_deref(), expected) {
            (Some(_), None) => return Err(Error::Exists(name.into())),
            (a, b) if a != b => return Err(Error::ChangedOutside(name.into())),
            _ => {}
        }
        files::replace(&folder.join(format!("{name}.md")), text).map_err(save_error)?;
        Ok(files::fingerprint(text.as_bytes()))
    }

    /// Keeps the exact text a prompt had when it was used. It never changes again.
    /// `when` comes from whoever knows the user's clock: `2026-12-22-1403`.
    pub fn mark_used(&self, origin: Origin, name: &str, when: &str) -> Result<String, Error> {
        if when.is_empty() || !when.chars().all(|c| c.is_ascii_digit() || c == '-') {
            return Err(Error::BadName(when.into()));
        }
        let prompt = Prompt::parse(&self.read(origin, Kind::Prompt, name)?.text).map_err(Error::Invalid)?;
        let text = prompt.assemble(&self.library()).map_err(Error::Invalid)?.text;
        let folder = self.writable(origin, USED)?;
        for n in 1.. {
            let file = if n == 1 { format!("{when}-{name}.md") } else { format!("{when}-{name}-{n}.md") };
            match fs::File::create_new(folder.join(&file)) {
                Ok(mut f) => return f.write_all(text.as_bytes()).map(|()| file).map_err(save_error),
                Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
                Err(e) => return Err(save_error(e)),
            }
        }
        unreachable!("there is always a free number")
    }

    /// Writes the initial pieces, once. If the user deletes one later, it stays deleted.
    pub fn seed(&self) -> Result<(), Error> {
        let folder = self.personal.join(Kind::Piece.folder());
        if folder.exists() {
            return Ok(());
        }
        INITIAL_PIECES.iter().try_for_each(|(name, text)| files::replace(&folder.join(format!("{name}.md")), text)).map_err(save_error)
    }

    fn base(&self, origin: Origin) -> Option<&PathBuf> {
        match origin {
            Origin::Personal => Some(&self.personal),
            Origin::Project => self.project.as_ref(),
        }
    }

    /// Creates the folder if needed, and makes sure that writing there stays there.
    fn writable(&self, origin: Origin, folder: &str) -> Result<PathBuf, Error> {
        let base = self.base(origin).ok_or_else(|| Error::Unavailable(PROJECT_FOLDER.into()))?;
        let path = base.join(folder);
        if origin == Origin::Project && [base, &path].iter().any(|p| p.is_symlink()) {
            return Err(Error::Unavailable(format!("{PROJECT_FOLDER}/{folder}")));
        }
        fs::create_dir_all(&path).map_err(save_error)?;
        Ok(path)
    }

    fn stored<T>(&self, kind: Kind, parse: impl Fn(&str, &str) -> Result<T, Vec<Diagnostic>>) -> Vec<Stored<T>> {
        let own = self.names(Origin::Project, kind);
        let mut list = vec![];
        for origin in [Origin::Project, Origin::Personal] {
            for name in self.names(origin, kind) {
                let content = match self.text(origin, kind, &name) {
                    None => continue,
                    Some(Ok(text)) => parse(&name, &text),
                    Some(Err(e)) => Err(vec![Diagnostic::error(1, e.to_string(), "")]),
                };
                list.push(Stored { overridden: origin == Origin::Personal && own.contains(&name), name, origin, content });
            }
        }
        list
    }

    fn names(&self, origin: Origin, kind: Kind) -> Vec<String> {
        let Some(folder) = self.base(origin).map(|b| b.join(kind.folder())) else { return vec![] };
        if starts_with_initial(origin, kind, &folder) {
            return INITIAL_PIECES.iter().map(|(n, _)| n.to_string()).collect();
        }
        let files = fs::read_dir(folder).into_iter().flatten().flatten().map(|f| f.path());
        let names = files.filter(|p| p.extension().is_some_and(|e| e == "md")).filter_map(|p| Some(p.file_stem()?.to_str()?.to_string()));
        let mut list: Vec<String> = names.collect();
        list.sort();
        list
    }

    /// `None` if it does not exist.
    fn text(&self, origin: Origin, kind: Kind, name: &str) -> Option<Result<String, Error>> {
        if name.contains(['/', '\\']) {
            return None;
        }
        let base = self.base(origin)?;
        let folder = base.join(kind.folder());
        if starts_with_initial(origin, kind, &folder) {
            return INITIAL_PIECES.iter().find(|(n, _)| *n == name).map(|(_, t)| Ok(t.to_string()));
        }
        let path = folder.join(format!("{name}.md"));
        let real = path.canonicalize().ok()?;
        // What a project brings is not trusted: its notebook cannot point outside of it.
        if origin == Origin::Project && !base.parent()?.canonicalize().is_ok_and(|root| real.starts_with(root.join(PROJECT_FOLDER))) {
            return Some(Err(Error::Unavailable(format!("{name}.md"))));
        }
        let mut data = vec![];
        let read = fs::File::open(real).and_then(|f| f.take(MAX_SIZE + 1).read_to_end(&mut data));
        Some(match (read, String::from_utf8(data)) {
            (Ok(n), Ok(text)) if n as u64 <= MAX_SIZE => Ok(text),
            _ => Err(Error::NotText(format!("{name}.md"))),
        })
    }
}

/// Not saved yet: agents may only be able to read this folder, so listing must not write.
fn starts_with_initial(origin: Origin, kind: Kind, folder: &Path) -> bool {
    origin == Origin::Personal && kind == Kind::Piece && !folder.exists()
}

fn library_of(list: &[Stored<Piece>]) -> Library {
    let mut library = Library::default();
    for s in list.iter().filter(|s| !s.overridden) {
        library.insert(s.name.clone(), s.content.clone());
    }
    library
}

fn save_error(e: std::io::Error) -> Error {
    Error::Notebook(e.to_string())
}
