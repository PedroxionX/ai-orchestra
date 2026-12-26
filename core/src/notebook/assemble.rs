//! Turns a prompt into the text that gets copied. The window, the web and the terminal all use this.

use super::piece::{OptionKind, Piece, Value};
use super::render::{self, Values};
use super::source::{self, Block, Entry, File, Raw, Segment};
use super::{Diagnostic, is_name, showcase};
use crate::language::say;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

/// The tag of what the user writes outside any piece.
const TASK: &str = "tarea";
/// The tags of the files it carries.
const OUTSIDE_FILE: &str = "archivo-externo";
const PROJECT_FILE: &str = "archivo-del-proyecto";
/// The tag of what the application adds at the end.
const CLOSING: &str = "al-terminar";

#[derive(Debug, Clone, PartialEq)]
pub struct Prompt {
    pub title: String,
    /// What the agent runs, such as `/speckit-plan`. It goes first and without a tag, or the agent wouldn't notice it.
    pub command: Option<String>,
    pub state: PromptState,
    body: Vec<Segment>,
}

/// Whether it is still to be used. It is written in the header, as `estado`; the file never moves, because others link to it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum PromptState {
    #[default]
    Active,
    /// It is used many times: finishing with it does not archive it.
    Kept,
    Archived,
}

impl PromptState {
    /// As it is written in the header. An active one says nothing.
    pub(super) fn word(self) -> Option<&'static str> {
        match self {
            PromptState::Active => None,
            PromptState::Kept => Some("conservado"),
            PromptState::Archived => Some("archivado"),
        }
    }

    fn read(word: &str) -> Option<PromptState> {
        [PromptState::Kept, PromptState::Archived].into_iter().find(|s| s.word() == Some(word))
    }
}

/// The pieces that can be used, by name. A broken one keeps its errors, to explain them where it is used.
#[derive(Debug, Clone, Default)]
pub struct Library {
    pieces: BTreeMap<String, Result<Piece, Vec<Diagnostic>>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Assembled {
    /// Each part inside a tag that says what it is. Ends with a line break, and never has marks of the format.
    pub text: String,
    /// The same without tags.
    pub plain: String,
    /// The pieces it used, also the ones inside others.
    pub pieces: Vec<String>,
}

impl Prompt {
    pub fn parse(text: &str) -> Result<Prompt, Vec<Diagnostic>> {
        let source = source::parse(text)?;
        let (mut title, mut command, mut state) = (None, None, PromptState::Active);
        let mut errors = vec![];
        for e in &source.header {
            match (e.key.as_str(), &e.value) {
                ("formato", _) => {}
                ("titulo", Raw::Text(t)) if !t.trim().is_empty() => title = Some(t.trim().to_string()),
                ("titulo", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("El título debe ser un texto entre comillas.", "The title must be a text in quotes."),
                    "",
                )),
                ("comando", Raw::Text(t)) if is_command(t) => command = Some(t.clone()),
                ("comando", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!(
                        "El comando debe ser una sola palabra que empiece con un signo.",
                        "The command must be a single word that starts with a sign."
                    ),
                    say!(
                        "Escríbelo como se lo pides a tu agente: `comando = \"/speckit-plan\"`.",
                        "Write it as you ask your agent for it: `comando = \"/speckit-plan\"`."
                    ),
                )),
                ("estado", value) => match value {
                    Raw::Text(t) if PromptState::read(t).is_some() => state = PromptState::read(t).unwrap_or_default(),
                    _ => errors.push(Diagnostic::error(
                        e.line,
                        say!("Ese estado no existe.", "There is no such state."),
                        say!(
                            "Escribe `estado = \"archivado\"` o `estado = \"conservado\"`, o quita el renglón.",
                            "Write `estado = \"archivado\"` or `estado = \"conservado\"`, or take the line out."
                        ),
                    )),
                },
                (other, _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("No conozco `{other}` en un prompt.", "Unknown key in a prompt: `{other}`."),
                    say!("Puedes usar: formato, titulo, comando y estado.", "You can use: formato, titulo, comando and estado."),
                )),
            }
        }
        if title.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(
                1,
                say!("Falta el título.", "The title is missing."),
                say!("Agrega `titulo = \"…\"` al encabezado.", "Add `titulo = \"…\"` to the header."),
            ));
        }
        match title {
            Some(title) if errors.is_empty() => Ok(Prompt { title, command, state, body: source.body }),
            _ => Err(errors),
        }
    }

    pub fn uses(&self, piece: &str) -> bool {
        uses(&self.body, piece)
    }

    pub fn assemble(&self, library: &Library) -> Result<Assembled, Vec<Diagnostic>> {
        let mut work = Work::new(library);
        let parts: Vec<Written> = self.body.iter().map(|s| work.expand(s, None)).collect();
        let Written { plain, tagged } = Written::join(&parts);
        if work.errors.is_empty() && plain.is_empty() && self.command.is_none() {
            work.errors.push(Diagnostic::error(
                1,
                say!("El prompt está vacío.", "The prompt is empty."),
                say!("Escribe algo después del encabezado.", "Write something after the header."),
            ));
        }
        if !work.errors.is_empty() {
            return Err(work.errors);
        }
        let command = self.command.as_deref();
        Ok(Assembled { text: after(command, tagged), plain: after(command, plain), pieces: work.used })
    }
}

/// One word, as a person writes it to an agent. A letter would make it look like part of the text, and `<` like a tag.
pub(super) fn is_command(text: &str) -> bool {
    let sign = |c: char| c.is_ascii_punctuation();
    text.len() <= 100
        && text.starts_with(sign)
        && text.len() > 1
        && !text.contains(|c: char| c.is_whitespace() || c.is_control() || "<>`".contains(c))
}

/// In the same line: what follows is what the command receives.
fn after(command: Option<&str>, text: String) -> String {
    match command {
        Some(c) if text.is_empty() => format!("{c}\n"),
        Some(c) => format!("{c} {text}\n"),
        None => text + "\n",
    }
}

/// What a part says, alone and with tags. Both are empty if it says nothing.
#[derive(Debug, Clone, Default)]
struct Written {
    plain: String,
    tagged: String,
}

impl Written {
    fn untagged(text: String) -> Written {
        Written { tagged: text.clone(), plain: text }
    }

    /// Each part is its own paragraph. A piece may produce nothing.
    fn join(parts: &[Written]) -> Written {
        let all = |text: fn(&Written) -> &str| parts.iter().map(text).filter(|t| !t.is_empty()).collect::<Vec<_>>().join("\n\n");
        Written { plain: all(|w| &w.plain), tagged: all(|w| &w.tagged) }
    }

    /// Puts it inside a tag. What it says is never touched: if it already has that tag, ours is the one that changes.
    fn inside(self, tag: &str, attribute: Option<(&str, &str)>) -> Written {
        if self.plain.is_empty() {
            return self;
        }
        let text = self.plain.to_lowercase();
        let mut names = std::iter::once(tag.to_string()).chain((2..).map(|n| format!("{tag}-{n}")));
        let tag = names.find(|t| !has_tag(&text, t)).expect("there is always a free number");
        let attribute = attribute.map(|(name, value)| format!(" {name}=\"{}\"", escaped(value))).unwrap_or_default();
        Written { tagged: format!("<{tag}{attribute}>\n{}\n</{tag}>", self.tagged), plain: self.plain }
    }
}

fn has_tag(text: &str, tag: &str) -> bool {
    let whole = |rest: &str| !rest.starts_with(|c: char| c.is_alphanumeric() || c == '-');
    ["<", "</"].iter().any(|open| text.split(&format!("{open}{tag}")).skip(1).any(whole))
}

fn escaped(value: &str) -> String {
    value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// The result while writing: it shows what can be shown and says what is missing.
/// Lines count from the start of the body.
pub fn preview(command: Option<&str>, body: &str, library: &Library) -> Preview {
    let (segments, errors) = source::segments(&source::clean(body), 1);
    let mut work = Work::new(library);
    let mut blocks = vec![];
    let mut parts = vec![];
    let mut written = vec![];
    for s in &segments {
        let Written { plain, tagged } = work.expand(s, None);
        let found = std::mem::take(&mut work.errors);
        let (purpose, name) = match s {
            Segment::Text(_) => (Some(TASK.into()), None),
            Segment::Block(b) => (library.piece(&b.piece).and_then(|p| p.purpose.clone()), Some(b.piece.clone())),
            Segment::Own(o) => (Some(o.purpose.clone()), o.title.clone()),
            Segment::File(f) => (Some(tag_of(f).into()), Some(f.name.clone())),
        };
        let only_here = |raw: &str, errors| BlockView { raw: raw.into(), piece: None, values: Values::new(), written: vec![], errors };
        let block = match s {
            Segment::Text(_) => None,
            Segment::Block(b) => Some(library.view(b, found)),
            Segment::Own(o) => Some(only_here(&o.raw, found)),
            Segment::File(f) => Some(only_here(&f.raw, found)),
        }
        .map(|view| {
            blocks.push(view);
            blocks.len() - 1
        });
        parts.push(Part { block, purpose, name, text: plain.clone(), exact: tagged.clone() });
        written.push(Written { plain, tagged });
    }
    let complete = errors.is_empty() && blocks.iter().all(|b| b.errors.is_empty());
    let Written { plain, tagged } = Written::join(&written);
    parts.retain(|p| !p.text.is_empty());
    let ready = |text: String| (complete && (command.is_some() || !text.is_empty())).then(|| after(command, text));
    Preview { command: command.map(String::from), text: ready(tagged), plain: ready(plain), parts, blocks, errors }
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Preview {
    /// It goes before the parts, in the same line.
    pub command: Option<String>,
    /// What gets copied. `None` while something is wrong or there is nothing.
    pub text: Option<String>,
    /// The same without tags.
    pub plain: Option<String>,
    pub parts: Vec<Part>,
    pub blocks: Vec<BlockView>,
    /// What does not belong to any block that could be read.
    pub errors: Vec<Diagnostic>,
}

impl Preview {
    /// Adds what the agent does when it finishes. With only a command there is nothing: it would take it as what it was asked.
    pub fn with_closing(mut self, says: &str) -> Preview {
        if self.parts.is_empty() {
            return self;
        }
        let Written { plain, tagged } = Written::untagged(says.into()).inside(CLOSING, None);
        let add = |text: Option<String>, end: &str| text.map(|t| format!("{}\n\n{end}\n", t.trim_end_matches('\n')));
        self.text = add(self.text, &tagged);
        self.plain = add(self.plain, &plain);
        self.parts.push(Part { block: None, purpose: Some(CLOSING.into()), name: None, text: plain, exact: tagged });
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Part {
    /// Which block it comes from. `None` if it is the user's own text.
    pub block: Option<usize>,
    /// `None` if it is a piece that does not say what it is.
    pub purpose: Option<String>,
    /// The piece's name, or the title of one that exists only here.
    pub name: Option<String>,
    pub text: String,
    /// With its tags, as it gets copied.
    pub exact: String,
}

/// A piece placed in a prompt, ready for its form.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct BlockView {
    pub raw: String,
    /// `None` if it exists only in this prompt.
    pub piece: Option<String>,
    /// With the initial ones included.
    pub values: Values,
    /// The options written in the block; the rest have their initial value.
    pub written: Vec<String>,
    pub errors: Vec<Diagnostic>,
}

pub fn uses(body: &[Segment], piece: &str) -> bool {
    body.iter().any(|s| matches!(s, Segment::Block(b) if b.piece == piece))
}

impl Library {
    pub fn insert(&mut self, name: String, piece: Result<Piece, Vec<Diagnostic>>) {
        self.pieces.insert(name, piece);
    }

    fn piece(&self, name: &str) -> Option<&Piece> {
        self.pieces.get(name)?.as_ref().ok()
    }

    fn view(&self, b: &Block, errors: Vec<Diagnostic>) -> BlockView {
        let piece = self.piece(&b.piece);
        let mut written: Vec<String> = b.values.iter().map(|e| e.key.clone()).collect();
        written.extend(piece.and_then(|p| p.primary.clone()).filter(|_| b.shorthand.is_some()));
        BlockView {
            raw: b.raw.clone(),
            piece: Some(b.piece.clone()),
            values: piece.map(|p| resolve(b, p, None).0).unwrap_or_default(),
            written,
            errors,
        }
    }

    /// A block ready to insert, with a first value where one is needed and there is no doubt how it looks.
    pub fn new_block(&self, name: &str) -> Option<BlockView> {
        let piece = self.piece(name)?;
        let needed =
            piece.options.iter().filter(|o| o.required && o.initial.is_none() && matches!(o.kind, OptionKind::Number | OptionKind::One));
        let mut values: Values = piece.options.iter().filter_map(|o| Some((o.name.clone(), o.initial.clone()?))).collect();
        values.extend(needed.map(|o| (o.name.clone(), o.sample())));
        self.edit_block(&format!("```pieza {name}\n```"), &values)
    }

    /// The same block with other values. Comments and the order of what does not change are kept.
    pub fn edit_block(&self, raw: &str, values: &Values) -> Option<BlockView> {
        let read = |raw: &str| match &source::segments(raw, 1).0[..] {
            [Segment::Block(b)] => Some(b.clone()),
            _ => None,
        };
        let block = read(raw)?;
        let piece = self.piece(&block.piece)?;
        let inner = block.raw.split_once('\n').and_then(|(_, r)| r.rsplit_once('\n')).map_or("", |(c, _)| c);
        let mut table: toml_edit::DocumentMut = inner.parse().ok()?;
        let before = resolve(&block, piece, None).0;
        for o in &piece.options {
            let new = values.get(&o.name).filter(|v| !v.is_empty() || o.initial.is_some());
            let same = before.get(&o.name) == new && (table.contains_key(&o.name) || new == o.initial.as_ref());
            if new == o.initial.as_ref() {
                table.remove(&o.name);
            } else if let (Some(v), false) = (new, same) {
                let item = v.item();
                match table.get_mut(&o.name).and_then(|i| i.as_value_mut()) {
                    Some(old) => {
                        let decor = old.decor().clone();
                        *old = item;
                        *old.decor_mut() = decor;
                    }
                    None => table[&o.name] = toml_edit::value(item),
                }
            } else if new.is_none() {
                table.remove(&o.name);
            }
        }
        let inner = table.to_string();
        let inner = if inner.trim().is_empty() { String::new() } else { format!("{}\n", inner.trim_end()) };
        let block = read(&format!("```pieza {}\n{inner}```", piece.name))?;
        let mut work = Work::new(self);
        work.expand(&Segment::Block(block.clone()), None);
        Some(self.view(&block, work.errors))
    }

    pub fn names(&self) -> impl Iterator<Item = &str> {
        self.pieces.keys().map(String::as_str)
    }
}

/// Checks a piece the way it would be used: the ones inside it must exist and not go in circles.
pub fn check_piece(piece: &Piece, library: &Library) -> Vec<Diagnostic> {
    let mut library = library.clone();
    library.insert(piece.name.clone(), Ok(piece.clone()));
    let mut work = Work::new(&library);
    work.path.push(piece.name.clone());
    // Without values: only what the piece itself writes matters here.
    for s in &piece.body {
        work.expand(s, Some((piece, &Values::new())));
    }
    work.errors
}

struct Work<'a> {
    library: &'a Library,
    /// The pieces being expanded, from the outside in.
    path: Vec<String>,
    used: Vec<String>,
    /// How to deliver is said once.
    delivery_said: bool,
    errors: Vec<Diagnostic>,
}

impl<'a> Work<'a> {
    fn new(library: &'a Library) -> Self {
        Self { library, path: vec![], used: vec![], delivery_said: false, errors: vec![] }
    }

    /// `inside` is the piece this belongs to, with its values.
    fn expand(&mut self, segment: &Segment, inside: Option<(&Piece, &Values)>) -> Written {
        match (segment, inside) {
            (Segment::Text(t), None) => Written::untagged(t.clone()).inside(TASK, None),
            (Segment::Own(o), _) => {
                let text = if o.parts.is_empty() {
                    Written::untagged(o.text.clone())
                } else {
                    let parts = o.parts.iter().map(|s| match s {
                        Segment::Text(t) => Written::untagged(t.clone()),
                        other => self.expand(other, inside),
                    });
                    Written::join(&parts.collect::<Vec<_>>())
                };
                text.inside(&o.purpose, o.title.as_deref().map(|t| ("titulo", t)))
            }
            (Segment::File(f), _) => written_file(f),
            // It already is inside the tag of its piece.
            (Segment::Text(t), Some((piece, values))) => Written::untagged(render::fill(t, &piece.options, values)),
            (Segment::Block(b), _) => self.piece(b, inside.map(|(p, _)| p)).unwrap_or_else(|errors| {
                self.errors.extend(errors);
                Written::default()
            }),
        }
    }

    fn piece(&mut self, b: &Block, parent: Option<&Piece>) -> Result<Written, Vec<Diagnostic>> {
        let name = &b.piece;
        if self.path.contains(name) {
            let circle = self.path.iter().skip_while(|p| *p != name).chain([name]).map(String::as_str).collect::<Vec<_>>().join(" → ");
            return Err(vec![Diagnostic::error(
                b.line,
                say!("Las piezas se incluyen en círculo: {circle}.", "The pieces include each other in a circle: {circle}."),
                say!("Quita una de ellas.", "Remove one of them."),
            )]);
        }
        let library = self.library;
        let piece = match library.pieces.get(name) {
            Some(Ok(p)) => p,
            Some(Err(errors)) => return Err(errors.iter().map(|e| e.clone().in_piece(name)).collect()),
            None => {
                let known = library.names().collect::<Vec<_>>().join(", ");
                return Err(vec![Diagnostic::error(
                    b.line,
                    say!("No existe la pieza `{name}`.", "There is no piece `{name}`."),
                    say!("Las que hay son: {known}.", "These exist: {known}."),
                )]);
            }
        };
        let (values, errors) = resolve(b, piece, parent);
        if !errors.is_empty() {
            return Err(errors);
        }
        if !self.used.contains(name) {
            self.used.push(name.clone());
        }
        self.path.push(name.clone());
        let before = self.errors.len();
        let mut parts: Vec<Written> = piece.body.iter().map(|s| self.expand(s, Some((piece, &values)))).collect();
        self.path.pop();
        let inner = self.errors.split_off(before).into_iter().map(|e| e.in_piece(name));
        self.errors.extend(inner);
        if piece.showcase && !self.delivery_said {
            self.delivery_said = true;
            parts.push(Written::untagged(showcase::how_to_deliver().into()));
        }
        let written = Written::join(&parts);
        Ok(match &piece.purpose {
            Some(purpose) => written.inside(purpose, Some(("pieza", name))),
            None => written.inside("pieza", Some(("nombre", name))),
        })
    }
}

fn tag_of(f: &File) -> &'static str {
    if f.text.is_some() { OUTSIDE_FILE } else { PROJECT_FILE }
}

/// One from outside carries what it says; one of the project says where it is, so the agent reads it as it is now.
fn written_file(f: &File) -> Written {
    match &f.text {
        Some(text) => Written::untagged(text.clone()).inside(OUTSIDE_FILE, Some(("nombre", &f.name))),
        None => Written::untagged(format!("Lee `{}`, de este proyecto.", f.name)).inside(PROJECT_FILE, Some(("ruta", &f.name))),
    }
}

/// The values of a block, completed with the initial ones, and what is wrong with them.
fn resolve(b: &Block, piece: &Piece, parent: Option<&Piece>) -> (Values, Vec<Diagnostic>) {
    let name = &piece.name;
    let mut errors = vec![];
    let mut values: Values = piece.options.iter().filter_map(|o| Some((o.name.clone(), o.initial.clone()?))).collect();
    let mut set = |o: &str, value: Result<Value, (String, String)>, line| match value {
        Ok(v) => {
            values.insert(o.into(), v);
        }
        Err((message, fix)) => errors.push(Diagnostic::error(line, say!("En `{name}`, {message}", "In `{name}`, {message}"), fix)),
    };
    let mut misplaced = vec![];
    if let Some(text) = &b.shorthand {
        match piece.primary.as_ref().and_then(|p| piece.option(p)) {
            Some(o) if b.values.iter().any(|e| e.key == o.name) => {
                misplaced.push(Diagnostic::error(
                    b.line,
                    say!("`{}` está dos veces: junto al nombre y abajo.", "`{}` is there twice: next to the name and below.", o.name),
                    say!("Deja solo una.", "Leave only one."),
                ));
            }
            Some(o) => set(&o.name, o.check_shorthand(text), b.line),
            None => misplaced.push(Diagnostic::error(
                b.line,
                say!(
                    "`{name}` no tiene opción principal, así que «{text}» no va junto al nombre.",
                    "`{name}` has no main option, so `{text}` can't go next to the name."
                ),
                say!("Escribe cada opción abajo, en su renglón.", "Write each option below, on its own line."),
            )),
        }
    }
    for e in &b.values {
        match piece.option(&e.key) {
            Some(o) => set(&o.name, o.check(&e.value), e.line),
            None => {
                let known = piece.options.iter().map(|o| o.name.as_str()).collect::<Vec<_>>().join(", ");
                let fix = if known.is_empty() {
                    say!("Esa pieza no tiene opciones.", "That piece has no options.")
                } else {
                    say!("Tiene: {known}.", "It has: {known}.")
                };
                misplaced.push(Diagnostic::error(
                    e.line,
                    say!("`{name}` no tiene la opción `{}`.", "`{name}` has no option `{}`.", e.key),
                    fix,
                ));
            }
        }
        if let Some(p) = parent.and_then(|p| borrowed(p, e)) {
            misplaced.push(Diagnostic::error(
                e.line,
                say!(
                    "`{{{{{p}}}}}` no funciona dentro de las opciones de otra pieza.",
                    "`{{{{{p}}}}}` doesn't work inside another piece's options."
                ),
                say!("Escribe ahí el valor.", "Write the value there."),
            ));
        }
    }
    errors.extend(misplaced);
    for o in &piece.options {
        let named = b.values.iter().any(|e| e.key == o.name) || (b.shorthand.is_some() && piece.primary.as_ref() == Some(&o.name));
        if o.required && !(named && !errors.is_empty()) && values.get(&o.name).is_none_or(Value::is_empty) {
            errors.push(Diagnostic::error(
                b.line,
                say!("A `{name}` le falta `{}`.", "`{name}` is missing `{}`.", o.name),
                say!("Agrega, por ejemplo, `{} = {}`.", "Add, for example, `{} = {}`.", o.name, o.sample().written()),
            ));
        }
    }
    errors.sort_by_key(|e| e.line);
    (values, errors)
}

/// An option of the outer piece written as a value of the inner one: it would reach the final text as is.
fn borrowed(parent: &Piece, e: &Entry) -> Option<String> {
    let texts: Vec<&String> = match &e.value {
        Raw::Text(t) => vec![t],
        Raw::List(l) => l.iter().filter_map(|r| if let Raw::Text(t) = r { Some(t) } else { None }).collect(),
        _ => vec![],
    };
    texts.into_iter().flat_map(|t| render::placeholders(t)).find(|p| parent.option(p).is_some())
}

impl Piece {
    pub fn uses(&self, piece: &str) -> bool {
        uses(&self.body, piece)
    }

    /// The file name and the name inside must agree, or nobody would find it.
    pub(super) fn named(self, file: &str) -> Result<Piece, Vec<Diagnostic>> {
        if self.name == file {
            return Ok(self);
        }
        let fix = if is_name(file) {
            say!("Escribe `nombre = \"{file}\"` o cambia el nombre del archivo.", "Write `nombre = \"{file}\"` or rename the file.")
        } else {
            say!("Llama al archivo `{}.md`.", "Name the file `{}.md`.", self.name)
        };
        Err(vec![Diagnostic::error(
            1,
            say!(
                "La pieza se llama `{}`, pero su archivo es `{file}.md`.",
                "The piece is called `{}`, but its file is `{file}.md`.",
                self.name
            ),
            fix,
        )])
    }
}
