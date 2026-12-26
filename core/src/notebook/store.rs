//! Where pieces and prompts live: a personal notebook and one inside the project.

use super::assemble::{Library, Prompt, PromptState, check_piece};
use super::piece::Piece;
use super::{Diagnostic, FORMAT, is_name, name_from, source};
use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::places;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use ts_rs::TS;

const MAX_SIZE: u64 = 1024 * 1024;

/// What a personal notebook starts with. They are written the first time something is saved in it.
/// A piece that comes with the application and is not in the user's notebook yet.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct OfferedPiece {
    pub name: String,
    pub description: String,
}

const INITIAL_PIECES: [(&str, &str); 12] = [
    ("mockups", include_str!("../../../pieces/mockups.md")),
    ("limites", include_str!("../../../pieces/limites.md")),
    ("primer-mensaje", include_str!("../../../pieces/primer-mensaje.md")),
    ("entrega-por-partes", include_str!("../../../pieces/entrega-por-partes.md")),
    ("commit-y-push", include_str!("../../../pieces/commit-y-push.md")),
    ("versionado", include_str!("../../../pieces/versionado.md")),
    ("mejorar-prompts", include_str!("../../../pieces/mejorar-prompts.md")),
    ("revision-visual", include_str!("../../../pieces/revision-visual.md")),
    ("forma-de-hablar", include_str!("../../../pieces/forma-de-hablar.md")),
    ("terminado-cuando", include_str!("../../../pieces/terminado-cuando.md")),
    ("tdd", include_str!("../../../pieces/tdd.md")),
    ("sdd", include_str!("../../../pieces/sdd.md")),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    Personal,
    Project,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NotebookKind")]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Piece,
    Prompt,
}

impl Kind {
    pub(super) fn folder(self) -> &'static str {
        match self {
            Kind::Piece => "piezas",
            Kind::Prompt => "prompts",
        }
    }
}

const USED: &str = "usados";

/// The text of a file, with what is needed to notice whether it changed.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Document {
    pub text: String,
    pub hash: String,
}

/// A prompt open for editing. The header stays in the file; only its title is shown.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct PromptDocument {
    pub title: String,
    pub command: Option<String>,
    pub state: PromptState,
    pub body: String,
    pub hash: String,
}

/// What this folder holds stays in this computer: Git does not see it.
pub(super) fn only_here(folder: &Path) -> Result<(), Error> {
    match files::create(&folder.join(".gitignore"), "*\n") {
        Err(e) if e.kind() != ErrorKind::AlreadyExists => Err(save_error(e)),
        _ => Ok(()),
    }
}

/// Saving does not fail when the file changed outside: the user decides what to do.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SaveResult {
    /// With the new fingerprint.
    Saved(String),
    ChangedOutside,
}

/// The exact text a prompt had one day.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct UsedPrompt {
    pub file: String,
    pub origin: Origin,
    /// Milliseconds since 1970.
    pub saved_at: u64,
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
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Usage {
    pub kind: Kind,
    pub name: String,
    pub origin: Origin,
}

pub struct Notebooks {
    personal: PathBuf,
    /// The project's root and, from there, its notebook's folder.
    project: Option<(PathBuf, &'static str)>,
    approved: bool,
}

impl Notebooks {
    /// The project's is used if its folder exists; nothing is created here.
    pub fn open(personal: PathBuf, project_root: Option<&Path>) -> Self {
        Self { personal, project: project_root.map(|r| (r.into(), places::in_project(r).notebook)), approved: false }
    }

    /// A project is read-only until the user approves its notebook's folder, once.
    pub fn with_approval(mut self, approved: bool) -> Self {
        self.approved = approved;
        self
    }

    pub(super) fn is_approved(&self) -> bool {
        self.approved
    }

    pub fn pieces(&self) -> Vec<Stored<Piece>> {
        let mut list = self.stored(Kind::Piece, read_piece);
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
        library_of(&self.stored(Kind::Piece, read_piece))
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
        // Saved, it could not be opened again.
        if text.len() as u64 > MAX_SIZE {
            return Err(Error::Notebook(say!("«{name}» pasa de 1 MB. Quítale algo.", "`{name}` is over 1 MB. Take something out.")));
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

    pub fn prompt(&self, origin: Origin, name: &str) -> Result<PromptDocument, Error> {
        let Document { text, hash } = self.read(origin, Kind::Prompt, name)?;
        // The body may still have mistakes: they are fixed while editing.
        let text = source::clean(&text);
        let (header, body) = source::split(&text).map_err(Error::Invalid)?;
        let Prompt { title, command, state, .. } = Prompt::parse(&format!("+++\n{header}\n+++\n")).map_err(Error::Invalid)?;
        Ok(PromptDocument { title, command, state, body: body.trim_start_matches('\n').into(), hash })
    }

    /// Creates a prompt and returns its name, which comes from the title.
    pub fn create_prompt(&self, origin: Origin, title: &str, command: Option<&str>, body: &str) -> Result<String, Error> {
        let mut header = toml_edit::DocumentMut::new();
        header["formato"] = toml_edit::value(FORMAT);
        // Here, so the command goes after it.
        header["titulo"] = toml_edit::value("");
        if let Some(c) = command {
            header["comando"] = toml_edit::value(c);
        }
        let text = prompt_text(&header.to_string(), title, body)?;
        if command.is_some() {
            Prompt::parse(&text).map_err(Error::Invalid)?;
        }
        let base = name_from(title);
        for n in 1.. {
            let name = if n == 1 { base.clone() } else { format!("{base}-{n}") };
            match self.save(origin, Kind::Prompt, &name, &text, None) {
                Err(Error::Exists(_)) => {}
                other => return other.map(|_| name),
            }
        }
        unreachable!("there is always a free number")
    }

    /// Keeps whatever else the header has.
    pub fn save_prompt(&self, origin: Origin, name: &str, title: &str, body: &str, expected: &str) -> Result<SaveResult, Error> {
        let current = match self.read(origin, Kind::Prompt, name) {
            Ok(d) if d.hash == expected => source::clean(&d.text),
            Ok(_) | Err(Error::Unavailable(_)) => return Ok(SaveResult::ChangedOutside),
            Err(e) => return Err(e),
        };
        let (header, _) = source::split(&current).map_err(Error::Invalid)?;
        result(self.save(origin, Kind::Prompt, name, &prompt_text(header, title, body)?, Some(expected)))
    }

    /// Changes nothing else in the file.
    pub fn set_prompt_state(&self, origin: Origin, name: &str, state: PromptState) -> Result<(), Error> {
        let Document { text, hash } = self.read(origin, Kind::Prompt, name)?;
        let text = source::clean(&text);
        let (header, body) = source::split(&text).map_err(Error::Invalid)?;
        let mut header: toml_edit::DocumentMut = header.parse().map_err(|e: toml_edit::TomlError| Error::Notebook(e.to_string()))?;
        if header.get("estado").and_then(|s| s.as_str()) == state.word() && header.contains_key("estado") == state.word().is_some() {
            return Ok(());
        }
        match state.word() {
            Some(word) => header["estado"] = toml_edit::value(word),
            None => drop(header.remove("estado")),
        }
        let text = format!("+++\n{}\n+++\n{body}", header.to_string().trim_end());
        self.save(origin, Kind::Prompt, name, &text, Some(&hash)).map(|_| ())
    }

    /// Someone finished with it. One that is kept stays where it is. Says how it ended up.
    pub fn archive(&self, origin: Origin, name: &str) -> Result<PromptState, Error> {
        if self.prompt(origin, name)?.state == PromptState::Kept {
            return Ok(PromptState::Kept);
        }
        self.set_prompt_state(origin, name, PromptState::Archived).map(|()| PromptState::Archived)
    }

    /// What asks the agent to archive a prompt when it finishes. `None` if it is not to be archived, or it could not be.
    pub fn closing(&self, origin: Origin, name: &str) -> Option<String> {
        let allowed = origin == Origin::Personal || self.approved;
        if !allowed || !is_name(name) || self.prompt(origin, name).ok()?.state != PromptState::Active {
            return None;
        }
        let command = format!("ai-orchestra archive {name}{}", if origin == Origin::Personal { " --personal" } else { "" });
        Some(say!(
            "Cuando termines este encargo, archiva su prompt con `{command}`. Si falla, dímelo.",
            "When you finish this task, archive its prompt with `{command}`. If it fails, tell me."
        ))
    }

    /// A piece with mistakes is not saved: others depend on it.
    pub fn save_piece(&self, origin: Origin, name: &str, text: &str, expected: Option<&str>) -> Result<SaveResult, Error> {
        let piece = Piece::parse(text).and_then(|p| p.named(name)).map_err(Error::Invalid)?;
        let errors = check_piece(&piece, &self.library());
        if !errors.is_empty() {
            return Err(Error::Invalid(errors));
        }
        result(self.save(origin, Kind::Piece, name, text, expected))
    }

    /// The most recent goes first.
    pub fn used(&self) -> Vec<UsedPrompt> {
        let mut list = vec![];
        for origin in [Origin::Project, Origin::Personal] {
            for file in self.files(origin, USED) {
                let path = self.base(origin).map(|b| b.join(USED).join(format!("{file}.md")));
                let saved = path.and_then(|p| fs::metadata(p).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok());
                list.push(UsedPrompt { file, origin, saved_at: saved.map_or(0, |d| d.as_millis() as u64) });
            }
        }
        list.sort_by(|a, b| b.saved_at.cmp(&a.saved_at).then_with(|| b.file.cmp(&a.file)));
        list
    }

    pub fn read_used(&self, origin: Origin, file: &str) -> Result<String, Error> {
        self.text_in(origin, USED, file).ok_or_else(|| Error::Unavailable(file.into()))?
    }

    /// Keeps the exact text that was copied. It never changes again.
    /// `when` comes from whoever knows the user's clock: `2026-12-22-1403`.
    pub fn mark_used(&self, origin: Origin, name: &str, text: &str, when: &str) -> Result<String, Error> {
        if when.is_empty() || !when.chars().all(|c| c.is_ascii_digit() || c == '-') {
            return Err(Error::BadName(when.into()));
        }
        if !is_name(name) {
            return Err(Error::BadName(name.into()));
        }
        let folder = self.writable(origin, USED)?;
        if origin == Origin::Project {
            only_here(&folder)?;
        }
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

    /// For a file that was just created and is not wanted after all.
    pub(super) fn forget(&self, origin: Origin, kind: Kind, name: &str) -> Result<(), Error> {
        fs::remove_file(self.writable(origin, kind.folder())?.join(format!("{name}.md"))).map_err(save_error)
    }

    /// For a copy that was just made and is not needed after all.
    pub(crate) fn forget_used(&self, origin: Origin, file: &str) {
        if let Some(base) = self.base(origin) {
            let _ = fs::remove_file(base.join(USED).join(file));
        }
    }

    /// Writes the initial pieces, once. If the user deletes one later, it stays deleted.
    pub fn seed(&self) -> Result<(), Error> {
        let folder = self.personal.join(Kind::Piece.folder());
        if folder.exists() {
            return Ok(());
        }
        INITIAL_PIECES.iter().try_for_each(|(name, text)| files::replace(&folder.join(format!("{name}.md")), text)).map_err(save_error)
    }

    /// Where a notebook is, even if it does not exist yet.
    /// The initial pieces that the user's notebook doesn't have, because it was saved before they existed or because they were deleted.
    pub fn missing_pieces(&self) -> Vec<OfferedPiece> {
        let own = self.names(Origin::Personal, Kind::Piece);
        let missing = INITIAL_PIECES.iter().filter(|(name, _)| !own.iter().any(|n| n == name));
        missing
            .filter_map(|(name, text)| Some(OfferedPiece { name: name.to_string(), description: Piece::parse(text).ok()?.description }))
            .collect()
    }

    /// Adds some of them. The ones that the user has are never touched.
    pub fn add_missing(&self, names: &[String]) -> Result<(), Error> {
        let missing = self.missing_pieces();
        for (name, text) in INITIAL_PIECES.iter().filter(|(n, _)| names.iter().any(|x| x == n) && missing.iter().any(|m| m.name == *n)) {
            self.save(Origin::Personal, Kind::Piece, name, text, None)?;
        }
        Ok(())
    }

    pub fn base(&self, origin: Origin) -> Option<PathBuf> {
        match origin {
            Origin::Personal => Some(self.personal.clone()),
            Origin::Project => self.project.as_ref().map(|(root, folder)| root.join(folder)),
        }
    }

    /// Creates the folder if needed, and makes sure that writing there stays there.
    fn writable(&self, origin: Origin, folder: &str) -> Result<PathBuf, Error> {
        let base = self.base(origin).ok_or_else(|| Error::Unavailable(places::FOLDER.into()))?;
        let path = base.join(folder);
        if let (Origin::Project, Some((root, notebook))) = (origin, &self.project) {
            if !self.approved {
                return Err(Error::NotApproved);
            }
            if !files::stays_inside(root, &path) {
                return Err(Error::Unavailable(format!("{notebook}/{folder}")));
            }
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
        self.files(origin, kind.folder())
    }

    fn files(&self, origin: Origin, folder: &str) -> Vec<String> {
        let Some(folder) = self.base(origin).map(|b| b.join(folder)) else { return vec![] };
        let files = fs::read_dir(folder).into_iter().flatten().flatten().map(|f| f.path());
        let names = files.filter(|p| p.extension().is_some_and(|e| e == "md")).filter_map(|p| Some(p.file_stem()?.to_str()?.to_string()));
        let mut list: Vec<String> = names.collect();
        list.sort();
        list
    }

    /// `None` if it does not exist.
    pub(super) fn text(&self, origin: Origin, kind: Kind, name: &str) -> Option<Result<String, Error>> {
        if starts_with_initial(origin, kind, &self.base(origin)?.join(kind.folder())) {
            return INITIAL_PIECES.iter().find(|(n, _)| *n == name).map(|(_, t)| Ok(t.to_string()));
        }
        self.text_in(origin, kind.folder(), name)
    }

    fn text_in(&self, origin: Origin, folder: &str, name: &str) -> Option<Result<String, Error>> {
        if name.contains(['/', '\\']) {
            return None;
        }
        let base = self.base(origin)?;
        let path = base.join(folder).join(format!("{name}.md"));
        let real = path.canonicalize().ok()?;
        // What a project brings is not trusted: its notebook cannot point outside of it.
        if let (Origin::Project, Some((root, notebook))) = (origin, &self.project)
            && !root.canonicalize().is_ok_and(|root| real.starts_with(root.join(notebook)))
        {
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
/// Initial pieces saved before they said what they are take it from the current ones. The file stays as it is.
fn read_piece(name: &str, text: &str) -> Result<Piece, Vec<Diagnostic>> {
    let mut piece = Piece::parse(text)?.named(name)?;
    if piece.purpose.is_none()
        && let Some((_, initial)) = INITIAL_PIECES.iter().find(|(n, _)| *n == name)
    {
        piece.purpose = Piece::parse(initial).ok().and_then(|p| p.purpose);
    }
    Ok(piece)
}

fn starts_with_initial(origin: Origin, kind: Kind, folder: &Path) -> bool {
    origin == Origin::Personal && kind == Kind::Piece && !folder.exists()
}

fn result(saved: Result<String, Error>) -> Result<SaveResult, Error> {
    match saved {
        Ok(hash) => Ok(SaveResult::Saved(hash)),
        Err(Error::ChangedOutside(_)) => Ok(SaveResult::ChangedOutside),
        Err(e) => Err(e),
    }
}

/// Changes the title and nothing else in the header.
fn prompt_text(header: &str, title: &str, body: &str) -> Result<String, Error> {
    let mut header: toml_edit::DocumentMut = header.parse().map_err(|e: toml_edit::TomlError| Error::Notebook(e.to_string()))?;
    let title = title.trim();
    let title = if title.is_empty() { "Sin título" } else { title };
    if header.get("titulo").and_then(|t| t.as_str()) != Some(title) {
        header["titulo"] = toml_edit::value(title);
    }
    let body = body.trim_matches('\n');
    let body = if body.is_empty() { String::new() } else { format!("\n{body}\n") };
    Ok(format!("+++\n{}\n+++\n{body}", header.to_string().trim_end()))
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
