//! A script of tests that a person runs from the window. Its tools are told where to leave their report, and when it ends the
//! run is kept as `ai-orchestra tests --save` does. In a terminal there is no pipe to read it from.

use super::SavedRun;
use super::save::{self, MAX_REPORT, now};
use crate::detect::Rules;
use crate::language::say;
use crate::model::Error;
use crate::project::Project;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

/// Some disks keep the time with less detail than the clock.
const MARGIN: u64 = 100;

pub struct Listening {
    /// From where the script runs. The root is the empty string.
    folder: String,
    since: u64,
    /// What goes at the end of each variable, so that the report ends in a file of `place`.
    adds: Vec<(String, String)>,
    files: Vec<PathBuf>,
    /// It goes away with this.
    _place: TempDir,
    wrote: Vec<u8>,
}

/// What is added to a script of tests, as a person reads it. `text` is all that its file has.
pub(crate) fn added(p: &Project, rules: &Rules, text: &str) -> Vec<String> {
    let file = say!("<archivo temporal>", "<temporary file>");
    rules.told(p, text).into_iter().map(|(name, value)| format!("{name}={}", value.replace("{archivo}", &file))).collect()
}

impl Listening {
    /// Just before it runs.
    pub(crate) fn new(p: &Project, folder: &str, text: &str) -> Result<Self, Error> {
        let fail = |e| Error::Tests(say!("No pude preparar dónde queda el reporte: {e}", "Couldn't prepare where the report goes: {e}"));
        let place = tempfile::Builder::new().prefix("ai-orchestra-").tempdir().map_err(fail)?;
        let (mut adds, mut files) = (vec![], vec![]);
        for (name, value) in Rules::load()?.told(p, text) {
            let file = place.path().join(format!("{}.xml", name.to_lowercase()));
            adds.push((name.into(), value.replace("{archivo}", &file.display().to_string())));
            files.push(file);
        }
        Ok(Self { folder: folder.into(), since: now().saturating_sub(MARGIN), adds, files, _place: place, wrote: vec![] })
    }

    pub fn adds(&self) -> &[(String, String)] {
        &self.adds
    }

    /// Some tools only say it in the terminal. It stays in memory.
    pub fn hear(&mut self, wrote: &[u8]) {
        // One more says that it is cut.
        let room = (MAX_REPORT as usize + 1).saturating_sub(self.wrote.len());
        self.wrote.extend_from_slice(&wrote[..wrote.len().min(room)]);
    }

    /// The script ended. Empty if it left nothing that can be understood.
    pub fn keep(self, p: &Project, personal: &Path) -> Result<Vec<SavedRun>, Error> {
        save::after(p, personal, &self.folder, self.since, &self.files, &self.wrote)
    }
}
