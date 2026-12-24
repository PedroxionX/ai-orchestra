//! The two languages the app writes in. What it says and what it writes in a project go apart: the terminal speaks
//! English, the window Spanish, and each project chooses the one of its documents.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Language {
    #[default]
    #[serde(rename = "es")]
    Spanish,
    #[serde(rename = "en")]
    English,
}

static SPEAKS_ENGLISH: AtomicBool = AtomicBool::new(false);

/// The language of the messages, for the whole program. A program says it once, when it starts.
pub fn speak(l: Language) {
    SPEAKS_ENGLISH.store(l == Language::English, Ordering::Relaxed);
}

pub(crate) fn spoken() -> Language {
    if SPEAKS_ENGLISH.load(Ordering::Relaxed) { Language::English } else { Language::Spanish }
}

impl Language {
    /// As it is written in the settings of a project.
    pub fn parse(code: &str) -> Option<Self> {
        [Language::Spanish, Language::English].into_iter().find(|l| l.code() == code)
    }

    pub fn code(self) -> &'static str {
        self.of("es", "en")
    }

    /// The one of the two in this language.
    pub(crate) fn of<T>(self, spanish: T, english: T) -> T {
        match self {
            Language::Spanish => spanish,
            Language::English => english,
        }
    }
}

/// `format!` with the text in both languages, for a document.
macro_rules! write_in {
    ($language:expr, $spanish:literal, $english:literal $(, $value:expr)* $(,)?) => {
        match $language {
            $crate::language::Language::Spanish => format!($spanish $(, $value)*),
            $crate::language::Language::English => format!($english $(, $value)*),
        }
    };
}

/// `format!` with the text in both languages, for a message.
macro_rules! say {
    ($($text:tt)*) => { $crate::language::write_in!($crate::language::spoken(), $($text)*) };
}

pub(crate) use {say, write_in};
