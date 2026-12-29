//! What a script wrote, ready to give it to an agent, or to keep it. What looks like a secret is covered in both.

use super::asked::asked;
use super::{named, quoted};
use crate::language::write_in;
use crate::project::Project;
use crate::runs;
use crate::secrets;
use serde::{Deserialize, Serialize};
use std::path::Path;
use ts_rs::TS;

/// The end is what says why it failed.
const LINES: usize = 200;

/// How it went, as its tab says it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case", tag = "state")]
pub enum Outcome {
    Running,
    Good,
    /// The person stopped it.
    Stopped,
    Failed {
        code: u32,
        signal: Option<String>,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AgentText {
    pub text: String,
    /// How many lines of it are covered.
    pub covered: usize,
    /// How many lines of the beginning are left out.
    pub left_out: usize,
}

/// What a terminal would show in the end. A progress bar writes over its own line: only the last thing it wrote is left.
pub(super) fn as_seen(wrote: &[u8]) -> String {
    let text = String::from_utf8_lossy(wrote);
    let last = |line: &str| {
        let line = line.trim_end_matches('\r');
        runs::without_colors(line.rsplit('\r').find(|part| !runs::without_colors(part).trim().is_empty()).unwrap_or_default())
    };
    text.split('\n').map(last).collect::<Vec<_>>().join("\n")
}

/// The end of a text without what looks like a secret. `known` are passwords that another part of it already told.
pub(crate) fn end_of(written: &str, known: &[String]) -> AgentText {
    // Covered before it is cut: what says that something is a secret may be in the part that is left out.
    let (safe, _) = secrets::covered_with(written.trim_end(), known);
    let all: Vec<&str> = safe.trim_matches('\n').lines().collect();
    let left_out = all.len().saturating_sub(LINES);
    let covered = all[left_out..].iter().filter(|x| **x == secrets::hidden()).count();
    AgentText { text: all[left_out..].join("\n"), covered, left_out }
}

/// `written` is all that its tab has. With permission, it says how to run it again.
pub fn for_agent(p: &Project, personal: &Path, id: &str, how: &Outcome, written: &str) -> AgentText {
    let l = p.language();
    let AgentText { text: end, covered, left_out } = end_of(written, &[]);
    let task = match how {
        Outcome::Failed { .. } => l.of(
            "Encuentra por qué falló este script y dime cómo corregirlo.",
            "Find out why this script failed and tell me how to fix it.",
        ),
        _ => l.of(
            "Lee lo que escribió este script y dime si algo anda mal.",
            "Read what this script wrote and tell me if something is wrong.",
        ),
    };
    let yours: String = match asked(p, personal, id) {
        Ok(_) => write_in!(l, "Para correrlo otra vez: `{}`.", "To run it again: `{}`.", order_for(id)),
        Err(_) => l.of("No lo corras tú: lo corro yo.", "Don't run it yourself: I run it.").into(),
    };
    let went = match how {
        Outcome::Running => l.of("Sigue corriendo.", "It is still running.").into(),
        Outcome::Good => l.of("Terminó bien.", "It ended well.").into(),
        Outcome::Stopped => l.of("Lo detuve yo.", "I stopped it.").into(),
        Outcome::Failed { signal: Some(s), .. } => write_in!(l, "Falló: algo lo terminó ({}).", "It failed: something ended it ({}).", s),
        Outcome::Failed { code, .. } => write_in!(l, "Falló con el código {}.", "It failed with code {}.", code),
    };
    // Its file may be gone since it ran.
    let script = named(p, id).ok().map(|f| f.script);
    let mut about = vec![];
    if let Some(s) = &script {
        about.push(write_in!(l, "Orden: `{}`", "Order: `{}`", secrets::cover(&s.command)));
        let folder =
            if s.folder.is_empty() { l.of("la del proyecto", "the one of the project").into() } else { format!("`{}/`", s.folder) };
        about.push(write_in!(l, "Carpeta: {}", "Folder: {}", folder));
    }
    let file = script.as_ref().map_or(id, |s| &s.file);
    about.push(write_in!(l, "Archivo: `{}`", "File: `{}`", file));
    about.push(went);
    let said = if end.is_empty() {
        l.of("No escribió nada.", "It wrote nothing.").into()
    } else {
        let cut = match left_out {
            0 => String::new(),
            n => write_in!(l, "[Faltan {} renglones del principio]\n", "[{} lines of the beginning are missing]\n", n),
        };
        cut + &end
    };
    let wrote = l.of("lo-que-escribio", "what-it-wrote");
    // Nothing that it wrote can close its part.
    let said = said.replace(&format!("</{wrote}"), &format!("<\\/{wrote}"));
    let part = |name: &str, text: &str| format!("<{name}>\n{text}\n</{name}>");
    let text =
        [part(l.of("tarea", "task"), &format!("{task} {yours}")), part("script", &about.join("\n")), part(wrote, &said)].join("\n\n");
    AgentText { text, covered, left_out }
}

/// What an agent writes to ask for one.
pub fn order_for(id: &str) -> String {
    format!("ai-orchestra run {}", quoted(id))
}

/// All that it wrote, for a file that the person chooses.
pub fn to_save(written: &str) -> String {
    secrets::cover(written.trim_end()) + "\n"
}
