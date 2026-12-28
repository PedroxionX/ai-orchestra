//! The scripts of a project: which ones there are and what a person says of each one. **Nothing runs from here**: the browser
//! uses these requests too, and only the window may run something.

use super::{Context, Reply, text};
use app_core::scripts::{self, ScriptNote, ScriptSource, ScriptsView};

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
