//! Which scripts a person already read in this computer, and whether they are still the same. It never travels: with Git,
//! somebody else could approve one for them. What a script has isn't kept, only its fingerprints. Whether the agents may run them
//! is here for the same reason.

use super::{Found, ScriptMark, ScriptSource, named, view};
use crate::detect::Rules;
use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::project::Project;
use crate::runs::Listening;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use ts_rs::TS;

const FOLDER: &str = "reviewed";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    /// Nobody read it in this computer.
    Never,
    /// It isn't what was read.
    Changed,
    Reviewed,
}

/// All that a person has to see before it runs.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ScriptReview {
    pub id: String,
    /// What was seen. It runs only if it is still this.
    pub seal: String,
    pub state: ReviewState,
    pub command: String,
    pub folder: String,
    /// What is added to the order.
    pub adds: Vec<String>,
    pub source: Vec<ScriptSource>,
    /// The lines that weren't there when it was read, by their number in the file.
    pub fresh: Vec<usize>,
    /// How many of the ones that were read are gone.
    pub removed: usize,
    /// Another part of its file changed, and it isn't seen here.
    pub elsewhere: bool,
    /// Somebody took away that it is delicate.
    pub no_longer_careful: bool,
}

/// What runs, word by word and with nothing in between: no alias of a shell can change it.
#[derive(Debug, Clone, PartialEq)]
pub struct Order {
    pub words: Vec<String>,
    pub folder: PathBuf,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    /// For whoever opens the file: its name doesn't say it.
    project: String,
    /// The person lets the agents run the ones that they read.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    agents: bool,
    scripts: Vec<Read>,
}

#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(default)]
struct Read {
    id: String,
    seal: String,
    /// The order and its folder.
    order: String,
    careful: bool,
    lines: Vec<String>,
}

fn print(text: &str) -> String {
    files::fingerprint(text.as_bytes())[..16].into()
}

fn lines(source: &[ScriptSource]) -> impl Iterator<Item = (usize, String)> {
    source.iter().flat_map(|part| part.text.lines().enumerate().map(|(n, l)| (part.line + n, print(l))))
}

fn read_now(f: &Found, careful: bool) -> Read {
    let order = files::fingerprint(format!("{:?} {:?}", f.words, f.script.folder).as_bytes());
    Read {
        id: f.script.id.clone(),
        seal: files::fingerprint(format!("{order} {}", files::fingerprint(f.all.as_bytes())).as_bytes()),
        order,
        careful,
        lines: lines(&f.source).map(|(_, l)| l).collect(),
    }
}

fn state(before: Option<&Read>, now: &Read) -> ReviewState {
    match before {
        None => ReviewState::Never,
        // Being more careful than before needs no reading.
        Some(b) if b.seal == now.seal && (now.careful || !b.careful) => ReviewState::Reviewed,
        Some(_) => ReviewState::Changed,
    }
}

pub(super) struct Reviews(HashMap<String, Read>);

impl Reviews {
    /// If it can't be read, everything has to be read again.
    pub fn of(p: &Project, personal: &Path) -> Self {
        Self(load(p.root(), personal).unwrap_or_default().scripts.into_iter().map(|r| (r.id.clone(), r)).collect())
    }

    pub fn state(&self, f: &Found, careful: bool) -> ReviewState {
        state(self.0.get(&f.script.id), &read_now(f, careful))
    }
}

fn is(mark: ScriptMark, p: &Project, personal: &Path, id: &str) -> Result<bool, Error> {
    let seen = view(p, personal)?;
    if let Some(why) = seen.notes_error {
        // Without what the person says of it, nobody knows whether it is delicate.
        return Err(Error::Script(why));
    }
    Ok(seen.scripts.iter().any(|s| s.id == id && s.note.marks.contains(&mark)))
}

/// For one of tests: what makes its report get here, to hand over with the order. `None` in the others.
pub fn listen(p: &Project, personal: &Path, id: &str) -> Result<Option<Listening>, Error> {
    if !is(ScriptMark::Tests, p, personal, id)? {
        return Ok(None);
    }
    let found = named(p, id)?;
    Listening::new(p, &found.script.folder, &found.all).map(Some)
}

pub fn review(p: &Project, personal: &Path, id: &str) -> Result<ScriptReview, Error> {
    let found = named(p, id)?;
    let now = read_now(&found, is(ScriptMark::Careful, p, personal, id)?);
    let adds = if is(ScriptMark::Tests, p, personal, id)? { found.adds(p, &Rules::load()?) } else { vec![] };
    let before = load(p.root(), personal)?.scripts.into_iter().find(|r| r.id == id);
    let state = state(before.as_ref(), &now);
    let (mut fresh, mut removed, mut elsewhere, mut no_longer_careful) = (vec![], 0, false, false);
    if let (ReviewState::Changed, Some(b)) = (state, &before) {
        let mut known: HashMap<&str, usize> = HashMap::new();
        for l in &b.lines {
            *known.entry(l).or_default() += 1;
        }
        for (n, l) in lines(&found.source) {
            match known.get_mut(l.as_str()).filter(|left| **left > 0) {
                Some(left) => *left -= 1,
                None => fresh.push(n),
            }
        }
        removed = known.values().sum();
        no_longer_careful = b.careful && !now.careful;
        elsewhere = b.seal != now.seal && b.order == now.order && b.lines == now.lines;
    }
    let (command, folder) = (found.script.command, found.script.folder);
    Ok(ScriptReview {
        id: id.into(),
        seal: now.seal,
        state,
        command,
        folder,
        adds,
        source: found.source,
        fresh,
        removed,
        elsewhere,
        no_longer_careful,
    })
}

/// What to run, if it is still what the person saw. `read` is that they say now that they read it.
pub fn to_run(p: &Project, personal: &Path, id: &str, seal: &str, read: bool) -> Result<Order, Error> {
    let found = named(p, id)?;
    let now = read_now(&found, is(ScriptMark::Careful, p, personal, id)?);
    let mut saved = load(p.root(), personal)?;
    let known = state(saved.scripts.iter().find(|r| r.id == id), &now) == ReviewState::Reviewed;
    if now.seal != seal || !(read || known) {
        return Err(Error::Script(say!(
            "«{}» cambió desde que lo leíste. No corrí nada: léelo otra vez.",
            "`{}` changed since you read it. Nothing ran: read it again.",
            found.script.name
        )));
    }
    if !known {
        saved.scripts.retain(|r| r.id != id);
        saved.scripts.push(now);
        save(p.root(), personal, saved)?;
    }
    Ok(Order { words: found.words, folder: p.root().join(&found.script.folder) })
}

/// If it can't be known, they may not.
pub fn agents_may(root: &Path, personal: &Path) -> bool {
    load(root, personal).is_ok_and(|s| s.agents)
}

/// Whether they may in any project of this computer.
pub fn some_allowed(personal: &Path) -> bool {
    let Ok(all) = fs::read_dir(personal.join(FOLDER)) else { return false };
    all.flatten().filter_map(|f| fs::read_to_string(f.path()).ok()).any(|text| toml::from_str::<Saved>(&text).is_ok_and(|s| s.agents))
}

pub fn allow_agents(p: &Project, personal: &Path, allowed: bool) -> Result<(), Error> {
    let mut saved = load(p.root(), personal)?;
    saved.agents = allowed;
    save(p.root(), personal, saved)
}

/// The person says so in this computer. If somebody takes it away later, it has to be read again.
pub(super) fn is_delicate(p: &Project, personal: &Path, id: &str) -> Result<(), Error> {
    let mut saved = load(p.root(), personal)?;
    match saved.scripts.iter_mut().find(|r| r.id == id && !r.careful) {
        Some(r) => r.careful = true,
        None => return Ok(()),
    }
    save(p.root(), personal, saved)
}

fn file(root: &Path, personal: &Path) -> PathBuf {
    personal.join(FOLDER).join(format!("{}.toml", print_of(root)))
}

fn print_of(root: &Path) -> String {
    files::fingerprint(root.as_os_str().as_encoded_bytes())[..16].into()
}

fn load(root: &Path, personal: &Path) -> Result<Saved, Error> {
    let file = file(root, personal);
    let fail = |e: &dyn std::fmt::Display| {
        Error::Script(say!(
            "No pude leer qué scripts ya revisaste, en {}: {e}",
            "Couldn't read which scripts you already reviewed, in {}: {e}",
            file.display()
        ))
    };
    match fs::read_to_string(&file) {
        Ok(text) => toml::from_str(&text).map_err(|e| fail(&e.message())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Saved::default()),
        Err(e) => Err(fail(&e)),
    }
}

fn save(root: &Path, personal: &Path, mut saved: Saved) -> Result<(), Error> {
    let fail = |e: &dyn std::fmt::Display| {
        Error::Script(say!("No pude guardar lo que decidiste de los scripts: {e}", "Couldn't save what you decided about the scripts: {e}"))
    };
    saved.project = root.display().to_string();
    let text = toml::to_string(&saved).map_err(|e| fail(&e))?;
    files::replace(&file(root, personal), &text).map_err(|e| fail(&e))
}
