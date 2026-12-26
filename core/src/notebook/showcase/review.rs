//! What a person says about a mockup, version by version, and the text that asks an agent for the next one.

use super::{Delivery, MockupState, Place, Version, folder_of, keep_copy, line, write};
use crate::language::say;
use crate::model::Error;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

const MAX_NOTES: usize = 200;
const MAX_TEXT: usize = 5000;

/// How it is written.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub(super) struct Note {
    #[serde(rename = "texto")]
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    y: Option<f64>,
    #[serde(rename = "en", default, skip_serializing_if = "String::is_empty")]
    on: String,
    #[serde(rename = "ruta", default, skip_serializing_if = "String::is_empty")]
    path: String,
    /// What the agent did about it.
    #[serde(rename = "hizo", default, skip_serializing_if = "Option::is_none")]
    pub did: Option<String>,
}

/// Something to change in a version.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MockupNote {
    pub text: String,
    /// Without one, it is about all of it.
    pub point: Option<MockupPoint>,
    /// What the agent did about it, in the next version.
    pub did: Option<String>,
}

/// A place in the page of a mockup. What it says comes from the mockup itself: it is only text.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MockupPoint {
    /// From 0 to 100, inside what `path` leads to. Without a path, of what was in sight.
    pub x: f64,
    pub y: f64,
    /// What it says there.
    pub on: String,
    /// The way to it from the start of the page.
    pub path: String,
}

impl Note {
    pub(super) fn view(&self) -> MockupNote {
        let point = self.x.zip(self.y).map(|(x, y)| MockupPoint { x, y, on: self.on.clone(), path: self.path.clone() });
        MockupNote { text: self.text.clone(), point, did: self.did.clone() }
    }

    fn of(n: MockupNote) -> Option<Note> {
        let text: String = n.text.trim().chars().take(MAX_TEXT).collect();
        let short = |t: &str, most: usize| line(t).chars().take(most).collect::<String>();
        let point = n.point.filter(|p| p.x.is_finite() && p.y.is_finite());
        let (on, path) = point.as_ref().map(|p| (short(&p.on, 60), short(&p.path, 500))).unwrap_or_default();
        let within = |v: f64| (v.clamp(0.0, 100.0) * 10.0).round() / 10.0;
        (!text.is_empty()).then(|| Note {
            text,
            x: point.as_ref().map(|p| within(p.x)),
            y: point.as_ref().map(|p| within(p.y)),
            on,
            path,
            did: None,
        })
    }

    /// Where it was pointed at, for the agent.
    fn place(&self) -> String {
        match (self.x, self.y) {
            (Some(_), Some(_)) if !self.on.is_empty() => say!(" (Lo señalé en «{}».)", " (I pointed at \"{}\".)", self.on),
            (Some(_), Some(_)) if !self.path.is_empty() => say!(" (Lo señalé en `{}`.)", " (I pointed at `{}`.)", self.path),
            (Some(x), Some(y)) => say!(
                " (Lo señalé a {x:.0} % del ancho y {y:.0} % del alto.)",
                " (I pointed at {x:.0}% of the width and {y:.0}% of the height.)"
            ),
            _ => String::new(),
        }
    }
}

/// What a person decided about a mockup.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct MockupReview {
    pub state: MockupState,
    /// Which version was approved.
    pub approved: Option<u32>,
    /// Why it was discarded.
    pub why: String,
}

fn gone() -> Error {
    Error::Proposal(say!("Ese mockup ya no está. Vuelve a abrir Mockups.", "That mockup is no longer there. Open Mockups again."))
}

/// The agent's files are never touched.
pub fn set_review(place: &Place, review: &MockupReview) -> Result<(), Error> {
    let mut d = place.read().ok_or_else(gone)?;
    let approved = review.approved.filter(|_| review.state == MockupState::Approved);
    if review.state == MockupState::Approved && !approved.is_some_and(|n| n >= 1 && n as usize <= d.versions.len()) {
        return Err(Error::Proposal(say!("Esa versión no existe.", "There is no such version.")));
    }
    d.why = Some(review.why.trim().chars().take(MAX_TEXT).collect::<String>())
        .filter(|w| review.state == MockupState::Discarded && !w.is_empty());
    d.approved = approved;
    d.state = review.state.written();
    // The agent is about to change its files: one delivered by an earlier version of the app has no copy yet.
    if review.state == MockupState::Waiting && !d.last().copied {
        let number = d.versions.len();
        let copied = keep_copy(place, number, d.last());
        d.last_mut().copied = copied;
    }
    write(place, &d)
}

/// All the notes of the last version. The earlier ones already have their answer.
pub fn set_notes(place: &Place, version: u32, notes: Vec<MockupNote>) -> Result<(), Error> {
    let mut d = place.read().ok_or_else(gone)?;
    let state = MockupState::read(&d.state);
    if version as usize != d.versions.len() || !matches!(state, MockupState::Pending | MockupState::Reviewed) {
        return Err(Error::Proposal(say!(
            "Este mockup cambió mientras escribías. No guardé el comentario: revísalo otra vez.",
            "This mockup changed while you were writing. The comment wasn't saved: look at it again."
        )));
    }
    if notes.len() > MAX_NOTES {
        return Err(Error::Proposal(say!("Son demasiados comentarios.", "That is too many comments.")));
    }
    d.last_mut().notes = notes.into_iter().filter_map(Note::of).collect();
    write(place, &d)
}

/// Pairs what the agent says it did with what was asked.
pub(super) fn answer(version: &mut Version, did: &[String]) -> Result<(), Error> {
    let did: Vec<String> = did.iter().map(|t| without_number(&line(t)).to_string()).filter(|t| !t.is_empty()).collect();
    if did.len() != version.notes.len() {
        let asked: String = version.notes.iter().enumerate().map(|(i, n)| format!("\n{}. {}", i + 1, line(&n.text))).collect();
        return Err(Error::Proposal(say!(
            "Di qué hiciste con cada punto, en su orden y con un `--did \"…\"` para cada uno. Son {}, y dijiste {}:{asked}",
            "Say what you did about each point, in order and with a `--did \"…\"` for each one. There are {}, and you said {}:{asked}",
            version.notes.len(),
            did.len()
        )));
    }
    for (note, did) in version.notes.iter_mut().zip(did) {
        note.did = Some(did);
    }
    Ok(())
}

/// `2. Listo` is the same as `Listo`.
fn without_number(text: &str) -> &str {
    let rest = text.trim_start_matches(|c: char| c.is_ascii_digit());
    if rest.len() == text.len() { text } else { rest.strip_prefix(['.', ':', ')']).map_or(text, str::trim_start) }
}

/// What a person copies for their agent: what to correct or, once approved, what to build.
pub(super) fn prompt(place: &Place, d: &Delivery) -> String {
    let title = &d.title;
    let last = d.versions.len();
    if MockupState::read(&d.state) == MockupState::Approved {
        let version = d.approved.map_or(last, |n| n as usize).clamp(1, last);
        return say!(
            "Aprobé el mockup «{title}», versión {version}. Está en `{}`.\n\nConstrúyelo igual, con el estilo y las partes que ya tiene el proyecto. Si algo no se puede hacer así, dímelo antes de cambiarlo.\n",
            "I approved the mockup \"{title}\", version {version}. It is in `{}`.\n\nBuild it just like that, with the style and the parts that the project already has. If something can't be done that way, tell me before changing it.\n",
            folder_of(place, d, version)
        );
    }
    let notes: String =
        d.last().notes.iter().enumerate().map(|(i, n)| format!("{}. {}{}\n", i + 1, n.text.replace('\n', "\n   "), n.place())).collect();
    let did: String = (1..=d.last().notes.len()).map(|i| format!(" --did \"{i}. …\"")).collect();
    let folder = d.folder.as_deref().unwrap_or(&d.file);
    let plain = folder.chars().all(|c| c.is_alphanumeric() || "/-_.".contains(c));
    let path = if plain { folder.to_string() } else { format!("'{}'", folder.replace('\'', "'\\''")) };
    let next = last + 1;
    let kept =
        if d.last().copied { say!("; la versión {last} ya está guardada", "; version {last} is already kept") } else { String::new() };
    say!(
        "Corrige el mockup «{title}». Parte de la versión {last}, que está en `{}`. No empieces otro: lo que no menciono se queda igual.\n\nQué corregir:\n{notes}\nTrabaja sobre `{folder}`{kept}. Al terminar, entrégalo como versión {next} y di qué hiciste con cada punto, en el mismo orden:\n\nai-orchestra mockup {path} --corrects {last}{did}\n",
        "Correct the mockup \"{title}\". Start from version {last}, which is in `{}`. Don't start another one: what I don't mention stays the same.\n\nWhat to correct:\n{notes}\nWork on `{folder}`{kept}. When you finish, deliver it as version {next} and say what you did about each point, in the same order:\n\nai-orchestra mockup {path} --corrects {last}{did}\n",
        folder_of(place, d, last)
    )
}
