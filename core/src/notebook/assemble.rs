//! Turns a prompt into the text that gets copied. The window, the web and the terminal all use this.

use super::piece::{Piece, Value};
use super::render::{self, Values};
use super::source::{self, Block, Entry, Raw, Segment};
use super::{Diagnostic, is_name};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq)]
pub struct Prompt {
    pub title: String,
    body: Vec<Segment>,
}

/// The pieces that can be used, by name. A broken one keeps its errors, to explain them where it is used.
#[derive(Debug, Clone, Default)]
pub struct Library {
    pieces: BTreeMap<String, Result<Piece, Vec<Diagnostic>>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Assembled {
    /// Ends with a line break, and never has marks of the format.
    pub text: String,
    /// The pieces it used, also the ones inside others.
    pub pieces: Vec<String>,
}

impl Prompt {
    pub fn parse(text: &str) -> Result<Prompt, Vec<Diagnostic>> {
        let source = source::parse(text)?;
        let mut title = None;
        let mut errors = vec![];
        for e in &source.header {
            match (e.key.as_str(), &e.value) {
                ("formato", _) => {}
                ("titulo", Raw::Text(t)) if !t.trim().is_empty() => title = Some(t.trim().to_string()),
                ("titulo", _) => errors.push(Diagnostic::error(e.line, "El título debe ser un texto entre comillas.", "")),
                (other, _) => {
                    errors.push(Diagnostic::error(e.line, format!("No conozco `{other}` en un prompt."), "Puedes usar: formato y titulo."))
                }
            }
        }
        if title.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(1, "Falta el título.", "Agrega `titulo = \"…\"` al encabezado."));
        }
        match title {
            Some(title) if errors.is_empty() => Ok(Prompt { title, body: source.body }),
            _ => Err(errors),
        }
    }

    pub fn uses(&self, piece: &str) -> bool {
        uses(&self.body, piece)
    }

    pub fn assemble(&self, library: &Library) -> Result<Assembled, Vec<Diagnostic>> {
        let mut work = Work { library, path: vec![], used: vec![], errors: vec![] };
        let text = work.expand(&self.body, None);
        if work.errors.is_empty() && text.is_empty() {
            work.errors.push(Diagnostic::error(1, "El prompt está vacío.", "Escribe algo después del encabezado."));
        }
        if work.errors.is_empty() { Ok(Assembled { text: text + "\n", pieces: work.used }) } else { Err(work.errors) }
    }
}

pub fn uses(body: &[Segment], piece: &str) -> bool {
    body.iter().any(|s| matches!(s, Segment::Block(b) if b.piece == piece))
}

impl Library {
    pub fn insert(&mut self, name: String, piece: Result<Piece, Vec<Diagnostic>>) {
        self.pieces.insert(name, piece);
    }

    pub fn names(&self) -> impl Iterator<Item = &str> {
        self.pieces.keys().map(String::as_str)
    }
}

/// Checks a piece the way it would be used: the ones inside it must exist and not go in circles.
pub fn check_piece(piece: &Piece, library: &Library) -> Vec<Diagnostic> {
    let mut library = library.clone();
    library.insert(piece.name.clone(), Ok(piece.clone()));
    let mut work = Work { library: &library, path: vec![piece.name.clone()], used: vec![], errors: vec![] };
    // Without values: only what the piece itself writes matters here.
    work.expand(&piece.body, Some((piece, &Values::new())));
    work.errors
}

struct Work<'a> {
    library: &'a Library,
    /// The pieces being expanded, from the outside in.
    path: Vec<String>,
    used: Vec<String>,
    errors: Vec<Diagnostic>,
}

impl Work<'_> {
    fn expand(&mut self, body: &[Segment], inside: Option<(&Piece, &Values)>) -> String {
        let mut parts = vec![];
        for s in body {
            parts.push(match (s, inside) {
                (Segment::Text(t), None) => t.clone(),
                (Segment::Text(t), Some((piece, values))) => render::fill(t, &piece.options, values),
                (Segment::Block(b), _) => match self.piece(b, inside.map(|(p, _)| p)) {
                    Ok(text) => text,
                    Err(errors) => {
                        self.errors.extend(errors);
                        continue;
                    }
                },
            });
        }
        parts.retain(|p| !p.is_empty());
        parts.join("\n\n")
    }

    fn piece(&mut self, b: &Block, parent: Option<&Piece>) -> Result<String, Vec<Diagnostic>> {
        let name = &b.piece;
        if self.path.contains(name) {
            let circle = self.path.iter().skip_while(|p| *p != name).chain([name]).map(String::as_str).collect::<Vec<_>>().join(" → ");
            return Err(vec![Diagnostic::error(b.line, format!("Las piezas se incluyen en círculo: {circle}."), "Quita una de ellas.")]);
        }
        let library = self.library;
        let piece = match library.pieces.get(name) {
            Some(Ok(p)) => p,
            Some(Err(errors)) => return Err(errors.iter().map(|e| e.clone().in_piece(name)).collect()),
            None => {
                let known = library.names().collect::<Vec<_>>().join(", ");
                return Err(vec![Diagnostic::error(b.line, format!("No existe la pieza `{name}`."), format!("Las que hay son: {known}."))]);
            }
        };
        let values = resolve(b, piece, parent)?;
        if !self.used.contains(name) {
            self.used.push(name.clone());
        }
        self.path.push(name.clone());
        let before = self.errors.len();
        let text = self.expand(&piece.body, Some((piece, &values)));
        self.path.pop();
        let inner = self.errors.split_off(before).into_iter().map(|e| e.in_piece(name));
        self.errors.extend(inner);
        Ok(text)
    }
}

/// The values of a block, completed with the initial ones.
fn resolve(b: &Block, piece: &Piece, parent: Option<&Piece>) -> Result<Values, Vec<Diagnostic>> {
    let name = &piece.name;
    let mut errors = vec![];
    let mut values: Values = piece.options.iter().filter_map(|o| Some((o.name.clone(), o.initial.clone()?))).collect();
    let mut set = |o: &str, value: Result<Value, (String, String)>, line| match value {
        Ok(v) => {
            values.insert(o.into(), v);
        }
        Err((message, fix)) => errors.push(Diagnostic::error(line, format!("En `{name}`, {message}"), fix)),
    };
    let mut misplaced = vec![];
    if let Some(text) = &b.shorthand {
        match piece.primary.as_ref().and_then(|p| piece.option(p)) {
            Some(o) if b.values.iter().any(|e| e.key == o.name) => {
                misplaced.push(Diagnostic::error(
                    b.line,
                    format!("`{}` está dos veces: junto al nombre y abajo.", o.name),
                    "Deja solo una.",
                ));
            }
            Some(o) => set(&o.name, o.check_shorthand(text), b.line),
            None => misplaced.push(Diagnostic::error(
                b.line,
                format!("`{name}` no tiene opción principal, así que «{text}» no va junto al nombre."),
                "Escribe cada opción abajo, en su renglón.",
            )),
        }
    }
    for e in &b.values {
        match piece.option(&e.key) {
            Some(o) => set(&o.name, o.check(&e.value), e.line),
            None => {
                let known = piece.options.iter().map(|o| o.name.as_str()).collect::<Vec<_>>().join(", ");
                let fix = if known.is_empty() { "Esa pieza no tiene opciones.".into() } else { format!("Tiene: {known}.") };
                misplaced.push(Diagnostic::error(e.line, format!("`{name}` no tiene la opción `{}`.", e.key), fix));
            }
        }
        if let Some(p) = parent.and_then(|p| borrowed(p, e)) {
            misplaced.push(Diagnostic::error(
                e.line,
                format!("`{{{{{p}}}}}` no funciona dentro de las opciones de otra pieza."),
                "Escribe ahí el valor.",
            ));
        }
    }
    errors.extend(misplaced);
    for o in &piece.options {
        let named = b.values.iter().any(|e| e.key == o.name) || (b.shorthand.is_some() && piece.primary.as_ref() == Some(&o.name));
        if o.required && !(named && !errors.is_empty()) && values.get(&o.name).is_none_or(Value::is_empty) {
            errors.push(Diagnostic::error(
                b.line,
                format!("A `{name}` le falta `{}`.", o.name),
                format!("Agrega, por ejemplo, `{} = {}`.", o.name, o.sample().written()),
            ));
        }
    }
    errors.sort_by_key(|e| e.line);
    if errors.is_empty() { Ok(values) } else { Err(errors) }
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
            format!("Escribe `nombre = \"{file}\"` o cambia el nombre del archivo.")
        } else {
            format!("Llama al archivo `{}.md`.", self.name)
        };
        Err(vec![Diagnostic::error(1, format!("La pieza se llama `{}`, pero su archivo es `{file}.md`.", self.name), fix)])
    }
}
