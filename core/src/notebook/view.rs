//! Everything the notebook's screen shows, in one go.

use super::{Diagnostic, Notebooks, OptionSpec, Origin, PromptState, Usage, UsedPrompt};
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
    /// What it asks for is seen in Propuestas.
    pub showcase: bool,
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
    pub state: PromptState,
    /// How many pieces it has, and how many words an agent would receive.
    pub pieces: usize,
    pub words: usize,
    pub errors: Vec<Diagnostic>,
}

impl From<&Notebooks> for NotebookView {
    fn from(n: &Notebooks) -> Self {
        let pieces = n.pieces().into_iter().map(|s| {
            let uses = if s.overridden { vec![] } else { n.uses(&s.name) };
            let (description, purpose, showcase, options, errors) = match s.content {
                Ok(p) => (p.description, p.purpose, p.showcase, p.options, vec![]),
                Err(e) => (String::new(), None, false, vec![], e),
            };
            PieceView { name: s.name, origin: s.origin, overridden: s.overridden, description, purpose, showcase, options, uses, errors }
        });
        let library = n.library();
        let prompts = n.prompts().into_iter().map(|s| {
            // One with mistakes in its text still has a title.
            let doc = n.prompt(s.origin, &s.name).ok();
            let result = doc.as_ref().map(|d| super::preview(d.command.as_deref(), &d.body, &library));
            PromptView {
                state: doc.as_ref().map(|d| d.state).unwrap_or_default(),
                title: doc.map_or_else(|| s.name.clone(), |d| d.title),
                name: s.name,
                origin: s.origin,
                pieces: result.as_ref().map_or(0, |r| r.blocks.len()),
                words: result.map_or(0, |r| r.parts.iter().map(|p| p.text.split_whitespace().count()).sum()),
                errors: s.content.err().unwrap_or_default(),
            }
        });
        NotebookView { pieces: pieces.collect(), prompts: prompts.collect(), used: n.used() }
    }
}
