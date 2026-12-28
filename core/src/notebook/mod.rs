//! Prompts made of free text and reusable pieces, and the final text they produce.

mod assemble;
mod piece;
mod proposals;
mod render;
pub mod showcase;
pub(crate) mod source;
mod store;
mod view;

pub use assemble::{Assembled, BlockView, Library, Part, Preview, Prompt, PromptState, check_piece, preview};
pub use piece::{OptionKind, OptionSpec, Piece, Value, list_of, piece_from_text, with_purpose};
pub use proposals::{Accepted, Broken, NewProposal, Proposal, ProposalRef, Tray, Undo};
pub use render::Values;
pub use store::{Document, Kind, Notebooks, OfferedPiece, Origin, PromptDocument, SaveResult, Stored, Usage, UsedPrompt};
pub use view::{NotebookView, PieceView, PromptView};

use crate::language::say;
use crate::model::Severity;
use serde::Serialize;
use std::fmt;
use ts_rs::TS;

/// The version of the format this program writes. It also opens the earlier ones.
pub const FORMAT: i64 = 1;

/// Something to fix in a prompt or a piece.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Diagnostic {
    pub severity: Severity,
    /// The piece whose file has it, if it is not in the file being read.
    pub piece: Option<String>,
    pub line: Option<u32>,
    pub message: String,
    pub fix: String,
}

impl Diagnostic {
    pub(crate) fn error(line: u32, message: impl Into<String>, fix: impl Into<String>) -> Self {
        Self { severity: Severity::Error, piece: None, line: Some(line), message: message.into(), fix: fix.into() }
    }

    fn warning(message: impl Into<String>, fix: impl Into<String>) -> Self {
        Self { severity: Severity::Warning, piece: None, line: None, message: message.into(), fix: fix.into() }
    }

    /// Marks it as belonging to a piece, unless it already belongs to another inside it.
    fn in_piece(mut self, name: &str) -> Self {
        self.piece.get_or_insert_with(|| name.into());
        self
    }
}

impl fmt::Display for Diagnostic {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match (&self.piece, self.line) {
            (Some(p), Some(l)) => f.write_str(&say!("Pieza `{p}`, línea {l}: ", "Piece `{p}`, line {l}: "))?,
            (Some(p), None) => f.write_str(&say!("Pieza `{p}`: ", "Piece `{p}`: "))?,
            (None, Some(l)) => f.write_str(&say!("Línea {l}: ", "Line {l}: "))?,
            (None, None) => {}
        }
        write!(f, "{}", self.message)?;
        if self.fix.is_empty() { Ok(()) } else { write!(f, " {}", self.fix) }
    }
}

/// Only pieces have a name or options in their header.
pub fn is_piece(text: &str) -> bool {
    let header = text.trim_start_matches('\u{feff}').lines().skip(1).take_while(|l| !l.starts_with("+++"));
    header.into_iter().any(|l| l.starts_with("[opciones") || l.split('=').next().is_some_and(|k| k.trim() == "nombre"))
}

/// A name for a file out of a title: «Rediseñar la pantalla» → `redisenar-la-pantalla`.
pub fn name_from(title: &str) -> String {
    let plain = |c: char| match c {
        'á' | 'à' | 'ä' | 'â' => 'a',
        'é' | 'è' | 'ë' | 'ê' => 'e',
        'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' => 'o',
        'ú' | 'ù' | 'ü' | 'û' => 'u',
        'ñ' => 'n',
        'ç' => 'c',
        c if c.is_ascii_alphanumeric() => c,
        _ => '-',
    };
    let text: String = title.to_lowercase().chars().map(plain).collect();
    let mut name = String::new();
    for word in text.split('-').filter(|w| !w.is_empty()) {
        if !name.is_empty() && name.len() + word.len() > 50 {
            break;
        }
        if !name.is_empty() {
            name.push('-');
        }
        name.extend(word.chars().take(50));
    }
    if name.is_empty() { "sin-titulo".into() } else { name }
}

/// What a piece is, in a word anyone can make up: `contexto`, `terminado-cuando`, `pistas-técnicas`.
pub fn is_purpose(text: &str) -> bool {
    text.chars().count() <= 40
        && text.starts_with(|c: char| c.is_lowercase())
        && !text.ends_with('-')
        && !text.contains("--")
        && text.chars().all(|c| c.is_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Names of pieces and prompts are also file names.
pub fn is_name(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 80
        && text.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !text.starts_with('-')
        && !text.ends_with('-')
}
