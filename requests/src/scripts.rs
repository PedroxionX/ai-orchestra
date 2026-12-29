//! The scripts of a project: which ones there are and what a person says of each one. **Nothing runs from here**: the browser
//! uses these requests too, and only the window may run something.

use super::{App, Context, Reply, text};
use app_core::Project;
use app_core::runs::Listening;
use app_core::scripts::{self, AgentText, Order, Outcome, ScriptNote, ScriptReview, ScriptSource, ScriptsView};
use std::path::Path;

pub(super) fn scripts(app: &Context) -> Reply<ScriptsView> {
    let personal = app.personal();
    scripts::view(app.project()?, personal.folder()).map_err(text)
}

/// All that would run, to read it.
pub(super) fn script_source(app: &Context, id: String) -> Reply<Vec<ScriptSource>> {
    scripts::source(app.project()?, &id).map_err(text)
}

pub(super) fn note_script(app: &Context, id: String, note: ScriptNote) -> Reply<()> {
    let personal = app.personal();
    scripts::note(app.project()?, personal.folder(), &id, note).map_err(text)
}

/// A file that wasn't recognized. Returns how it is identified.
pub(super) fn choose_script(app: &Context, path: String) -> Reply<String> {
    let personal = app.personal();
    scripts::choose(app.project()?, personal.folder(), &path).map_err(text)
}

pub(super) fn forget_script(app: &Context, id: String) -> Reply<()> {
    let personal = app.personal();
    scripts::forget(app.project()?, personal.folder(), &id).map_err(text)
}

/// Not among the requests: only the window has where to run it. The project is read again, because what was seen must be what is there.
impl App {
    pub fn review_script(&self, project: &Path, id: &str) -> Reply<ScriptReview> {
        let project = Project::open(project).map_err(text)?;
        scripts::review(&project, self.personal().folder(), id).map_err(text)
    }

    /// `read` is that the person says now that they read it.
    /// With one of tests, what makes its report get here.
    pub fn script_to_run(&self, project: &Path, id: &str, seal: &str, read: bool) -> Reply<(Order, Option<Listening>)> {
        let project = Project::open(project).map_err(text)?;
        let personal = self.personal();
        let order = scripts::to_run(&project, personal.folder(), id, seal, read).map_err(text)?;
        Ok((order, scripts::listen(&project, personal.folder(), id).map_err(text)?))
    }

    /// How many runs it left. The project is read again: the tests may have changed it.
    pub fn keep_run(&self, project: &Path, listening: Listening) -> Reply<usize> {
        let project = Project::open(project).map_err(text)?;
        let personal = self.personal().folder().to_path_buf();
        listening.keep(&project, &personal).map(|runs| runs.len()).map_err(text)
    }

    pub fn script_for_agent(&self, project: &Path, id: &str, how: &Outcome, written: &str) -> Reply<AgentText> {
        Ok(scripts::for_agent(&Project::open(project).map_err(text)?, id, how, written))
    }
}
