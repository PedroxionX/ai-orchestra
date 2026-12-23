//! Everything the notebook's screen shows, in one go.

use super::{Diagnostic, Notebooks, OptionSpec, Origin, Usage, UsedPrompt};
use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct NotebookView {
    pub pieces: Vec<PieceView>,
    pub prompts: Vec<PromptView>,
    pub used: Vec<UsedPrompt>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct PieceView {
    pub name: String,
    pub origin: Origin,
    /// The project has another with the same name, and that one wins.
    pub overridden: bool,
    pub description: String,
    pub purpose: Option<String>,
    pub options: Vec<OptionSpec>,
    /// Who would change if it changes.
    pub uses: Vec<Usage>,
    pub errors: Vec<Diagnostic>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct PromptView {
    pub name: String,
    pub origin: Origin,
    pub title: String,
    pub errors: Vec<Diagnostic>,
}

impl From<&Notebooks> for NotebookView {
    fn from(n: &Notebooks) -> Self {
        let pieces = n.pieces().into_iter().map(|s| {
            let uses = if s.overridden { vec![] } else { n.uses(&s.name) };
            let (description, purpose, options, errors) = match s.content {
                Ok(p) => (p.description, p.purpose, p.options, vec![]),
                Err(e) => (String::new(), None, vec![], e),
            };
            PieceView { name: s.name, origin: s.origin, overridden: s.overridden, description, purpose, options, uses, errors }
        });
        let prompts = n.prompts().into_iter().map(|s| {
            // One with mistakes in its text still has a title.
            let title = s.content.as_ref().ok().map(|p| p.title.clone()).or_else(|| Some(n.prompt(s.origin, &s.name).ok()?.title));
            PromptView {
                title: title.unwrap_or_else(|| s.name.clone()),
                name: s.name,
                origin: s.origin,
                errors: s.content.err().unwrap_or_default(),
            }
        });
        NotebookView { pieces: pieces.collect(), prompts: prompts.collect(), used: n.used() }
    }
}
