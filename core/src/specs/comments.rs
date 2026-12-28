//! What a person says about a line of a document, and the prompt that asks an agent to correct it.
//! It lives in the `.ai-orchestra/` of the project or, if there is none, in their personal folder.

use super::{DocumentState, Reading, Spec, SpecKit, SpecRole, SpecsView, kits, view};
use crate::files;
use crate::kept;
use crate::language::{Language, say, write_in};
use crate::model::Error;
use crate::notebook::Library;
use crate::paths;
use crate::project::{Project, is_markdown, with_slashes};
use crate::specs::prepare::{PreparedStep, folder_of_kit, from, with_pieces};
use pulldown_cmark::HeadingLevel;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

pub(crate) const FOLDER: &str = "comentarios";

/// The ones of a folder with Spec Kit. It is the same file if the project is opened from a folder above.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    /// For whoever opens the file in the personal folder: its name doesn't say it.
    #[serde(skip_serializing_if = "String::is_empty")]
    project: String,
    comments: Vec<Stored>,
}

#[derive(Clone, Serialize, Deserialize)]
struct Stored {
    id: String,
    /// From the folder that has `.specify`.
    document: String,
    line: usize,
    /// All that the line said, to find it if it moves.
    quote: String,
    #[serde(default)]
    under: Option<String>,
    text: String,
    /// Its line changed and the person said that it still applies.
    #[serde(default)]
    kept: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Comment {
    pub id: String,
    /// The document, in the project.
    pub path: String,
    pub state: CommentState,
    /// Where its line is now. `None` if no line says that anymore.
    pub line: Option<usize>,
    /// What the line said, or says.
    pub quote: String,
    /// The title above it.
    pub under: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum CommentState {
    Placed,
    /// No line says that anymore. It waits: the agent may have corrected it already.
    Changed,
    /// The same, but the person said that it still applies.
    Kept,
    /// Its document isn't there now.
    Gone,
}

impl Comment {
    /// Whether it goes in the prompt.
    pub fn counts(&self) -> bool {
        matches!(self.state, CommentState::Placed | CommentState::Kept)
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct NewComment {
    pub path: String,
    pub line: usize,
    /// What the line said when the person chose it.
    pub quote: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum CommentChange {
    Text(String),
    /// It still applies, even if its line changed.
    Keep,
    Remove,
}

/// A document to correct with what was said about it.
#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct FixRequest {
    pub path: String,
    pub pieces: Vec<String>,
}

/// All of them, by document and then by line. `personal` is the user's folder.
pub fn comments(p: &Project, personal: &Path) -> Result<Vec<Comment>, Error> {
    let mut list = vec![];
    for kit in kits(p) {
        list.extend(of_kit(p, personal, &kit)?);
    }
    Ok(list)
}

/// It is saved even if the line has just changed: then it waits, but nothing that was written is lost.
pub fn add_comment(p: &Project, personal: &Path, new: &NewComment) -> Result<(), Error> {
    let v = view(p);
    let (kit, _) = spec_with(&v, &new.path).ok_or_else(|| Error::Unavailable(new.path.clone()))?;
    let (text, quote) = (clean(&new.text), new.quote.trim_end());
    if text.is_empty() || quote.trim().is_empty() || quote.contains('\n') {
        return Err(Error::Comment(say!(
            "Un comentario necesita algo escrito, y un renglón que diga algo.",
            "A comment needs a text, and a line that says something."
        )));
    }
    let mut stored = Stored {
        id: String::new(),
        document: from(&kit.folder, &new.path),
        line: new.line.max(1),
        quote: quote.into(),
        under: None,
        text,
        kept: false,
    };
    let (_, line, under) = place(p, &new.path, &stored);
    (stored.line, stored.under) = (line.unwrap_or(stored.line), under);
    let (file, mut saved) = load(p, personal, &kit.folder)?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let seed = format!("{now} {} {} {}", saved.comments.len(), stored.document, stored.text);
    // Never used again, so an old screen can't change another one by mistake.
    stored.id = files::fingerprint(seed.as_bytes())[..16].into();
    saved.comments.push(stored);
    save(&file, &saved)
}

pub fn change_comment(p: &Project, personal: &Path, id: &str, change: &CommentChange) -> Result<(), Error> {
    for kit in kits(p) {
        let (file, mut saved) = load(p, personal, &kit)?;
        let Some(at) = saved.comments.iter().position(|c| c.id == id) else { continue };
        match change {
            CommentChange::Text(text) if clean(text).is_empty() => {
                return Err(Error::Comment(say!("El comentario quedó vacío.", "The comment is empty.")));
            }
            CommentChange::Text(text) => saved.comments[at].text = clean(text),
            CommentChange::Keep => saved.comments[at].kept = true,
            CommentChange::Remove => drop(saved.comments.remove(at)),
        }
        return save(&file, &saved);
    }
    // Another window took it away: if that is what was wanted, it is done.
    match change {
        CommentChange::Remove => Ok(()),
        _ => Err(Error::Comment(say!("Ese comentario ya no está.", "That comment is no longer there."))),
    }
}

/// A prompt that asks to correct a document. It has no command: Spec Kit has none for this.
pub fn prepare_fix(p: &Project, personal: &Path, library: &Library, asked: &FixRequest) -> Result<PreparedStep, Error> {
    let v = view(p);
    let (kit, spec) = spec_with(&v, &asked.path).ok_or_else(|| Error::Unavailable(asked.path.clone()))?;
    let path = from(&kit.folder, &asked.path);
    let (ready, waiting): (Vec<_>, Vec<_>) =
        of_kit(p, personal, &kit.folder)?.into_iter().filter(|c| c.path == asked.path).partition(Comment::counts);
    if ready.is_empty() {
        return Err(Error::Comment(if waiting.is_empty() {
            say!("Todavía no hay comentarios en `{path}`.", "There are no comments on `{path}` yet.")
        } else {
            say!(
                "Los comentarios de `{path}` esperan: su línea cambió, y falta decir si siguen haciendo falta.",
                "The comments on `{path}` are waiting: their line changed, and nobody has said if they still apply."
            )
        }));
    }
    let l = p.language();
    let role = spec.documents.iter().find(|d| d.path == asked.path).and_then(|d| d.role);
    let mut task = [
        folder_of_kit(kit, l),
        write_in!(
            l,
            "Corrige `{}` según mis comentarios. Cambia solo lo que piden y deja lo demás igual.",
            "Correct `{}` following my comments. Change only what they ask for and leave the rest as it is.",
            path
        ),
    ]
    .into_iter()
    .filter(|t| !t.is_empty())
    .collect::<Vec<_>>()
    .join(" ");
    let others = affected(spec, role);
    if !others.is_empty() {
        let list = listed(&others, l);
        task += &write_in!(
            l,
            " Si algo obliga a cambiar {}, dímelo y no lo toques.",
            " If something makes it necessary to change {}, tell me and leave it alone.",
            list
        );
    }
    let said: Vec<String> = ready.iter().enumerate().map(|(n, c)| entry(n + 1, c, l)).collect();
    let title = l.of("Comentarios", "Comments");
    let (body, preview) = with_pieces(None, vec![task, own_piece("instrucciones", title, &said.join("\n\n"))], 1, &asked.pieces, library)?;
    let what = match role {
        Some(SpecRole::Spec) => l.of("la spec", "the spec").into(),
        Some(SpecRole::Plan) => l.of("el plan", "the plan").into(),
        Some(SpecRole::Tasks) => l.of("las tareas", "the tasks").into(),
        None => from(&spec.folder, &asked.path),
    };
    let title = write_in!(l, "Corregir {}: {}", "Correct {}: {}", what, spec.name);
    Ok(PreparedStep { title, command: None, body, preview })
}

fn spec_with<'a>(v: &'a SpecsView, document: &str) -> Option<(&'a SpecKit, &'a Spec)> {
    v.kits.iter().find_map(|k| Some((k, k.specs.iter().find(|s| s.documents.iter().any(|d| d.path == document))?)))
}

/// The main documents that come out of this one. Of the others it isn't known, so they are all of them.
fn affected(spec: &Spec, role: Option<SpecRole>) -> Vec<&str> {
    let written = spec.documents.iter().filter(|d| d.state == DocumentState::Written);
    written.filter(|d| d.role.is_some() && d.role > role).map(|d| paths::name(&d.path)).collect()
}

/// `a`, `b` o `c`.
fn listed(names: &[&str], l: Language) -> String {
    let quoted: Vec<_> = names.iter().map(|n| format!("`{n}`")).collect();
    match &quoted[..] {
        [rest @ .., last] if !rest.is_empty() => format!("{} {} {last}", rest.join(", "), l.of("o", "or")),
        _ => quoted.concat(),
    }
}

/// The line as it is, and then what the person said. Both stay inside the item of the list.
fn entry(n: usize, c: &Comment, l: Language) -> String {
    let start = format!("{n}. ");
    let under = c.under.as_ref();
    let head = match (c.line, under) {
        (Some(line), Some(t)) => write_in!(l, "Línea {}, en «{}»:", "Line {}, in \"{}\":", line, t),
        (Some(line), None) => write_in!(l, "Línea {}:", "Line {}:", line),
        (None, Some(t)) => {
            write_in!(l, "En «{}», una línea que ya cambió y antes decía:", "In \"{}\", a line that has changed since and used to say:", t)
        }
        (None, None) => write_in!(l, "Una línea que ya cambió y antes decía:", "A line that has changed since and used to say:"),
    };
    let pad = " ".repeat(start.len());
    let text: Vec<String> = c.text.lines().map(|t| if t.is_empty() { String::new() } else { format!("{pad}{t}") }).collect();
    format!("{start}{head}\n{pad}> {}\n\n{}", c.quote.trim(), text.join("\n"))
}

/// Its fence is longer than any inside, so nothing that was written can close it.
pub(crate) fn own_piece(purpose: &str, title: &str, text: &str) -> String {
    let longest = text.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat(longest.max(2) + 1);
    // A title with them would not open it.
    let title = title.replace('`', "'");
    format!("{}\n{text}\n{fence}", format!("{fence}pieza-propia {purpose} {title}").trim_end())
}

fn clean(text: &str) -> String {
    text.replace("\r\n", "\n").trim().into()
}

fn of_kit(p: &Project, personal: &Path, kit: &str) -> Result<Vec<Comment>, Error> {
    let mut list: Vec<Comment> = vec![];
    for c in load(p, personal, kit)?.1.comments {
        let path = paths::join(kit, &c.document).unwrap_or_else(|| c.document.clone());
        let (state, line, under) = place(p, &path, &c);
        list.push(Comment { id: c.id, path, state, line, quote: c.quote, under, text: c.text });
    }
    list.sort_by(|a, b| (&a.path, a.line.is_none(), a.line).cmp(&(&b.path, b.line.is_none(), b.line)));
    Ok(list)
}

/// Where its line is now, and under which title. If several say the same, first the ones under the same title and then the closest.
fn place(p: &Project, path: &str, c: &Stored) -> (CommentState, Option<usize>, Option<String>) {
    let Ok(file) = p.read(path) else { return (CommentState::Gone, None, c.under.clone()) };
    let read = is_markdown(path).then(|| Reading::of(&file.text));
    let mut at = 0;
    let mut same = vec![];
    for (n, whole) in file.text.split_inclusive('\n').enumerate() {
        if whole.trim_end() == c.quote.trim_end() {
            same.push((n + 1, read.as_ref().and_then(|r| r.title_above(at..at + whole.len()))));
        }
        at += whole.len();
    }
    match same.into_iter().min_by_key(|(line, under)| (*under != c.under, line.abs_diff(c.line))) {
        Some((line, under)) => (CommentState::Placed, Some(line), under),
        None => (if c.kept { CommentState::Kept } else { CommentState::Changed }, None, c.under.clone()),
    }
}

impl Reading<'_> {
    /// The closest title above a line. The document's own says nothing, and neither does the one of another title.
    fn title_above(&self, line: std::ops::Range<usize>) -> Option<String> {
        if self.headings.iter().any(|h| line.contains(&h.at)) {
            return None;
        }
        let above = self.headings.iter().rfind(|h| h.at < line.start && h.level != HeadingLevel::H1)?;
        Some(above.text.trim().into()).filter(|t: &String| !t.is_empty())
    }
}

fn load(p: &Project, personal: &Path, kit: &str) -> Result<(PathBuf, Saved), Error> {
    let folder = if kit.is_empty() { p.root().to_path_buf() } else { p.root().join(kit) };
    let name = &files::fingerprint(folder.as_os_str().as_encoded_bytes())[..16];
    let mine = personal.join(FOLDER).join(format!("{name}.toml"));
    // In the closest project that has where: the same one, wherever it is opened from.
    let here = folder.ancestors().take_while(|a| a.starts_with(p.root())).find_map(|a| {
        let within = with_slashes(folder.strip_prefix(a).ok()?);
        let name =
            if within.is_empty() { "specs.toml".into() } else { format!("specs-{}.toml", &files::fingerprint(within.as_bytes())[..12]) };
        Some(kept::folder(a, FOLDER)?.join(name))
    });
    // They are the person's words: if they can't be read, nothing is written over them.
    let join = |all: &mut Saved, more: Saved| {
        for c in more.comments {
            if !all.comments.iter().any(|x| x.id == c.id) {
                all.comments.push(c);
            }
        }
    };
    let (file, mut saved) = kept::load(mine.clone(), here, join, |file, e| {
        Error::Comment(say!("No pude leer tus comentarios, en {}: {e}", "Couldn't read your comments, in {}: {e}", file.display()))
    })?;
    // In the project it would say where it is in this computer.
    saved.project = if file == mine { folder.display().to_string() } else { String::new() };
    Ok((file, saved))
}

fn save(file: &Path, saved: &Saved) -> Result<(), Error> {
    let fail = |e: &dyn std::fmt::Display| Error::Save(format!("{}: {e}", file.display()));
    let text = toml::to_string(saved).map_err(|e| fail(&e))?;
    kept::write(file, &text).map_err(|e| fail(&e))
}
