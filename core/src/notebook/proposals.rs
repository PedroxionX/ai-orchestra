//! The tray: what an agent proposes to change, until a person accepts or rejects it.
//! Proposing never touches the original.

use super::assemble::{Library, Prompt, check_piece};
use super::piece::Piece;
use super::store::{Kind, Notebooks, Origin, SaveResult, only_here};
use super::{Diagnostic, FORMAT, is_name, is_piece, name_from};
use crate::architecture;
use crate::compare::{Stretch, compare};
use crate::files;
use crate::index;
use crate::language::{say, spoken};
use crate::model::Error;
use crate::network;
use crate::places::{self, INDEX};
use crate::project::{Project, read_text};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

const TRAY: &str = "propuestas";
/// Inside each proposal's folder: what it is about, and the whole file as it would be.
const ABOUT: &str = "propuesta.toml";
const FILE: &str = "archivo.md";
const CONTEXT: &str = ".ai-orchestra/contexto";

/// The only files that can be proposed. The project's code is not among them.
#[derive(Debug, Clone, PartialEq)]
enum Target {
    Piece(String),
    Prompt(String),
    Index,
    Context(String),
    Architecture,
    Network,
}

impl Target {
    /// `piezas/mockups.md`, from the app's folder or from the project's.
    fn parse(path: &str) -> Option<Target> {
        let path = path.trim().replace('\\', "/");
        let path = path.trim_start_matches("./");
        let folders = [".ai-orchestra/cuaderno/", ".ai-orchestra/", ".cuaderno/"];
        let inner = folders.iter().find_map(|f| path.strip_prefix(f)).unwrap_or(path);
        if inner == "INDICE.md" {
            return Some(Target::Index);
        }
        if inner == "arquitectura.toml" {
            return Some(Target::Architecture);
        }
        if inner == network::FILE {
            return Some(Target::Network);
        }
        let (folder, file) = inner.split_once('/')?;
        let name = file.strip_suffix(".md").filter(|n| is_name(n))?.to_string();
        match folder {
            "piezas" => Some(Target::Piece(name)),
            "prompts" => Some(Target::Prompt(name)),
            "contexto" => Some(Target::Context(name)),
            _ => None,
        }
    }

    fn written(&self) -> String {
        match self {
            Target::Piece(n) => format!("piezas/{n}.md"),
            Target::Prompt(n) => format!("prompts/{n}.md"),
            Target::Index => "INDICE.md".into(),
            Target::Architecture => "arquitectura.toml".into(),
            Target::Network => network::FILE.into(),
            Target::Context(n) => format!("contexto/{n}.md"),
        }
    }

    fn in_notebook(&self) -> Option<(Kind, &str)> {
        match self {
            Target::Piece(n) => Some((Kind::Piece, n)),
            Target::Prompt(n) => Some((Kind::Prompt, n)),
            Target::Index | Target::Context(_) | Target::Architecture | Target::Network => None,
        }
    }

    fn name(&self) -> &str {
        match self {
            Target::Piece(n) | Target::Prompt(n) | Target::Context(n) => n,
            Target::Index => "indice",
            Target::Architecture => "arquitectura",
            Target::Network => "red",
        }
    }
}

/// What the command receives.
#[derive(Debug, Clone, Copy)]
pub struct NewProposal<'a> {
    /// The file with the proposed version; its name says which one it changes. `-` if it has none.
    pub file: &'a str,
    /// Which one it changes, when the name does not say it.
    pub target: Option<&'a str>,
    pub text: &'a str,
    pub author: &'a str,
    pub reason: &'a str,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct About {
    #[serde(rename = "formato")]
    format: i64,
    #[serde(rename = "archivo")]
    file: String,
    /// In the personal tray, the project it is for. Without it, it changes the personal notebook.
    #[serde(rename = "proyecto", default, skip_serializing_if = "Option::is_none")]
    project: Option<String>,
    #[serde(rename = "autor", default)]
    author: String,
    #[serde(rename = "motivo", default)]
    reason: String,
    /// Milliseconds since 1970.
    #[serde(rename = "creada", default)]
    created: u64,
    /// Fingerprint of the file it wants to change, as it was then. Without it, there was none.
    #[serde(rename = "huella", default, skip_serializing_if = "Option::is_none")]
    base: Option<String>,
}

/// Something that works today and would stop working.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Broken {
    pub kind: Kind,
    pub title: String,
    pub error: Diagnostic,
}

/// A proposal next to what there is now.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Proposal {
    pub tray: Origin,
    pub id: String,
    pub title: String,
    /// What it does, in a few words: «Cambia una pieza que usan 4 prompts».
    pub action: String,
    /// The file it would write.
    pub path: String,
    pub author: String,
    pub reason: String,
    /// Milliseconds since 1970.
    pub created_at: u64,
    pub errors: Vec<Diagnostic>,
    /// What uses this piece and would stop working. It does not prevent accepting it.
    pub breaks: Vec<Broken>,
    /// The file changed after this was proposed.
    pub outdated: bool,
    /// The user has not allowed writing in this project's notebook yet.
    pub needs_approval: bool,
    /// `None` if the file does not exist yet.
    pub before: Option<Vec<Stretch>>,
    pub after: Vec<Stretch>,
    pub changes: usize,
    /// The whole proposed text.
    pub text: String,
    /// Fingerprint of everything the user is looking at.
    pub seen: String,
}

/// What accepting did.
#[derive(Debug, Clone, PartialEq)]
pub struct Accepted {
    pub path: String,
    /// There was an earlier version, which is gone.
    pub replaced: bool,
    /// Fingerprints of the index's tasks that were not there before.
    pub tasks: Vec<String>,
    pub undo: Undo,
}

/// One proposal of a tray.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ProposalRef {
    pub tray: Origin,
    pub id: String,
}

/// What a decision left behind, to take it back.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct Undo {
    proposals: Vec<(Origin, String, About, String)>,
    written: Option<Written>,
}

/// The file that was written when accepting.
#[derive(Debug, Clone, PartialEq)]
struct Written {
    target: Target,
    whose: Origin,
    before: Option<String>,
    /// Fingerprint of what was written.
    after: String,
}

/// Both trays, as seen from a project.
pub struct Tray<'a> {
    notebooks: &'a Notebooks,
    project: Option<&'a Project>,
}

/// A proposal as it is in its folder.
struct Found {
    about: About,
    target: Target,
    whose: Origin,
    text: String,
}

impl<'a> Tray<'a> {
    pub fn new(notebooks: &'a Notebooks, project: Option<&'a Project>) -> Self {
        Self { notebooks, project }
    }

    /// Checks it and leaves it in the tray. The project's, if it has a notebook; if not, the personal one.
    pub fn propose(&self, new: &NewProposal) -> Result<Proposal, Error> {
        let target = guess(new)?;
        let whose = self.owner(&target)?;
        self.movable(&target)?;
        let current = self.current(&target, whose)?;
        // With the line endings the file already has.
        let text = new.text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
        let text = if current.as_ref().is_some_and(|c| c.contains("\r\n")) { text.replace('\n', "\r\n") } else { text };
        let errors = self.check(&target, &text);
        if !errors.is_empty() {
            return Err(Error::Invalid(errors));
        }
        let stamped = match (&target, self.project) {
            (Target::Architecture, Some(p)) => architecture::stamp(p, &text, &line(new.author), current.as_deref())?,
            _ => Some(text).filter(|t| current.as_ref() != Some(t)),
        };
        let Some(text) = stamped else {
            return Err(Error::Proposal(say!(
                "Es igual a `{}`: no hay nada que proponer. Escribe tu versión en otro archivo, sin tocar el original.",
                "It's the same as `{}`: there's nothing to propose. Write your version in another file, without touching the original.",
                target.written()
            )));
        };
        let tray = if whose == Origin::Project && self.has_notebook() { Origin::Project } else { Origin::Personal };
        let about = About {
            format: FORMAT,
            file: target.written(),
            project: self.project.filter(|_| whose == Origin::Project && tray == Origin::Personal).map(|p| p.root().display().to_string()),
            author: line(new.author),
            reason: new.reason.trim().into(),
            created: SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
            base: current.map(|c| files::fingerprint(c.as_bytes())),
        };
        let id = self.write(tray, target.name(), &about, &text)?;
        // It was written there to be proposed: Git has no reason to see it.
        if let Some(drafts) = self.project.map(|p| p.root().join(places::DRAFTS)).filter(|d| d.is_dir()) {
            only_here(&drafts)?;
        }
        self.view(tray, &id).ok_or(Error::Unavailable(id))
    }

    /// The most recent goes first. Also, how many are waiting for another project.
    pub fn list(&self) -> (Vec<Proposal>, usize) {
        let mut list = vec![];
        let mut elsewhere = 0;
        for tray in [Origin::Project, Origin::Personal] {
            for id in self.ids(tray) {
                match self.view(tray, &id) {
                    Some(p) => list.push(p),
                    None => elsewhere += 1,
                }
            }
        }
        list.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| a.id.cmp(&b.id)));
        (list, elsewhere)
    }

    fn ids(&self, tray: Origin) -> Vec<String> {
        let entries = self.folder(tray).and_then(|f| fs::read_dir(f).ok()).into_iter().flatten().flatten();
        entries.filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).filter_map(|e| e.file_name().into_string().ok()).collect()
    }

    /// How many are for this project, without looking at what they change.
    pub fn waiting(&self) -> usize {
        let mine = |id: &String| {
            let about = self.about(Origin::Personal, id).and_then(|a| a.project);
            about.is_some_and(|p| self.project.is_some_and(|mine| mine.root() == Path::new(&p)))
        };
        self.ids(Origin::Project).len() + self.ids(Origin::Personal).iter().filter(|id| mine(id)).count()
    }

    fn about(&self, tray: Origin, id: &str) -> Option<About> {
        toml::from_str(&read_text(&self.inside(tray, id).ok()?.join(ABOUT))?.text).ok()
    }

    /// Writes exactly what the user saw, over the version they saw, and removes the proposal. `others` are for the same file, and
    /// the user chose this one instead: they leave with it.
    pub fn accept(&self, tray: Origin, id: &str, seen: &str, others: &[ProposalRef]) -> Result<Accepted, Error> {
        let (shown, found) = self.same_as_seen(tray, id, seen)?;
        if !shown.errors.is_empty() {
            return Err(Error::Invalid(shown.errors));
        }
        if shown.outdated {
            return Err(Error::Proposal(say!(
                "Cambiaste «{}» después de esta propuesta. No lo toqué.",
                "You changed \"{}\" after this proposal. It wasn't touched.",
                shown.title
            )));
        }
        self.movable(&found.target)?;
        let current = self.current(&found.target, found.whose)?;
        let expected = current.as_ref().map(|c| files::fingerprint(c.as_bytes()));
        let mut tasks = vec![];
        match (&found.target, found.target.in_notebook()) {
            (Target::Piece(name), _) => {
                let saved = self.notebooks.save_piece(found.whose, name, &found.text, expected.as_deref())?;
                if saved == SaveResult::ChangedOutside {
                    return Err(Error::ChangedOutside(name.clone()));
                }
            }
            (_, Some((kind, name))) => {
                self.notebooks.save(found.whose, kind, name, &found.text, expected.as_deref())?;
            }
            (target, None) => {
                let path = self.in_project(target)?;
                let written = if current.is_some() { files::edit(&path, &found.text) } else { files::create(&path, &found.text) };
                written.map_err(|e| {
                    Error::Proposal(say!(
                        "No pude escribir «{}»: {e}. No cambié nada.",
                        "Couldn't write `{}`: {e}. Nothing was changed.",
                        shown.path
                    ))
                })?;
                if *target == Target::Index {
                    tasks = index::new_tasks(current.as_deref().unwrap_or_default(), &found.text);
                }
            }
        }
        let mut undo = self.take(tray, id)?;
        for o in others.iter().filter(|o| o.tray != tray || o.id != id) {
            let same = self.read(o.tray, &o.id).is_some_and(|f| f.target == found.target && f.whose == found.whose);
            if same {
                undo.proposals.extend(self.take(o.tray, &o.id)?.proposals);
            }
        }
        let replaced = current.is_some();
        let after = files::fingerprint(found.text.as_bytes());
        undo.written = Some(Written { target: found.target, whose: found.whose, before: current, after });
        Ok(Accepted { path: shown.path, replaced, tasks, undo })
    }

    /// Only the proposal goes away.
    pub fn reject(&self, tray: Origin, id: &str) -> Result<Undo, Error> {
        self.take(tray, id)
    }

    /// Leaves everything as it was before deciding, unless the file changed since. Says where the proposal is.
    pub fn undo(&self, undo: &Undo) -> Result<Option<ProposalRef>, Error> {
        if let Some(w) = &undo.written {
            let name = w.target.written();
            let now = self.current(&w.target, w.whose)?;
            if now.as_ref().map(|t| files::fingerprint(t.as_bytes())).as_ref() != Some(&w.after) {
                return Err(Error::Proposal(say!(
                    "«{name}» cambió después de aceptarla. No lo toqué.",
                    "`{name}` changed after accepting it. It wasn't touched."
                )));
            }
            match (w.target.in_notebook(), &w.before) {
                (Some((kind, name)), Some(before)) => drop(self.notebooks.save(w.whose, kind, name, before, Some(&w.after))?),
                (Some((kind, name)), None) => self.notebooks.forget(w.whose, kind, name)?,
                (None, Some(before)) => files::edit(&self.in_project(&w.target)?, before).map_err(save_error)?,
                (None, None) => fs::remove_file(self.in_project(&w.target)?).map_err(save_error)?,
            }
        }
        let mut first = None;
        for (tray, id, about, text) in &undo.proposals {
            let id = self.write(*tray, id, about, text)?;
            first.get_or_insert(ProposalRef { tray: *tray, id });
        }
        Ok(first)
    }

    /// Takes it out of the tray, and keeps what is needed to put it back.
    fn take(&self, tray: Origin, id: &str) -> Result<Undo, Error> {
        let kept = self.about(tray, id).zip(self.inside(tray, id).ok().and_then(|f| read_text(&f.join(FILE))));
        self.remove(tray, id)?;
        let proposals = kept.map(|(about, text)| (tray, id.to_string(), about, text.text)).into_iter().collect();
        Ok(Undo { proposals, written: None })
    }

    fn read(&self, tray: Origin, id: &str) -> Option<Found> {
        self.found(tray, self.about(tray, id)?, String::new())
    }

    /// The user corrects what was proposed, looking at the current version: from then on it is a change to that one.
    pub fn edit(&self, tray: Origin, id: &str, text: &str, seen: &str) -> Result<(), Error> {
        let (_, found) = self.same_as_seen(tray, id, seen)?;
        let errors = self.check(&found.target, text);
        if !errors.is_empty() {
            return Err(Error::Invalid(errors));
        }
        let base = self.current(&found.target, found.whose)?.map(|c| files::fingerprint(c.as_bytes()));
        let folder = self.inside(tray, id)?;
        files::replace(&folder.join(FILE), text).map_err(save_error)?;
        files::replace(&folder.join(ABOUT), &about_text(&About { base, ..found.about })?).map_err(save_error)
    }

    /// The existing one with that name, as the notebook would choose it. A new one goes to the project if it has a notebook.
    fn owner(&self, target: &Target) -> Result<Origin, Error> {
        let Some((kind, name)) = target.in_notebook() else {
            let project = self.project.map(|_| Origin::Project);
            return project.ok_or_else(|| {
                Error::Proposal(say!(
                    "Eso es de un proyecto, y aquí no encuentro ninguno. Usa `--project carpeta`.",
                    "That belongs to a project, and there is none here. Use `--project folder`."
                ))
            });
        };
        let exists = |o: &Origin| self.notebooks.text(*o, kind, name).is_some();
        let found = [Origin::Project, Origin::Personal].into_iter().find(exists);
        Ok(found.unwrap_or(if self.has_notebook() { Origin::Project } else { Origin::Personal }))
    }

    fn has_notebook(&self) -> bool {
        self.project.is_some() && self.notebooks.base(Origin::Project).is_some_and(|b| b.is_dir())
    }

    /// Creating the new folder while the earlier one is in use would leave the project with both.
    fn movable(&self, target: &Target) -> Result<(), Error> {
        let waiting = self.project.filter(|_| target.in_notebook().is_none()).and_then(|p| places::must_move_first(p.root()));
        waiting.map_or(Ok(()), |why| Err(Error::Proposal(why)))
    }

    fn current(&self, target: &Target, whose: Origin) -> Result<Option<String>, Error> {
        if let Some((kind, name)) = target.in_notebook() {
            return self.notebooks.text(whose, kind, name).transpose();
        }
        let path = self.in_project(target)?;
        if path.symlink_metadata().is_err_and(|e| e.kind() == ErrorKind::NotFound) {
            return Ok(None);
        }
        read_text(&path).map(|l| Some(l.text)).ok_or_else(|| Error::NotText(target.written()))
    }

    fn in_project(&self, target: &Target) -> Result<PathBuf, Error> {
        let root = self.project.map(Project::root).ok_or_else(|| Error::Unavailable(target.written()))?;
        let path = match target {
            Target::Index => root.join(INDEX),
            Target::Architecture => root.join(architecture::PATH),
            Target::Network => network::file(root),
            other => root.join(CONTEXT).join(format!("{}.md", other.name())),
        };
        if files::stays_inside(root, &path) { Ok(path) } else { Err(Error::Unavailable(target.written())) }
    }

    fn check(&self, target: &Target, text: &str) -> Vec<Diagnostic> {
        let library = self.notebooks.library();
        match target {
            Target::Piece(name) => match Piece::parse(text).and_then(|p| p.named(name)) {
                Ok(p) => check_piece(&p, &library),
                Err(errors) => errors,
            },
            Target::Prompt(_) => Prompt::parse(text).and_then(|p| p.assemble(&library)).err().unwrap_or_default(),
            Target::Index => self.project.map(|p| index::check(p, text)).unwrap_or_default(),
            Target::Architecture => self.project.map(|p| architecture::check(p, text)).unwrap_or_default(),
            Target::Network => network::check(text),
            Target::Context(_) if text.trim().is_empty() => {
                vec![Diagnostic::error(1, say!("El archivo está vacío.", "The file is empty."), "")]
            }
            Target::Context(_) => vec![],
        }
    }

    /// Only what is in sight from here: the personal notebook and this project's.
    fn breaks(&self, f: &Found) -> Vec<Broken> {
        let Target::Piece(name) = &f.target else { return vec![] };
        // The project has its own with the same name, so nothing here uses the personal one.
        let overridden = f.whose == Origin::Personal && self.notebooks.text(Origin::Project, Kind::Piece, name).is_some();
        let Ok(piece) = Piece::parse(&f.text).and_then(|p| p.named(name)) else { return vec![] };
        if overridden {
            return vec![];
        }
        let now = self.notebooks.library();
        let mut then = now.clone();
        then.insert(name.clone(), Ok(piece));
        // What was already wrong is not this change's fault.
        let stops = |check: &dyn Fn(&Library) -> Option<Diagnostic>| check(&now).is_none().then(|| check(&then)).flatten();
        let first = |errors: Vec<Diagnostic>| errors.into_iter().next();
        let prompts = self.notebooks.prompts().into_iter().filter_map(|s| {
            let p = s.content.ok()?;
            let error = stops(&|l| p.assemble(l).err().and_then(first))?;
            Some(Broken { kind: Kind::Prompt, title: p.title.clone(), error })
        });
        let pieces = self.notebooks.pieces().into_iter().filter(|s| !s.overridden && s.name != *name).filter_map(|s| {
            let p = s.content.ok()?;
            let error = stops(&|l| first(check_piece(&p, l)))?;
            Some(Broken { kind: Kind::Piece, title: s.name, error })
        });
        prompts.chain(pieces).collect()
    }

    /// `None` if it is for another project.
    fn view(&self, tray: Origin, id: &str) -> Option<Proposal> {
        let about = self.about(tray, id);
        if let (Origin::Personal, Some(p)) = (tray, about.as_ref().and_then(|a| a.project.as_ref()))
            && self.project.is_none_or(|mine| mine.root() != Path::new(p))
        {
            return None;
        }
        let text = self.inside(tray, id).ok().and_then(|f| read_text(&f.join(FILE))).map(|l| l.text).unwrap_or_default();
        let found = about.as_ref().and_then(|a| self.found(tray, a.clone(), text.clone()));
        let (author, reason, created_at) = about.map(|a| (a.author, a.reason, a.created)).unwrap_or_default();
        let broken = |errors| Proposal {
            tray,
            id: id.into(),
            title: id.into(),
            action: say!("No se entiende", "Can't be understood"),
            path: String::new(),
            author: author.clone(),
            reason: reason.clone(),
            created_at,
            errors,
            breaks: vec![],
            outdated: false,
            needs_approval: false,
            before: None,
            after: vec![],
            changes: 0,
            text: text.clone(),
            seen: String::new(),
        };
        let Some(f) = found else {
            return Some(broken(vec![Diagnostic::error(
                1,
                say!(
                    "A esta propuesta le falta algo o no dice qué cambia.",
                    "This proposal is missing something or doesn't say what it changes."
                ),
                say!("Recházala y pide otra.", "Reject it and ask for another one."),
            )]));
        };
        let current = match self.current(&f.target, f.whose) {
            Ok(c) => c,
            Err(e) => return Some(broken(vec![Diagnostic::error(1, e.to_string(), "")])),
        };
        let compared = compare(current.as_deref().unwrap_or_default(), &f.text);
        let hash = current.as_ref().map(|c| files::fingerprint(c.as_bytes()));
        let (title, action) = self.describe(&f, current.is_some());
        Some(Proposal {
            title,
            action,
            path: self.path(&f),
            errors: self.check(&f.target, &f.text),
            breaks: self.breaks(&f),
            outdated: hash != f.about.base,
            needs_approval: f.whose == Origin::Project && f.target.in_notebook().is_some() && !self.notebooks.is_approved(),
            before: current.is_some().then_some(compared.before),
            after: compared.after,
            changes: compared.changes,
            seen: files::fingerprint(format!("{hash:?} {:?} {}", f.about.base, f.text).as_bytes()),
            ..broken(vec![])
        })
    }

    /// What a project brings can only change that project.
    fn found(&self, tray: Origin, about: About, text: String) -> Option<Found> {
        let target = Target::parse(&about.file)?;
        let whose = if tray == Origin::Project || about.project.is_some() { Origin::Project } else { Origin::Personal };
        let valid = whose == Origin::Project || target.in_notebook().is_some();
        valid.then_some(Found { about, target, whose, text })
    }

    fn describe(&self, f: &Found, exists: bool) -> (String, String) {
        let name = f.target.name().to_string();
        let mine = if f.whose == Origin::Personal {
            spoken().of("tuyo", "one of your prompts")
        } else {
            spoken().of("del proyecto", "a prompt of the project")
        };
        match &f.target {
            Target::Piece(_) if !exists => (name, say!("Pieza nueva", "New piece")),
            Target::Piece(_) => {
                let uses = self.notebooks.uses(&name);
                let prompts = uses.iter().filter(|u| u.kind == Kind::Prompt).count();
                let used = [(prompts, "prompt"), (uses.len() - prompts, spoken().of("pieza", "piece"))];
                let used: Vec<String> =
                    used.iter().filter(|(n, _)| *n > 0).map(|(n, noun)| format!("{n} {noun}{}", if *n == 1 { "" } else { "s" })).collect();
                let verb = if uses.len() == 1 { spoken().of("usa", "uses") } else { spoken().of("usan", "use") };
                let who = if used.is_empty() {
                    say!("que nadie usa todavía", "that nobody uses yet")
                } else {
                    say!("que {verb} {}", "that {} {verb}", used.join(spoken().of(" y ", " and ")))
                };
                (name, say!("Cambia una pieza {who}", "Changes a piece {who}"))
            }
            Target::Prompt(_) => {
                let title = Prompt::parse(&f.text).map_or(name, |p| p.title);
                (title, if exists { say!("Cambia un prompt {mine}", "Changes {mine}") } else { say!("Prompt nuevo", "New prompt") })
            }
            Target::Index => (
                say!("Dónde trabajar", "Where to work"),
                if exists { say!("Cambia el índice", "Changes the index") } else { say!("Índice nuevo", "New index") },
            ),
            Target::Architecture => (
                say!("Arquitectura", "Architecture"),
                if exists { say!("Cambia el diagrama", "Changes the diagram") } else { say!("Diagrama nuevo", "New diagram") },
            ),
            Target::Network => (
                say!("La red", "The network"),
                if exists { say!("Cambia lo anotado", "Changes what is written down") } else { say!("Red nueva", "New network") },
            ),
            Target::Context(_) => (
                name,
                if exists {
                    say!("Cambia el contexto del proyecto", "Changes the project's context")
                } else {
                    say!("Contexto nuevo del proyecto", "New project context")
                },
            ),
        }
    }

    /// From the project's root, if it is the project's.
    fn path(&self, f: &Found) -> String {
        let in_notebook = |(kind, name): (Kind, &str)| Some(self.notebooks.base(f.whose)?.join(kind.folder()).join(format!("{name}.md")));
        let path = f.target.in_notebook().map_or_else(|| self.in_project(&f.target).ok(), in_notebook).unwrap_or_default();
        let root = self.project.filter(|_| f.whose == Origin::Project).map(Project::root);
        root.and_then(|r| path.strip_prefix(r).ok()).unwrap_or(&path).display().to_string().replace('\\', "/")
    }

    fn same_as_seen(&self, tray: Origin, id: &str, seen: &str) -> Result<(Proposal, Found), Error> {
        let changed = || {
            Error::Proposal(say!(
                "La propuesta o el archivo cambió desde que lo viste. No toqué nada: revísalo otra vez.",
                "The proposal or the file changed since you saw it. Nothing was touched: review it again."
            ))
        };
        let shown = self.view(tray, id).ok_or_else(changed)?;
        let about = read_text(&self.inside(tray, id)?.join(ABOUT)).and_then(|l| toml::from_str(&l.text).ok()).ok_or_else(changed)?;
        let found = self.found(tray, about, shown.text.clone()).ok_or_else(changed)?;
        if shown.seen == seen { Ok((shown, found)) } else { Err(changed()) }
    }

    fn folder(&self, tray: Origin) -> Option<PathBuf> {
        let folder = self.notebooks.base(tray)?.join(TRAY);
        let safe = tray == Origin::Personal || self.project.is_some_and(|p| files::stays_inside(p.root(), &folder));
        safe.then_some(folder)
    }

    /// The folder of a proposal, which is never a shortcut to somewhere else.
    fn inside(&self, tray: Origin, id: &str) -> Result<PathBuf, Error> {
        let missing = || Error::Unavailable(id.into());
        let folder = self.folder(tray).ok_or_else(missing)?;
        let path = folder.join(id);
        let plain = !id.is_empty() && !id.starts_with('.') && !id.contains(['/', '\\', ':']);
        let links = || [&path, &path.join(ABOUT), &path.join(FILE)].iter().any(|p| p.is_symlink());
        if plain && path.is_dir() && !links() { Ok(path) } else { Err(missing()) }
    }

    /// Never over another one.
    fn write(&self, tray: Origin, name: &str, about: &About, text: &str) -> Result<String, Error> {
        let folder = self.folder(tray).ok_or_else(|| Error::Unavailable(TRAY.into()))?;
        fs::create_dir_all(&folder).map_err(save_error)?;
        // Git only sees what the user accepts.
        only_here(&folder)?;
        for n in 1.. {
            let id = if n == 1 { name.to_string() } else { format!("{name}-{n}") };
            match fs::create_dir(folder.join(&id)) {
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                other => other.map_err(save_error)?,
            }
            // What it is about goes last: without it, a proposal is not complete.
            files::create(&folder.join(&id).join(FILE), text).map_err(save_error)?;
            files::create(&folder.join(&id).join(ABOUT), &about_text(about)?).map_err(save_error)?;
            return Ok(id);
        }
        unreachable!("there is always a free number")
    }

    /// Only the files a proposal has. If someone left something else there, it stays.
    fn remove(&self, tray: Origin, id: &str) -> Result<(), Error> {
        let folder = self.inside(tray, id)?;
        for file in [ABOUT, FILE] {
            match fs::remove_file(folder.join(file)) {
                Err(e) if e.kind() != ErrorKind::NotFound => return Err(save_error(e)),
                _ => {}
            }
        }
        fs::remove_dir(&folder).map_err(save_error)
    }
}

/// Which file it changes: what was said, or what its name and its text tell.
fn guess(new: &NewProposal) -> Result<Target, Error> {
    if let Some(t) = new.target {
        let only = say!(
            "Solo se propone para `piezas/nombre.md`, `prompts/nombre.md`, `INDICE.md`, `arquitectura.toml`, `red.toml` o `contexto/nombre.md`",
            "Proposals can only be for `piezas/name.md`, `prompts/name.md`, `INDICE.md`, `arquitectura.toml`, `red.toml` or `contexto/name.md`"
        );
        return Target::parse(t).ok_or_else(|| {
            Error::Proposal(say!(
                "No puedo proponer cambios a «{t}». {only}, con minúsculas sin acento, números y guiones.",
                "Can't propose changes to `{t}`. {only}, in lowercase without accents, with numbers and hyphens."
            ))
        });
    }
    let path = new.file.replace('\\', "/");
    let mut parts = path.rsplit('/');
    let (file, folder) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
    if let Some(t) = Target::parse(file).or_else(|| Target::parse(&format!("{folder}/{file}"))) {
        return Ok(t);
    }
    let name = file.strip_suffix(".md").filter(|n| is_name(n));
    if is_piece(new.text) {
        return Ok(Target::Piece(Piece::parse(new.text).map_err(Error::Invalid)?.name));
    }
    if new.text.trim_start_matches('\u{feff}').starts_with("+++") {
        let title = Prompt::parse(new.text).map_err(Error::Invalid)?.title;
        return Ok(Target::Prompt(name.map_or_else(|| name_from(&title), String::from)));
    }
    Err(Error::Proposal(say!(
        "No sé qué archivo quieres cambiar. Dilo con `--target`, por ejemplo `--target contexto/arquitectura.md`.",
        "Can't tell which file you want to change. Say it with `--target`, for example `--target contexto/arquitectura.md`."
    )))
}

fn about_text(about: &About) -> Result<String, Error> {
    toml::to_string(about).map_err(|e| Error::Notebook(e.to_string()))
}

fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn save_error(e: std::io::Error) -> Error {
    Error::Proposal(say!("No pude cambiar la bandeja de propuestas: {e}", "Couldn't change the proposals tray: {e}"))
}
