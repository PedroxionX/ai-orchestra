//! A reusable piece of text and the options it declares. The form comes out of here.

use super::source::{self, Entry, Raw, Segment};
use super::{Diagnostic, is_name, is_purpose, render};
use crate::language::say;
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
    /// What it asks for is seen in the showcase, so its text ends saying how to deliver it.
    pub showcase: bool,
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
    /// What it suggests, for `One` and `Several`. Any other text is accepted too.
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

/// The only place where a result can be seen, for now.
const SHOWCASE: &str = "vitrina";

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
        // Nobody has to have an opinion: whatever has a value from the start can also be left blank.
        if self.kind == OptionKind::Number && matches!(raw, Raw::Text(t) if t.trim().is_empty()) {
            return Ok(Value::Text(String::new()));
        }
        let value = match (self.kind, raw) {
            (OptionKind::Text | OptionKind::LongText | OptionKind::One, Raw::Text(t)) => Value::Text(t.trim().into()),
            (OptionKind::YesNo, Raw::YesNo(b)) => Value::YesNo(*b),
            (OptionKind::Number, Raw::Number(n)) => {
                if self.min.is_some_and(|m| *n < m) || self.max.is_some_and(|m| *n > m) {
                    return Err((
                        say!("`{name}` no puede ser {n}.", "`{name}` can't be {n}."),
                        say!("Usa un número {}.", "Use a number {}.", self.range()),
                    ));
                }
                Value::Number(*n)
            }
            (OptionKind::Several | OptionKind::List, Raw::List(l)) if texts(l).is_some() => {
                let written: Vec<String> =
                    texts(l).unwrap_or_default().iter().map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect();
                if self.kind == OptionKind::List {
                    return Ok(Value::List(written));
                }
                // What the piece suggests goes first, in its order; then what the person wrote. Without repeating.
                let mut list: Vec<String> = self.values.iter().filter(|v| written.contains(v)).cloned().collect();
                for t in written {
                    if !list.contains(&t) {
                        list.push(t);
                    }
                }
                Value::List(list)
            }
            _ => {
                return Err((
                    say!("`{name}` debe ser {}.", "`{name}` must be {}.", self.expected()),
                    say!("Escribe, por ejemplo, `{name} = {}`.", "Write, for example, `{name} = {}`.", self.sample().written()),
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
            OptionKind::Text | OptionKind::LongText => say!("un texto entre comillas", "a text in quotes"),
            OptionKind::Number => say!("un número entero {}", "a whole number {}", self.range()).trim_end().into(),
            OptionKind::YesNo => say!("`true` o `false`, sin comillas", "`true` or `false`, without quotes"),
            OptionKind::One => say!("un texto, como {}", "a text, such as {}", list_of(&self.values)),
            OptionKind::Several => {
                say!("una lista de textos, como {}", "a list of texts, such as {}", list_of(&self.values))
            }
            OptionKind::List => say!("una lista de textos entre corchetes", "a list of texts in brackets"),
        }
    }

    pub fn range(&self) -> String {
        match (self.min, self.max) {
            (Some(a), Some(b)) => say!("de {a} a {b}", "from {a} to {b}"),
            (Some(a), None) => say!("de {a} en adelante", "from {a} up"),
            (None, Some(b)) => say!("hasta {b}", "up to {b}"),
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
        let mut showcase = false;
        for e in &source.header {
            match (e.key.as_str(), &e.value) {
                ("formato", _) => {}
                ("nombre", Raw::Text(t)) if is_name(t) => name = Some(t.clone()),
                ("nombre", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("El nombre no es válido.", "The name isn't valid."),
                    say!("Usa minúsculas sin acento, números y guiones, como `primer-mensaje`.", "Use lowercase letters without accents, numbers and hyphens, like `primer-mensaje`."),
                )),
                ("descripcion", Raw::Text(t)) if !t.trim().is_empty() => description = Some(t.trim().to_string()),
                ("proposito", Raw::Text(t)) if is_purpose(t) => purpose = Some(t.clone()),
                ("proposito", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("El propósito no es válido.", "The purpose isn't valid."),
                    say!("Di qué es con minúsculas, números y guiones, como `contexto` o `terminado-cuando`. Puedes inventarlo.", "Say what it is with lowercase letters, numbers and hyphens, like `contexto` or `terminado-cuando`. You can make one up."),
                )),
                ("se_ve_en", Raw::Text(t)) if t == SHOWCASE => showcase = true,
                ("se_ve_en", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("No sé dónde se ve eso.", "There is no such place to see it."),
                    say!("Solo puede ser `se_ve_en = \"{SHOWCASE}\"`.", "It can only be `se_ve_en = \"{SHOWCASE}\"`."),
                )),
                ("principal", Raw::Text(t)) => primary = Some((t.clone(), e.line)),
                ("opciones", Raw::Table(list)) => options = list.iter().filter_map(|o| option(o, &mut errors)).collect(),
                ("descripcion" | "principal", _) => {
                    errors.push(Diagnostic::error(e.line, say!("`{}` debe ser un texto entre comillas.", "`{}` must be a text in quotes.", e.key), ""))
                }
                ("opciones", _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("Las opciones no están bien escritas.", "The options aren't written correctly."),
                    say!("Cada una va en su bloque, por ejemplo `[opciones.cantidad]`.", "Each one goes in its own block, for example `[opciones.cantidad]`."),
                )),
                (other, _) => errors.push(Diagnostic::error(
                    e.line,
                    say!("No conozco `{other}` en una pieza.", "Unknown key in a piece: `{other}`."),
                    say!("Puedes usar: formato, nombre, descripcion, proposito, principal, se_ve_en y opciones.", "You can use: formato, nombre, descripcion, proposito, principal, se_ve_en and opciones."),
                )),
            }
        }
        if name.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(
                1,
                say!("Falta el nombre de la pieza.", "The piece has no name."),
                say!("Agrega, por ejemplo, `nombre = \"mockups\"`.", "Add, for example, `nombre = \"mockups\"`."),
            ));
        }
        if description.is_none() && errors.is_empty() {
            errors.push(Diagnostic::error(
                1,
                say!("Falta la descripción.", "The description is missing."),
                say!(
                    "Agrega `descripcion = \"…\"` con una frase que diga para qué sirve.",
                    "Add `descripcion = \"…\"` with a sentence that says what it's for."
                ),
            ));
        }
        if let Some((p, line)) = primary.as_ref().filter(|(p, _)| errors.is_empty() && !options.iter().any(|o: &OptionSpec| o.name == *p)) {
            errors.push(Diagnostic::error(
                *line,
                say!("La opción principal `{p}` no existe.", "The main option `{p}` doesn't exist."),
                say!("Escribe el nombre de una de sus opciones.", "Write the name of one of its options."),
            ));
        }
        let (Some(name), Some(description), true) = (name, description, errors.is_empty()) else { return Err(errors) };
        let mut piece =
            Piece { name, description, purpose, primary: primary.map(|p| p.0), showcase, options, body: source.body, warnings: vec![] };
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
                Segment::Block(_) | Segment::Own(_) | Segment::File(_) => {}
            }
        }
        let unknown = used.iter().filter(|u| self.option(u).is_none()).map(|u| {
            Diagnostic::warning(
                say!(
                    "`{{{{{u}}}}}` no es una opción de esta pieza, así que se queda como texto.",
                    "`{{{{{u}}}}}` isn't an option of this piece, so it stays as text."
                ),
                say!("Revisa el nombre o declara la opción.", "Check the name or declare the option."),
            )
        });
        let unused = self.options.iter().filter(|o| !used.contains(&o.name)).map(|o| {
            Diagnostic::warning(
                say!("La opción `{}` no aparece en el texto.", "The text doesn't use the option `{}`.", o.name),
                say!("Escribe `{{{{{}}}}}` donde deba ir.", "Write `{{{{{}}}}}` where it goes.", o.name),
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
            say!("La opción `{name}` no está bien escrita.", "The option `{name}` isn't written correctly."),
            say!(
                "Ponla en su bloque: `[opciones.{name}]` y abajo `tipo = \"texto\"`.",
                "Put it in its own block: `[opciones.{name}]` and, below, `tipo = \"texto\"`."
            ),
        );
        return None;
    };
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
        fail(
            e.line,
            say!("El nombre de la opción `{name}` no es válido.", "The option name `{name}` isn't valid."),
            say!(
                "Usa minúsculas sin acento, números y guion bajo, como `no_tocar`.",
                "Use lowercase letters without accents, numbers and underscores, like `no_tocar`."
            ),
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
                None => fail(
                    f.line,
                    say!("El tipo `{t}` no existe.", "There is no type `{t}`."),
                    say!("Usa uno de estos: {kinds}.", "Use one of these: {kinds}."),
                ),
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
                        say!("La frase de `{name}` usa `{{{{{other}}}}}`.", "The `frase` of `{name}` uses `{{{{{other}}}}}`."),
                        say!(
                            "Una frase solo puede usar su propia opción: `{{{{{name}}}}}`.",
                            "A `frase` can only use its own option: `{{{{{name}}}}}`."
                        ),
                    );
                }
                o.phrase = Some(t.trim().to_string());
            }
            ("ejemplo", Raw::Text(t)) => o.example = Some(t.clone()),
            ("tipo" | "etiqueta" | "frase" | "ejemplo", _) => {
                fail(f.line, say!("`{}` debe ser un texto entre comillas.", "`{}` must be a text in quotes.", f.key), String::new())
            }
            ("obligatoria", _) => fail(
                f.line,
                say!("`obligatoria` debe ser `true` o `false`, sin comillas.", "`obligatoria` must be `true` or `false`, without quotes."),
                String::new(),
            ),
            ("minimo" | "maximo", _) => {
                fail(f.line, say!("`{}` debe ser un número entero.", "`{}` must be a whole number.", f.key), String::new())
            }
            ("valores", _) => fail(
                f.line,
                say!("`valores` debe ser una lista de textos.", "`valores` must be a list of texts."),
                say!("Por ejemplo: `valores = [\"claro\", \"oscuro\"]`.", "For example: `valores = [\"claro\", \"oscuro\"]`."),
            ),
            (other, _) => fail(
                f.line,
                say!("No conozco `{other}` en una opción.", "Unknown key in an option: `{other}`."),
                say!(
                    "Puedes usar: tipo, etiqueta, obligatoria, inicial, minimo, maximo, valores, frase y ejemplo.",
                    "You can use: tipo, etiqueta, obligatoria, inicial, minimo, maximo, valores, frase and ejemplo."
                ),
            ),
        }
    }
    match kind {
        Some(k) => o.kind = k,
        None if errors.len() == before => {
            errors.push(Diagnostic::error(
                e.line,
                say!("A la opción `{name}` le falta su tipo.", "The option `{name}` has no type."),
                say!("Agrega `tipo` con uno de estos: {kinds}.", "Add `tipo` with one of these: {kinds}."),
            ));
        }
        None => {}
    }
    let mut fail = |line: u32, message: String, fix: String| errors.push(Diagnostic::error(line, message, fix));
    if matches!(o.kind, OptionKind::One | OptionKind::Several) && o.values.is_empty() {
        fail(
            e.line,
            say!("La opción `{name}` no dice qué se puede escoger.", "The option `{name}` doesn't say what can be chosen."),
            say!("Agrega, por ejemplo, `valores = [\"claro\", \"oscuro\"]`.", "Add, for example, `valores = [\"claro\", \"oscuro\"]`."),
        );
    }
    if o.kind == OptionKind::YesNo && o.phrase.is_none() {
        fail(
            e.line,
            say!(
                "La opción `{name}` es de sí o no, y no dice qué escribir.",
                "The option `{name}` is yes or no, and doesn't say what to write."
            ),
            say!("Agrega `frase` con el texto que aparece cuando es sí.", "Add `frase` with the text that appears when it's yes."),
        );
    }
    if matches!((o.min, o.max), (Some(a), Some(b)) if a > b) {
        fail(
            e.line,
            say!("En `{name}`, el mínimo es mayor que el máximo.", "In `{name}`, the minimum is greater than the maximum."),
            say!("Cambia uno de los dos.", "Change one of them."),
        );
    }
    if errors.len() == before
        && let Some((raw, line)) = initial
    {
        match o.check(raw) {
            Ok(v) => o.initial = Some(v),
            Err((message, fix)) => errors.push(Diagnostic::error(
                line,
                say!("El valor inicial no sirve: {message}", "The initial value doesn't work: {message}"),
                fix,
            )),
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
