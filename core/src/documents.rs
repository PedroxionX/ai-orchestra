//! The project's documents that a person may correct from here: Markdown, seeing first what changes.

use crate::compare::{self, Stretch};
use crate::config::extension;
use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::places;
use crate::project::{FileText, Project};
use serde::Serialize;
use ts_rs::TS;

/// What a person sees before anything is written.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct DocumentReview {
    /// The file that changes. Through a symlink, the one it leads to.
    pub path: String,
    pub before: Vec<Stretch>,
    pub after: Vec<Stretch>,
    pub changes: usize,
}

/// The file that would change, if it may be edited here. The notebook has its own screens, with its own checks.
pub(crate) fn place(p: &Project, path: &str) -> Option<String> {
    let file = p.files.get(path)?;
    let real = file.points_to.as_deref().unwrap_or(&file.path);
    let inside = files::stays_inside(p.root(), &p.root().join(real));
    (inside && is_document(real) && !places::in_notebook(p.root(), real)).then(|| real.into())
}

/// Not `.mdx`: it carries code.
fn is_document(path: &str) -> bool {
    matches!(extension(path), Some("md" | "markdown"))
}

/// Would writing back this text, without touching it, leave the same file?
pub(crate) fn faithful(f: &FileText) -> bool {
    files::fingerprint(f.text.as_bytes()) == f.hash && !f.text.replace("\r\n", "\n").contains('\r')
}

/// `expected` is the fingerprint of what was being edited.
pub fn review(p: &Project, path: &str, text: &str, expected: &str) -> Result<DocumentReview, Error> {
    let (path, before, after) = work_out(p, path, text, expected)?;
    let c = compare::compare(&before, &after);
    Ok(DocumentReview { path, before: c.before, after: c.after, changes: c.changes })
}

/// Writes what was reviewed, in that file only.
pub fn save(p: &Project, path: &str, text: &str, expected: &str) -> Result<(), Error> {
    let (path, before, after) = work_out(p, path, text, expected)?;
    if before == after {
        return Ok(());
    }
    files::edit(&p.root().join(&path), &after)
        .map_err(|e| Error::Document(say!("No pude guardar «{path}»: {e}", "Couldn't save `{path}`: {e}")))
}

fn work_out(p: &Project, path: &str, text: &str, expected: &str) -> Result<(String, String, String), Error> {
    let real = place(p, path)
        .ok_or_else(|| Error::Document(say!("«{path}» no se puede editar desde aquí.", "`{path}` can't be edited from here.")))?;
    let now = p.read(&real)?;
    if now.hash != expected {
        return Err(Error::ChangedOutside(real));
    }
    if !faithful(&now) {
        return Err(Error::Document(say!(
            "«{real}» tiene partes que no son texto, así que no lo edito.",
            "`{real}` has parts that aren't text, so it can't be edited."
        )));
    }
    let after = compare::with_endings_of(&now.text, text);
    Ok((real, now.text, after))
}
