//! Prompts made of free text and reusable pieces, and the final text they produce.

mod assemble;
mod piece;
mod render;
mod source;
mod store;

pub use assemble::{Assembled, Library, Prompt, check_piece};
pub use piece::{OptionKind, OptionSpec, Piece, Value, list_of};
pub use store::{Document, Kind, Notebooks, Origin, PROJECT_FOLDER, Stored, Usage};

use crate::model::Severity;
use serde::Serialize;
use std::fmt;

/// The version of the format this program writes. It also opens the earlier ones.
pub const FORMAT: i64 = 1;

/// Something to fix in a prompt or a piece.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Diagnostic {
    pub severity: Severity,
    /// The piece whose file has it, if it is not in the file being read.
    pub piece: Option<String>,
    pub line: Option<u32>,
    pub message: String,
    pub fix: String,
}

impl Diagnostic {
    fn error(line: u32, message: impl Into<String>, fix: impl Into<String>) -> Self {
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
            (Some(p), Some(l)) => write!(f, "Pieza `{p}`, línea {l}: ")?,
            (Some(p), None) => write!(f, "Pieza `{p}`: ")?,
            (None, Some(l)) => write!(f, "Línea {l}: ")?,
            (None, None) => {}
        }
        write!(f, "{}", self.message)?;
        if self.fix.is_empty() { Ok(()) } else { write!(f, " {}", self.fix) }
    }
}

/// Names of pieces and prompts are also file names.
pub fn is_name(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 80
        && text.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !text.starts_with('-')
        && !text.ends_with('-')
}
