//! A reusable piece of text and the options it declares. The form comes out of here.

use super::source::{self, Entry, Raw, Segment};
use super::{Diagnostic, is_name, is_purpose, render};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Piece {
    pub name: String,
    pub description: String,
    /// What it is for whoever reads the prompt: context, restrictions…
    pub purpose: Option<String>,
    /// The option that can be written right after the name.
    pub primary: Option<String>,
    pub options: Vec<OptionSpec>,
    #[serde(skip)]
    pub body: Vec<Segment>,
    #[serde(skip)]
    pub warnings: Vec<Diagnostic>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct OptionSpec {
    pub name: String,
    pub label: String,
    pub kind: OptionKind,
    pub required: bool,
    pub min: Option<i64>,
    pub max: Option<i64>,
    /// What can be chosen, for `One` and `Several`.
    pub values: Vec<String>,
    pub initial: Option<Value>,
    /// What appears in the text when it has a value. Without one, the value itself does.
    pub phrase: Option<String>,
    pub example: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum OptionKind {
    Text,
    LongText,
    Number,
    YesNo,
    One,
    Several,
    List,
}

/// Starts a piece from a text the user already had.
pub fn piece_from_text(name: &str, description: &str, purpose: &str, text: &str) -> String {
    let quote = |t: &str| toml::Value::String(t.trim().into()).to_string();
    let (name, description, purpose, text) = (quote(name), quote(description), quote(purpose), text.trim());
    format!("+++\nformato = {}\nnombre = {name}\ndescripcion = {description}\nproposito = {purpose}\n+++\n\n{text}\n", super::FORMAT)
}

/// The same piece saying what it is. `None` if its header cannot be read.
pub fn with_purpose(text: &str, purpose: &str) -> Option<String> {
    let text = source::clean(text);
    let (header, body) = source::split(&text).ok()?;
    let mut header: toml_edit::DocumentMut = header.parse().ok()?;
    match header.get_mut("proposito").and_then(|i| i.as_value_mut()) {
        Some(old) => {
            let decor = old.decor().clone();
            *old = purpose.into();
            *old.decor_mut() = decor;
        }
        None => header["proposito"] = toml_edit::value(purpose),
    }
    Some(format!("+++\n{}\n+++\n{body}", header.to_string().trim_end()))
}

/// The names people write in the files.
const KINDS: [(&str, OptionKind); 7] = [
    ("texto", OptionKind::Text),
    ("texto_largo", OptionKind::LongText),
    ("numero", OptionKind::Number),
    ("si_no", OptionKind::YesNo),
    ("una", OptionKind::One),
    ("varias", OptionKind::Several),
    ("lista", OptionKind::List),
];

impl OptionKind {
    pub fn written(self) -> &'static str {
        KINDS.iter().find(|(_, k)| *k == self).map_or("", |(n, _)| n)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "OptionValue")]
#[serde(untagged)]
pub enum Value {
    YesNo(bool),
    Number(i64),
    Text(String),
    List(Vec<String>),
}

impl Value {
    /// For writing it in a file. A long list takes one line per item, so changes compare well.
    pub(super) fn item(&self) -> toml_edit::Value {
        match self {
            Value::YesNo(b) => (*b).into(),
            Value::Number(n) => (*n).into(),
            Value::Text(t) => t.as_str().into(),
            Value::List(l) => {
                let mut list: toml_edit::Array = l.iter().map(String::as_str).collect();
                if l.iter().map(|t| t.chars().count() + 4).sum::<usize>() > 72 {
                    list.iter_mut().for_each(|v| v.decor_mut().set_prefix("\n  "));
                    list.set_trailing("\n");
                    list.set_trailing_comma(true);
                }
                list.into()
            }
        }
    }

    pub fn is_empty(&self) -> bool {
        match self {
            Value::YesNo(b) => !b,
            Value::Number(_) => false,
            Value::Text(t) => t.trim().is_empty(),
            Value::List(l) => l.is_empty(),
        }
    }

    /// As it is written in a file.
    pub fn written(&self) -> String {
        let quote = |t: &str| toml::Value::String(t.into()).to_string();
        match self {
            Value::YesNo(b) => b.to_string(),
            Value::Number(n) => n.to_string(),
            Value::Text(t) => quote(t),
            Value::List(l) => format!("[{}]", l.iter().map(|t| quote(t)).collect::<Vec<_>>().join(", ")),
        }
    }
}

impl OptionSpec {
    /// Checks a value and says what is wrong and how to write it.
    pub fn check(&self, raw: &Raw) -> Result<Value, (String, String)> {
        let name = &self.name;
        let texts =
            |list: &[Raw]| list.iter().map(|r| if let Raw::Text(t) = r { Some(t.clone()) } else { None }).collect::<Option<Vec<_>>>();
        let known = |t: &String| self.values.contains(t);
        let choices = || format!("Escoge entre {}.", list_of(&self.values));
        let value = match (self.kind, raw) {
            (OptionKind::Text | OptionKind::LongText, Raw::Text(t)) => Value::Text(t.trim().into()),
            (OptionKind::YesNo, Raw::YesNo(b)) => Value::YesNo(*b),
            (OptionKind::Number, Raw::Number(n)) => {
                if self.min.is_some_and(|m| *n < m) || self.max.is_some_and(|m| *n > m) {
                    return Err((format!("`{name}` no puede ser {n}."), format!("Usa un número {}.", self.range())));
                }
                Value::Number(*n)
            }
            (OptionKind::One, Raw::Text(t)) if known(t) => Value::Text(t.clone()),
            (OptionKind::One, Raw::Text(t)) => return Err((format!("`{name}` no acepta \"{t}\"."), choices())),
            (OptionKind::Several, Raw::List(l)) if texts(l).is_some() => {
                let list = texts(l).unwrap_or_default();
                if let Some(t) = list.iter().find(|t| !known(t)) {
                    return Err((format!("`{name}` no acepta \"{t}\"."), choices()));
                }
                // In the order the piece declares, and without repeating.
                Value::List(self.values.iter().filter(|v| list.contains(v)).cloned().collect())
            }
            (OptionKind::List, Raw::List(l)) if texts(l).is_some() => {
                Value::List(texts(l).unwrap_or_default().iter().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect())
            }
            _ => {
                return Err((
                    format!("`{name}` debe ser {}.", self.expected()),
                    format!("Escribe, por ejemplo, `{name} = {}`.", self.sample().written()),
                ));
            }
        };
        Ok(value)
    }

    /// Reads the value written next to the piece's name, without quotes.
    pub fn check_shorthand(&self, text: &str) -> Result<Value, (String, String)> {
        let raw = match self.kind {
            OptionKind::Number => text.parse().map_or(Raw::Text(text.into()), Raw::Number),
            OptionKind::YesNo => match text {
                "si" | "sí" | "true" => Raw::YesNo(true),
                "no" | "false" => Raw::YesNo(false),
                _ => Raw::Text(text.into()),
            },
            OptionKind::Several => Raw::List(text.split(',').map(|t| Raw::Text(t.trim().into())).collect()),
            // Commas may be part of the text, so it is a single item.
            OptionKind::List => Raw::List(vec![Raw::Text(text.into())]),
            OptionKind::Text | OptionKind::LongText | OptionKind::One => Raw::Text(text.into()),
        };
        self.check(&raw)
    }

    /// A value that would be accepted, to show how it is written.
    pub fn sample(&self) -> Value {
        let text = || self.example.clone().unwrap_or("…".into());
        match self.kind {
            OptionKind::Text | OptionKind::LongText => Value::Text(text()),
            OptionKind::Number => Value::Number(self.min.or(self.max).unwrap_or(3)),
            OptionKind::YesNo => Value::YesNo(true),
            OptionKind::One => Value::Text(self.values.first().cloned().unwrap_or_default()),
            OptionKind::Several => Value::List(self.values.clone()),
            OptionKind::List => Value::List(vec![text()]),
        }
    }

    fn expected(&self) -> String {
        match self.kind {
            OptionKind::Text | OptionKind::LongText => "un texto entre comillas".into(),
            OptionKind::Number => format!("un número entero {}", self.range()).trim_end().into(),
            OptionKind::YesNo => "`true` o `false`, sin comillas".into(),
            OptionKind::One => format!("uno de estos valores: {}", list_of(&self.values)),
            OptionKind::Several => format!("una lista con algunos de estos valores: {}", list_of(&self.values)),
            OptionKind::List => "una lista de textos entre corchetes".into(),
        }
    }

    pub fn range(&self) -> String {
        match (self.min, self.max) {
            (Some(a), Some(b)) => format!("de {a} a {b}"),
            (Some(a), None) => format!("de {a} en adelante"),
            (None, Some(b)) => format!("hasta {b}"),
            (None, None) => String::new(),
        }
    }
}

pub fn list_of(values: &[String]) -> String {
    values.iter().map(|v| format!("\"{v}\"")).collect::<Vec<_>>().join(", ")
}

impl Piece {
    pub fn parse(text: &str) -> Result<Piece, Vec<Diagnostic>> {
        let source = source::parse(text)?;
        let mut errors = vec![];
        let (mut name, mut description, mut purpose, mut primary, mut options) = (None, None, None, None, vec![]);
        for e in &source.header {
            match (e.key.as_str(), &e.value) {
                ("formato", _) => {}
                ("nombre", Raw::Text(t)) if is_name(t) => name = Some(t.clone()),
                ("nombre", _) => errors.push(Diagnostic::error(
                    e.line,
                    "El nombre no es válido.",
                    "Usa minúsculas sin acento, números y guiones, como `primer-mensaje`.",
                )),
                ("descripcion", Raw::Text(t)) if !t.trim().is_empty() => description = Some(t.trim().to_string()),
                ("proposito", Raw::Text(t)) if is_purpose(t) => purpose = Some(t.clone()),
                ("proposito", _) => errors.push(Diagnostic::error(
                    e.line,
                    "El propósito no es válido.",
                    "Di qué es con minúsculas, números y guiones, como `contexto` o `terminado-cuando`. Puedes inventarlo.",
                )),
                ("principal", Raw::Text(t)) => primary = Some((t.clone(), e.line)),
                ("opciones", Raw::Table(list)) => options = list.iter().filter_map(|o| option(o, &mut errors)).collect(),
                ("descripcion" | "principal", _) => {
                    errors.push(Diagnostic::error(e.line, format!("`{}` debe ser un texto entre comillas.", e.key), ""))
                }
                ("opciones", _) => errors.push(Diagnostic::error(
                    e.line,
                    "Las opciones no están bien escritas.",
                    "Cada una va en su bloque, por ejemplo `[opciones.cantidad]`.",
                )),
                (other, _) => errors.push(Diagnostic::error(
                    e.line,
                    format!("No conozco `{other}` en una pieza."),
                    "Puedes usar: formato, nombre, descripcion, proposito, principal y opciones.",
                )),
            }
        }
        if name.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(1, "Falta el nombre de la pieza.", "Agrega, por ejemplo, `nombre = \"mockups\"`."));
        }
        if description.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(
                1,
                "Falta la descripción.",
                "Agrega `descripcion = \"…\"` con una frase que diga para qué sirve.",
            ));
        }
        if let Some((p, line)) = primary.as_ref().filter(|(p, _)| errors.is_empty() && !options.iter().any(|o: &OptionSpec| o.name == *p)) {
            errors.push(Diagnostic::error(
                *line,
                format!("La opción principal `{p}` no existe."),
                "Escribe el nombre de una de sus opciones.",
            ));
        }
        let (Some(name), Some(description), true) = (name, description, errors.is_empty()) else { return Err(errors) };
        let mut piece = Piece { name, description, purpose, primary: primary.map(|p| p.0), options, body: source.body, warnings: vec![] };
        piece.warnings = piece.look_for_slips();
        Ok(piece)
    }

    pub fn option(&self, name: &str) -> Option<&OptionSpec> {
        self.options.iter().find(|o| o.name == name)
    }

    /// Legal, but probably not what the author wanted.
    fn look_for_slips(&self) -> Vec<Diagnostic> {
        let mut used = vec![];
        for s in &self.body {
            match s {
                Segment::Text(t) => used.extend(render::placeholders(t)),
                Segment::Block(_) | Segment::Own(_) => {}
            }
        }
        let unknown = used.iter().filter(|u| self.option(u).is_none()).map(|u| {
            Diagnostic::warning(
                format!("`{{{{{u}}}}}` no es una opción de esta pieza, así que se queda como texto."),
                "Revisa el nombre o declara la opción.",
            )
        });
        let unused = self.options.iter().filter(|o| !used.contains(&o.name)).map(|o| {
            Diagnostic::warning(
                format!("La opción `{}` no aparece en el texto.", o.name),
                format!("Escribe `{{{{{}}}}}` donde deba ir.", o.name),
            )
        });
        unknown.chain(unused).collect()
    }

    /// How to use it, with only what it needs.
    pub fn example_block(&self) -> String {
        let needed: String = self
            .options
            .iter()
            .filter(|o| o.required && o.initial.is_none())
            .map(|o| format!("{} = {}\n", o.name, o.sample().written()))
            .collect();
        format!("```pieza {}\n{needed}```", self.name)
    }
}

fn option(e: &Entry, errors: &mut Vec<Diagnostic>) -> Option<OptionSpec> {
    let before = errors.len();
    let name = &e.key;
    let mut fail = |line: u32, message: String, fix: String| errors.push(Diagnostic::error(line, message, fix));
    let Raw::Table(fields) = &e.value else {
        fail(
            e.line,
            format!("La opción `{name}` no está bien escrita."),
            format!("Ponla en su bloque: `[opciones.{name}]` y abajo `tipo = \"texto\"`."),
        );
        return None;
    };
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
        fail(
            e.line,
            format!("El nombre de la opción `{name}` no es válido."),
            "Usa minúsculas sin acento, números y guion bajo, como `no_tocar`.".into(),
        );
    }
    let kinds = KINDS.map(|(n, _)| n).join(", ");
    let mut o = OptionSpec {
        name: name.clone(),
        label: label_of(name),
        kind: OptionKind::Text,
        required: false,
        min: None,
        max: None,
        values: vec![],
        initial: None,
        phrase: None,
        example: None,
    };
    let mut kind = None;
    let mut initial = None;
    for f in fields {
        match (f.key.as_str(), &f.value) {
            ("tipo", Raw::Text(t)) => match KINDS.iter().find(|(n, _)| n == t) {
                Some((_, k)) => kind = Some(*k),
                None => fail(f.line, format!("El tipo `{t}` no existe."), format!("Usa uno de estos: {kinds}.")),
            },
            ("etiqueta", Raw::Text(t)) => o.label = t.clone(),
            ("obligatoria", Raw::YesNo(b)) => o.required = *b,
            ("minimo", Raw::Number(n)) => o.min = Some(*n),
            ("maximo", Raw::Number(n)) => o.max = Some(*n),
            ("valores", Raw::List(l)) if !l.is_empty() && l.iter().all(|v| matches!(v, Raw::Text(_))) => {
                o.values = l.iter().filter_map(|v| if let Raw::Text(t) = v { Some(t.clone()) } else { None }).collect();
            }
            ("inicial", v) => initial = Some((v, f.line)),
            ("frase", Raw::Text(t)) => {
                if let Some(other) = render::placeholders(t).iter().find(|p| *p != name) {
                    fail(
                        f.line,
                        format!("La frase de `{name}` usa `{{{{{other}}}}}`."),
                        format!("Una frase solo puede usar su propia opción: `{{{{{name}}}}}`."),
                    );
                }
                o.phrase = Some(t.trim().to_string());
            }
            ("ejemplo", Raw::Text(t)) => o.example = Some(t.clone()),
            ("tipo" | "etiqueta" | "frase" | "ejemplo", _) => {
                fail(f.line, format!("`{}` debe ser un texto entre comillas.", f.key), String::new())
            }
            ("obligatoria", _) => fail(f.line, "`obligatoria` debe ser `true` o `false`, sin comillas.".into(), String::new()),
            ("minimo" | "maximo", _) => fail(f.line, format!("`{}` debe ser un número entero.", f.key), String::new()),
            ("valores", _) => {
                fail(f.line, "`valores` debe ser una lista de textos.".into(), "Por ejemplo: `valores = [\"claro\", \"oscuro\"]`.".into())
            }
            (other, _) => fail(
                f.line,
                format!("No conozco `{other}` en una opción."),
                "Puedes usar: tipo, etiqueta, obligatoria, inicial, minimo, maximo, valores, frase y ejemplo.".into(),
            ),
        }
    }
    match kind {
        Some(k) => o.kind = k,
        None if errors.len() == before => {
            errors.push(Diagnostic::error(
                e.line,
                format!("A la opción `{name}` le falta su tipo."),
                format!("Agrega `tipo` con uno de estos: {kinds}."),
            ));
        }
        None => {}
    }
    let mut fail = |line: u32, message: String, fix: &str| errors.push(Diagnostic::error(line, message, fix));
    if matches!(o.kind, OptionKind::One | OptionKind::Several) && o.values.is_empty() {
        fail(
            e.line,
            format!("La opción `{name}` no dice qué se puede escoger."),
            "Agrega, por ejemplo, `valores = [\"claro\", \"oscuro\"]`.",
        );
    }
    if o.kind == OptionKind::YesNo && o.phrase.is_none() {
        fail(
            e.line,
            format!("La opción `{name}` es de sí o no, y no dice qué escribir."),
            "Agrega `frase` con el texto que aparece cuando es sí.",
        );
    }
    if matches!((o.min, o.max), (Some(a), Some(b)) if a > b) {
        fail(e.line, format!("En `{name}`, el mínimo es mayor que el máximo."), "Cambia uno de los dos.");
    }
    if errors.len() == before
        && let Some((raw, line)) = initial
    {
        match o.check(raw) {
            Ok(v) => o.initial = Some(v),
            Err((message, fix)) => errors.push(Diagnostic::error(line, format!("El valor inicial no sirve: {message}"), fix)),
        }
    }
    (errors.len() == before).then_some(o)
}

/// `no_tocar` → «No tocar».
fn label_of(name: &str) -> String {
    let text = name.replace('_', " ");
    let mut chars = text.chars();
    chars.next().map_or(String::new(), |c| c.to_uppercase().chain(chars).collect())
}
