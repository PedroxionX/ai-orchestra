//! Reads the notebook's files: a TOML header between `+++`, then Markdown with blocks for pieces and files.

use super::{Diagnostic, FORMAT, is_purpose};
use crate::language::say;
use pulldown_cmark::{CodeBlockKind, Event, Options, Parser, Tag};
use toml::de::{DeTable, DeValue};

/// A TOML value that remembers where it was.
#[derive(Debug, Clone, PartialEq)]
pub enum Raw {
    Text(String),
    Number(i64),
    YesNo(bool),
    List(Vec<Raw>),
    Table(Vec<Entry>),
    /// Decimals and dates: nothing uses them.
    Other,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Entry {
    pub key: String,
    pub line: u32,
    pub value: Raw,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Segment {
    Text(String),
    Block(Block),
    Own(Own),
    File(File),
}

/// A piece that exists only here: it says what it is and carries its own text.
#[derive(Debug, Clone, PartialEq)]
pub struct Own {
    pub purpose: String,
    pub title: Option<String>,
    pub text: String,
    /// Its text split at the files it carries. Empty if it carries none.
    pub parts: Vec<Segment>,
    /// As it is in the file, without the line break at the end.
    pub raw: String,
}

/// A file that someone put here. It is kept apart from what the user wrote.
#[derive(Debug, Clone, PartialEq)]
pub struct File {
    /// Its name or, if it belongs to the project, its path there.
    pub name: String,
    /// What it said when it was put here. `None` if it belongs to the project: the agent reads it there.
    pub text: Option<String>,
    /// As it is in the file, without the line break at the end.
    pub raw: String,
}

/// Where a piece goes.
#[derive(Debug, Clone, PartialEq)]
pub struct Block {
    pub piece: String,
    /// The value written next to the name, as in `pieza mockups 3`.
    pub shorthand: Option<String>,
    pub values: Vec<Entry>,
    pub line: u32,
    /// As it is in the file, without the line break at the end.
    pub raw: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Source {
    pub header: Vec<Entry>,
    pub body: Vec<Segment>,
}

pub fn parse(text: &str) -> Result<Source, Vec<Diagnostic>> {
    let text = clean(text);
    let (header, body) = split(&text)?;
    let first_body_line = line_at(&text, text.len() - body.len());
    let header = table(header, 2).map_err(|d| vec![d])?;
    check_format(&header).map_err(|d| vec![d])?;
    let (body, errors) = segments(body, first_body_line);
    if errors.is_empty() { Ok(Source { header, body }) } else { Err(errors) }
}

/// The header, as TOML, and what follows, in a file of this format.
pub fn head(text: &str) -> Result<(&str, &str), Vec<Diagnostic>> {
    let (header, body) = split(text)?;
    table(header, 2).and_then(|entries| check_format(&entries)).map_err(|d| vec![d])?;
    Ok((header, body))
}

/// Without the marks some systems add.
pub fn clean(text: &str) -> String {
    text.strip_prefix('\u{feff}').unwrap_or(text).replace("\r\n", "\n")
}

/// The header, without its marks, and what follows.
pub fn split(text: &str) -> Result<(&str, &str), Vec<Diagnostic>> {
    let missing = || {
        vec![Diagnostic::error(
            1,
            say!("Falta el encabezado.", "The header is missing."),
            say!(
                "El archivo empieza con un renglón `+++`, luego `formato = {FORMAT}` y lo demás, y otro renglón `+++`.",
                "The file starts with a `+++` line, then `formato = {FORMAT}` and the rest, and another `+++` line."
            ),
        )]
    };
    let rest = text.strip_prefix("+++\n").ok_or_else(missing)?;
    let (header, body) = match rest.strip_prefix("+++") {
        Some(body) => ("", body),
        None => rest.split_once("\n+++").ok_or_else(missing)?,
    };
    // Whatever follows the closing marks on their own line.
    let (tail, body) = body.split_once('\n').unwrap_or((body, ""));
    if !tail.trim().is_empty() {
        return Err(missing());
    }
    Ok((header, body))
}

/// Files made by a newer version must not be misread.
fn check_format(header: &[Entry]) -> Result<(), Diagnostic> {
    let Some(e) = header.iter().find(|e| e.key == "formato") else {
        return Err(Diagnostic::error(
            1,
            say!("Falta la versión del formato.", "The format version is missing."),
            say!("Agrega `formato = {FORMAT}` al encabezado.", "Add `formato = {FORMAT}` to the header."),
        ));
    };
    match e.value {
        Raw::Number(FORMAT) => Ok(()),
        Raw::Number(n) if n > FORMAT => Err(Diagnostic::error(
            e.line,
            say!(
                "Usa el formato {n}, y esta versión entiende hasta el {FORMAT}.",
                "It uses format {n}, and this version understands up to {FORMAT}."
            ),
            say!("Actualiza la aplicación para abrirlo.", "Update the app to open it."),
        )),
        _ => Err(Diagnostic::error(
            e.line,
            say!("La versión del formato no es válida.", "The format version isn't valid."),
            say!("Escribe `formato = {FORMAT}`.", "Write `formato = {FORMAT}`."),
        )),
    }
}

/// Splits the text at its blocks: pieces, own pieces and files. Everything else stays exactly as written.
/// A block with errors is left out and explained.
pub fn segments(body: &str, first_line: u32) -> (Vec<Segment>, Vec<Diagnostic>) {
    split_at(body, first_line, |info| mark(info).is_some())
}

fn split_at(body: &str, first_line: u32, is_block: fn(&str) -> bool) -> (Vec<Segment>, Vec<Diagnostic>) {
    let mut found = vec![];
    let mut errors = vec![];
    let mut at = 0;
    let mut depth = 0;
    let line = |offset: usize| first_line + line_at(body, offset) - 1;
    for (event, range) in Parser::new_ext(body, Options::empty()).into_offset_iter() {
        match event {
            Event::Start(Tag::CodeBlock(CodeBlockKind::Fenced(info))) if is_block(&info) => {
                if depth > 0 {
                    errors.push(Diagnostic::error(
                        line(range.start),
                        if is_file(&info) {
                            say!("Un archivo no puede ir dentro de una lista o una cita.", "A file can't go inside a list or a quote.")
                        } else {
                            say!("Una pieza no puede ir dentro de una lista o una cita.", "A piece can't go inside a list or a quote.")
                        },
                        if is_file(&info) {
                            say!("Ponlo en su propio párrafo, pegado al margen.", "Put it in its own paragraph, against the margin.")
                        } else {
                            say!("Ponla en su propio párrafo, pegada al margen.", "Put it in its own paragraph, against the margin.")
                        },
                    ));
                } else {
                    push_text(&mut found, &body[at..range.start]);
                    let read = match mark(&info) {
                        Some(Mark::Own) => own,
                        Some(Mark::File { .. }) => file,
                        _ => block,
                    };
                    match read(&info, &body[range.clone()], line(range.start)) {
                        Ok(s) => found.push(s),
                        Err(d) => errors.push(d),
                    }
                    at = range.end;
                }
                depth += 1;
            }
            Event::Start(_) => depth += 1,
            Event::End(_) => depth -= 1,
            // Inside HTML, Markdown sees no blocks: it would reach whoever reads the result.
            Event::Html(html) if html.trim_start().starts_with("```") && is_block(html.trim_start().trim_start_matches('`')) => {
                let file = is_file(html.trim_start().trim_start_matches('`'));
                errors.push(Diagnostic::error(
                    line(range.start),
                    if file {
                        say!("Un archivo no puede ir dentro de HTML.", "A file can't go inside HTML.")
                    } else {
                        say!("Una pieza no puede ir dentro de HTML.", "A piece can't go inside HTML.")
                    },
                    if file {
                        say!("Deja un renglón vacío antes y después del archivo.", "Leave an empty line before and after the file.")
                    } else {
                        say!("Deja un renglón vacío antes y después de la pieza.", "Leave an empty line before and after the piece.")
                    },
                ));
            }
            _ => {}
        }
    }
    push_text(&mut found, &body[at..]);
    (found, errors)
}

/// What a block is, by the first word next to its fence.
enum Mark {
    Piece,
    Own,
    File { in_project: bool },
}

fn mark(info: &str) -> Option<Mark> {
    match info.split_whitespace().next()?.to_ascii_lowercase().as_str() {
        "pieza" => Some(Mark::Piece),
        "pieza-propia" => Some(Mark::Own),
        "archivo-externo" => Some(Mark::File { in_project: false }),
        "archivo-proyecto" => Some(Mark::File { in_project: true }),
        _ => None,
    }
}

fn is_file(info: &str) -> bool {
    matches!(mark(info), Some(Mark::File { .. }))
}

/// Blank lines around the blocks are not part of the text: they come back when joining.
fn push_text(found: &mut Vec<Segment>, mut text: &str) {
    while let Some((line, rest)) = text.split_once('\n')
        && line.trim().is_empty()
    {
        text = rest;
    }
    let text = text.trim_end();
    if !text.is_empty() {
        found.push(Segment::Text(text.to_string()));
    }
}

/// What follows `pieza`: a first word and the rest of the line.
fn words(info: &str) -> (&str, Option<String>) {
    let rest = info.trim().split_once(char::is_whitespace).map_or("", |(_, r)| r.trim());
    rest.split_once(char::is_whitespace).map_or((rest, None), |(p, s)| (p, Some(s.trim().to_string())))
}

/// What is between the first and the last line, if the last one closes the block.
fn inside(raw: &str) -> Option<&str> {
    let content = raw.split_once('\n')?.1;
    let (inner, end) = content.rsplit_once('\n').unwrap_or(("", content));
    let fence = raw.trim_start().chars().next()?;
    let end = end.trim();
    (end.len() >= 3 && end.chars().all(|c| c == fence)).then_some(inner)
}

fn own(info: &str, raw: &str, line: u32) -> Result<Segment, Diagnostic> {
    let (purpose, title) = words(info);
    if purpose.is_empty() {
        return Err(Diagnostic::error(
            line,
            say!("Falta decir qué es esta pieza.", "It doesn't say what this piece is."),
            say!(
                "Escríbelo después de `pieza-propia`, por ejemplo: ```pieza-propia contexto",
                "Write it after `pieza-propia`, for example: ```pieza-propia contexto"
            ),
        ));
    }
    if !is_purpose(purpose) {
        return Err(Diagnostic::error(
            line,
            say!("`{purpose}` no sirve para decir qué es una pieza.", "`{purpose}` can't be used to say what a piece is."),
            say!(
                "Usa minúsculas, números y guiones, como `terminado-cuando`.",
                "Use lowercase letters, numbers and hyphens, like `terminado-cuando`."
            ),
        ));
    }
    let raw = raw.trim_end();
    let Some(text) = inside(raw) else {
        return Err(Diagnostic::error(
            line,
            say!("La pieza propia `{purpose}` no se cierra.", "The prompt's own piece `{purpose}` isn't closed."),
            say!("Agrega un renglón con ``` después de su texto.", "Add a line with ``` after its text."),
        ));
    };
    // Only files: a piece written inside another is an example of how to write it.
    let (parts, errors) = split_at(text, line + 1, is_file);
    if let Some(e) = errors.into_iter().next() {
        return Err(e);
    }
    let parts = if parts.iter().any(|s| matches!(s, Segment::File(_))) { parts } else { vec![] };
    Ok(Segment::Own(Own { purpose: purpose.into(), title, text: text.trim_matches('\n').trim_end().into(), parts, raw: raw.into() }))
}

fn file(info: &str, raw: &str, line: u32) -> Result<Segment, Diagnostic> {
    // The whole rest of the line: names may have spaces.
    let name = info.trim().split_once(char::is_whitespace).map_or("", |(_, r)| r.trim());
    if name.is_empty() {
        return Err(Diagnostic::error(
            line,
            say!("Falta el nombre del archivo.", "The name of the file is missing."),
            say!(
                "Escríbelo después de `archivo-externo`, o su ruta después de `archivo-proyecto`.",
                "Write it after `archivo-externo`, or its path after `archivo-proyecto`."
            ),
        ));
    }
    let raw = raw.trim_end();
    let Some(text) = inside(raw) else {
        return Err(Diagnostic::error(
            line,
            say!("El archivo `{name}` no se cierra.", "The file `{name}` isn't closed."),
            say!("Agrega un renglón con ``` después de su contenido.", "Add a line with ``` after its content."),
        ));
    };
    let in_project = matches!(mark(info), Some(Mark::File { in_project: true }));
    let text = (!in_project).then(|| text.trim_matches('\n').trim_end().to_string());
    if text.as_ref().is_some_and(String::is_empty) {
        return Err(Diagnostic::error(
            line,
            say!("El archivo `{name}` está vacío.", "The file `{name}` is empty."),
            say!(
                "Quítalo. Si está en el proyecto, escribe `archivo-proyecto` y su ruta.",
                "Remove it. If it is in the project, write `archivo-proyecto` and its path."
            ),
        ));
    }
    Ok(Segment::File(File { name: name.into(), text, raw: raw.into() }))
}

fn block(info: &str, raw: &str, line: u32) -> Result<Segment, Diagnostic> {
    let (piece, shorthand) = words(info);
    if piece.is_empty() {
        return Err(Diagnostic::error(
            line,
            say!("Falta el nombre de la pieza.", "The name of the piece is missing."),
            say!("Escríbelo después de `pieza`, por ejemplo: ```pieza mockups", "Write it after `pieza`, for example: ```pieza mockups"),
        ));
    }
    let raw = raw.trim_end();
    let Some(values) = inside(raw) else {
        return Err(Diagnostic::error(
            line,
            say!("La pieza `{piece}` no se cierra.", "The piece `{piece}` isn't closed."),
            say!("Agrega un renglón con ``` después de sus opciones.", "Add a line with ``` after its options."),
        ));
    };
    Ok(Segment::Block(Block { piece: piece.into(), shorthand, values: table(values, line + 1)?, line, raw: raw.into() }))
}

/// Reads TOML. `first_line` is where it starts in the file.
fn table(text: &str, first_line: u32) -> Result<Vec<Entry>, Diagnostic> {
    let parsed = DeTable::parse(text).map_err(|e| {
        let line = line_at(text, e.span().map_or(0, |s| s.start.min(text.len())));
        let content = text.lines().nth(line as usize - 1).unwrap_or_default().trim();
        let at = first_line + line - 1;
        if e.message().contains("duplicate") {
            Diagnostic::error(at, say!("Está repetido: `{content}`.", "Repeated: `{content}`."), say!("Deja solo uno.", "Leave only one."))
        } else {
            Diagnostic::error(
                at,
                say!("No entiendo `{content}`.", "Can't understand `{content}`."),
                say!(
                    "Revisa el signo `=`, las comillas, las comas y los corchetes. Los textos van entre comillas.",
                    "Check the `=` sign, the quotes, the commas and the brackets. Texts go in quotes."
                ),
            )
        }
    })?;
    Ok(entries(parsed.get_ref(), text, first_line))
}

fn entries(t: &DeTable, text: &str, first_line: u32) -> Vec<Entry> {
    let mut list: Vec<_> = t.iter().collect();
    // In the order they were written: forms follow it.
    list.sort_by_key(|(k, _)| k.span().start);
    list.into_iter()
        .map(|(k, v)| Entry {
            key: k.get_ref().to_string(),
            line: first_line + line_at(text, k.span().start) - 1,
            value: raw(v.get_ref(), text, first_line),
        })
        .collect()
}

fn raw(v: &DeValue, text: &str, first_line: u32) -> Raw {
    match v {
        DeValue::String(s) => Raw::Text(s.to_string()),
        DeValue::Boolean(b) => Raw::YesNo(*b),
        DeValue::Integer(i) => i64::from_str_radix(i.as_str(), i.radix()).map_or(Raw::Other, Raw::Number),
        DeValue::Array(a) => Raw::List(a.iter().map(|x| raw(x.get_ref(), text, first_line)).collect()),
        DeValue::Table(t) => Raw::Table(entries(t, text, first_line)),
        DeValue::Float(_) | DeValue::Datetime(_) => Raw::Other,
    }
}

/// The line of a position, counting from 1.
fn line_at(text: &str, offset: usize) -> u32 {
    text.as_bytes()[..offset].iter().filter(|b| **b == b'\n').count() as u32 + 1
}
