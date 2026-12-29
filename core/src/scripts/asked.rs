//! A script that an agent asks for, with `ai-orchestra run`. The window is what runs it, and only if a person allowed it in this
//! computer. The command and the window decide with the same rules: these. What they tell each other goes through a local
//! connection, never through a file.

use super::agent::{self, AgentText, Outcome};
use super::reviewed::{self, ReviewState};
use super::{Script, ScriptMark, ScriptsView, view};
use crate::project::Project;
use crate::secrets;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Of what one writes. With more, the beginning goes.
const MOST: usize = 2 << 20;

/// What the command asks the window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Ask {
    /// The folder of the project.
    pub project: PathBuf,
    pub id: String,
}

/// What the window answers, one after another. `Started` and `Waits` are not the last one; any other is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Told {
    Refused(Refusal),
    /// It couldn't be run, and why.
    Failed(String),
    Started,
    /// It asks for a password: only a person can answer, there.
    Waits,
    /// It ended or, if it is still running, it is one that stays open. `runs` is how many of its runs were kept, if it is of tests.
    Wrote {
        how: Outcome,
        text: AgentText,
        runs: usize,
    },
    /// The window closed before saying how it ended.
    Closed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Refusal {
    /// The person didn't allow it, which is how it starts.
    Off,
    /// It isn't in the project.
    Gone,
    Careful,
    NeverRead,
    Changed,
    /// What the person says of the scripts can't be read, so nobody knows which ones are delicate.
    Unknown,
    /// That window doesn't have the project.
    NotOpen,
    AlreadyRunning,
}

/// One that an agent may run, as it is now.
#[derive(Debug, Clone, PartialEq)]
pub struct Allowed {
    pub seal: String,
    pub title: String,
    pub marks: Vec<ScriptMark>,
}

/// Whether an agent may run it, seen now.
pub fn asked(p: &Project, personal: &Path, id: &str) -> Result<Allowed, Refusal> {
    // The first thing, so that without permission nothing is said of the scripts.
    if !reviewed::agents_may(p.root(), personal) {
        return Err(Refusal::Off);
    }
    let v = view(p, personal).map_err(|_| Refusal::Unknown)?;
    let script = v.for_an_agent(id)?;
    let seal = reviewed::review(p, personal, id).map_err(|_| Refusal::Unknown)?.seal;
    let title = if script.note.title.is_empty() { &script.name } else { &script.note.title };
    Ok(Allowed { seal, title: title.clone(), marks: script.note.marks.clone() })
}

impl ScriptsView {
    /// The script, if an agent may run it.
    pub fn for_an_agent(&self, id: &str) -> Result<&Script, Refusal> {
        if !self.agents {
            return Err(Refusal::Off);
        }
        if self.notes_error.is_some() {
            return Err(Refusal::Unknown);
        }
        let script = self.scripts.iter().find(|s| s.id == id && !s.gone).ok_or(Refusal::Gone)?;
        if script.note.marks.contains(&ScriptMark::Careful) {
            return Err(Refusal::Careful);
        }
        match script.review {
            ReviewState::Never => Err(Refusal::NeverRead),
            ReviewState::Changed => Err(Refusal::Changed),
            ReviewState::Reviewed => Ok(script),
        }
    }
}

/// What a script writes while an agent waits for it. It stays in memory.
#[derive(Default)]
pub struct Heard {
    wrote: Vec<u8>,
    /// The passwords of what had to go.
    known: Vec<String>,
}

impl Heard {
    pub fn hear(&mut self, wrote: &[u8]) {
        self.wrote.extend_from_slice(wrote);
        if self.wrote.len() > MOST {
            let half = self.wrote.len() / 2;
            let end = self.wrote[half..].iter().position(|b| *b == b'\n').map_or(half, |at| half + at + 1);
            let gone: Vec<u8> = self.wrote.drain(..end).collect();
            self.known.extend(secrets::values(&agent::as_seen(&gone)));
            self.known.sort();
            self.known.dedup();
        }
    }

    /// As an agent gets it: without what looks like a secret, and only the end of it.
    pub fn told(&self) -> AgentText {
        agent::end_of(&agent::as_seen(&self.wrote), &self.known)
    }
}
