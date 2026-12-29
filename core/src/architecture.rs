//! The architecture: the parts of a project and how they talk. An agent writes it, a person accepts it and
//! the app draws it. It is a short TOML file, so people can write it too.

use crate::config::toml_error;
use crate::detect::Rules;
use crate::language::{say, write_in};
use crate::model::Error;
use crate::notebook::{Diagnostic, is_name};
use crate::places::DRAFTS;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

pub const PATH: &str = ".ai-orchestra/arquitectura.toml";
/// More than these is no longer a drawing anyone can read.
const MAX_PARTS: usize = 40;
const MAX_FLOWS: usize = 120;
/// Enough of a fingerprint to notice a change.
const SHORT: usize = 12;

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
struct Written {
    #[serde(rename = "formato")]
    format: u32,
    #[serde(default, rename = "capas")]
    layers: Vec<Layer>,
    #[serde(rename = "partes")]
    parts: Vec<ArchitecturePart>,
    #[serde(default, rename = "conexiones")]
    flows: Vec<Flow>,
    #[serde(default, rename = "tecnologias")]
    technologies: Vec<Technology>,
    #[serde(rename = "hecho")]
    made: Option<Made>,
}

/// A row of the drawing.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(deny_unknown_fields)]
pub struct Layer {
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(default, rename(deserialize = "descripcion"))]
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(deny_unknown_fields)]
pub struct ArchitecturePart {
    pub id: String,
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(rename(deserialize = "capa"))]
    pub layer: String,
    /// The most important one first; separated by commas.
    #[serde(default, rename(deserialize = "tecnologia"))]
    pub technology: String,
    #[serde(default, rename(deserialize = "tipo"))]
    pub kind: PartKind,
    /// The file where it can be checked.
    #[serde(default, rename(deserialize = "fuente"))]
    pub source: Option<String>,
    /// From lucide.dev.
    #[serde(default, rename(deserialize = "icono"))]
    pub icon: Option<String>,
    /// The mark and color of its language, or a color for its kind.
    #[serde(skip_deserializing)]
    pub badge: Option<String>,
    #[serde(skip_deserializing)]
    pub color: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all(serialize = "snake_case"))]
#[ts(rename_all = "snake_case")]
pub enum PartKind {
    #[default]
    #[serde(rename(deserialize = "propio"))]
    Own,
    #[serde(rename(deserialize = "datos"))]
    Data,
    #[serde(rename(deserialize = "externo"))]
    External,
    #[serde(rename(deserialize = "usuario"))]
    User,
}

/// One part that talks to another.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(deny_unknown_fields)]
pub struct Flow {
    #[serde(rename(deserialize = "de"))]
    pub from: String,
    #[serde(rename(deserialize = "a"))]
    pub to: String,
    #[serde(default, rename(deserialize = "texto"))]
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(deny_unknown_fields)]
pub struct Technology {
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(default)]
    pub version: String,
    #[serde(rename(deserialize = "fuente"))]
    pub source: String,
}

/// What the app notes when someone proposes it.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
struct Made {
    #[serde(default, rename = "autor")]
    author: String,
    #[serde(rename = "fecha")]
    date: toml::value::Datetime,
    #[serde(default, rename = "huellas")]
    sources: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Architecture {
    pub path: String,
    /// Every row in order, also the ones nobody described.
    pub layers: Vec<Layer>,
    pub parts: Vec<ArchitecturePart>,
    pub flows: Vec<Flow>,
    pub technologies: Vec<Technology>,
    pub author: Option<String>,
    /// When the agent checked it, as in `2026-12-22T20:49:00Z`.
    pub date: Option<String>,
    /// Sources that changed or went away since then.
    pub outdated: Vec<String>,
    /// The same, as an agent reads it.
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ArchitectureView {
    /// `None` if there is none yet, or if it has mistakes.
    pub drawing: Option<Architecture>,
    pub errors: Vec<Diagnostic>,
    /// For the user's agent: how to make it, or what to check again.
    pub assignment: String,
}

pub fn view(p: &Project) -> Result<ArchitectureView, Error> {
    let written = p.read(PATH).ok().map(|l| parse(&l.text));
    let (drawing, errors) = match written {
        None => (None, vec![]),
        Some(Err(errors)) => (None, errors),
        Some(Ok(w)) => (Some(draw(p, w)), vec![]),
    };
    let assignment = assignment(p, drawing.as_ref())?;
    Ok(ArchitectureView { drawing, errors, assignment })
}

/// Everything that is wrong with it, also what it says about the project's files.
pub(crate) fn check(p: &Project, text: &str) -> Vec<Diagnostic> {
    let w = match parse(text) {
        Ok(w) => w,
        Err(errors) => return errors,
    };
    let at = |value: &str| line_of(text, &format!("\"{value}\""));
    let mut errors = vec![];
    for part in w.parts.iter().filter(|x| x.kind == PartKind::Own && x.source.is_none()) {
        let fix = say!("Agrega el archivo del proyecto donde se comprueba.", "Add the project file where it can be checked.");
        errors.push(Diagnostic::error(at(&part.id), say!("A «{}» le falta `fuente`.", "\"{}\" is missing `fuente`.", part.name), fix));
    }
    for source in w.sources() {
        if let Err(e) = p.read(source) {
            errors.push(Diagnostic::error(
                at(source),
                e.to_string(),
                say!("Usa como `fuente` un archivo de texto del proyecto.", "Use a text file of the project as `fuente`."),
            ));
        }
    }
    for t in w.technologies.iter().filter(|t| !t.version.is_empty()) {
        if p.read(&t.source).is_ok_and(|l| !l.text.contains(&t.version)) {
            let message =
                say!("`{}` no dice la versión «{}» de {}.", "`{}` doesn't mention version \"{}\" of {}.", t.source, t.version, t.name);
            errors.push(Diagnostic::error(
                at(&t.name),
                message,
                say!(
                    "Escríbela como está ahí, cambia la fuente o quita la versión.",
                    "Write it as it is there, change the source or remove the version."
                ),
            ));
        }
    }
    errors
}

/// The text with who made it and the fingerprint of every source. `None` if it says the same as the current one
/// and its sources have not changed.
pub(crate) fn stamp(p: &Project, text: &str, author: &str, current: Option<&str>) -> Result<Option<String>, Error> {
    let bare = |text: &str| -> Result<String, Error> {
        let mut doc: toml_edit::DocumentMut = text.parse().map_err(|e: toml_edit::TomlError| Error::Proposal(e.to_string()))?;
        doc.remove("hecho");
        Ok(doc.to_string().trim_end().to_string())
    };
    let text = bare(text)?;
    let w = parse(&text).map_err(Error::Invalid)?;
    let sources: BTreeMap<String, String> = w.sources().into_iter().filter_map(|s| Some((s.to_string(), fingerprint(p, s)?))).collect();
    if let Some(now) = current
        && bare(now).is_ok_and(|now| now == text)
        && parse(now).is_ok_and(|now| now.made.is_some_and(|m| m.sources == sources))
    {
        return Ok(None);
    }
    let quoted = |s: &str| toml::Value::String(s.into()).to_string();
    let mut t = format!("{text}\n\n# Lo anota la aplicación al proponerlo, para avisar si una fuente cambia después.\n[hecho]\n");
    if !author.is_empty() {
        let _ = writeln!(t, "autor = {}", quoted(author));
    }
    let _ = writeln!(t, "fecha = {}", now_in_utc());
    if !sources.is_empty() {
        t.push_str("\n[hecho.huellas]\n");
        sources.iter().for_each(|(source, hash)| t.push_str(&format!("{} = \"{hash}\"\n", quoted(source))));
    }
    Ok(Some(t))
}

impl Written {
    fn sources(&self) -> BTreeSet<&str> {
        self.parts.iter().filter_map(|x| x.source.as_deref()).chain(self.technologies.iter().map(|t| t.source.as_str())).collect()
    }
}

/// Only what can be known without looking at the project.
fn parse(text: &str) -> Result<Written, Vec<Diagnostic>> {
    let w: Written = toml::from_str(text).map_err(|e| {
        let e = toml_error(text, &e);
        vec![Diagnostic::error(e.line.unwrap_or(1) as u32, format!("{}.", capital(&e.message)), "")]
    })?;
    let at = |value: &str| line_of(text, &format!("\"{value}\""));
    let mut errors = vec![];
    let mut wrong = |value: &str, message: String, fix: String| errors.push(Diagnostic::error(at(value), message, fix));
    if w.format != 1 {
        wrong(
            "",
            say!("`formato = {}` es más nuevo que esta aplicación.", "`formato = {}` is newer than this app.", w.format),
            say!("Usa `formato = 1` o actualízala.", "Use `formato = 1` or update it."),
        );
    }
    if w.parts.is_empty() {
        wrong(
            "",
            say!("No tiene ninguna parte.", "It has no parts."),
            say!("Agrega al menos una con `[[partes]]`.", "Add at least one with `[[partes]]`."),
        );
    }
    if w.parts.len() > MAX_PARTS || w.flows.len() > MAX_FLOWS {
        let message = say!(
            "Tiene {} partes y {} conexiones: no se podría leer.",
            "It has {} parts and {} connections: it couldn't be read.",
            w.parts.len(),
            w.flows.len()
        );
        wrong(
            "",
            message,
            say!(
                "Junta las que van unidas. Como mucho {MAX_PARTS} partes y {MAX_FLOWS} conexiones.",
                "Join the ones that go together. At most {MAX_PARTS} parts and {MAX_FLOWS} connections."
            ),
        );
    }
    let mut ids = BTreeSet::new();
    for x in &w.parts {
        if !is_name(&x.id) {
            wrong(
                &x.id,
                say!("«{}» no sirve como `id`.", "\"{}\" doesn't work as `id`.", x.id),
                say!("Usa minúsculas sin acento, números y guiones.", "Use lowercase letters without accents, numbers and hyphens."),
            );
        } else if !ids.insert(x.id.as_str()) {
            wrong(
                &x.id,
                say!("Hay dos partes con el `id` «{}».", "Two parts have the `id` \"{}\".", x.id),
                say!("Cambia uno.", "Change one."),
            );
        }
        if x.name.trim().is_empty() || x.layer.trim().is_empty() {
            wrong(
                &x.id,
                say!("A la parte «{}» le falta el nombre o la capa.", "The part \"{}\" is missing its name or its layer.", x.id),
                say!("Completa `nombre` y `capa`.", "Complete `nombre` and `capa`."),
            );
        }
    }
    for f in &w.flows {
        for end in [&f.from, &f.to].into_iter().filter(|e| !ids.contains(e.as_str())) {
            wrong(
                end,
                say!(
                    "Una conexión usa «{end}», y no hay ninguna parte con ese `id`.",
                    "A connection uses \"{end}\", and no part has that `id`."
                ),
                say!("Corrígela o agrega la parte.", "Fix it or add the part."),
            );
        }
        if f.from == f.to {
            wrong(
                &f.from,
                say!("«{}» se conecta consigo misma.", "\"{}\" connects to itself.", f.from),
                say!("Quita esa conexión.", "Remove that connection."),
            );
        }
    }
    let mut named = BTreeSet::new();
    for l in &w.layers {
        if !named.insert(l.name.as_str()) {
            wrong(
                &l.name,
                say!("La capa «{}» está dos veces.", "The layer \"{}\" is there twice.", l.name),
                say!("Deja una.", "Leave one."),
            );
        } else if !w.parts.iter().any(|x| x.layer == l.name) {
            wrong(
                &l.name,
                say!("La capa «{}» no tiene partes.", "The layer \"{}\" has no parts.", l.name),
                say!("Quítala, o corrige la `capa` de sus partes.", "Remove it, or fix the `capa` of its parts."),
            );
        }
    }
    if errors.is_empty() { Ok(w) } else { Err(errors) }
}

fn draw(p: &Project, w: Written) -> Architecture {
    let mut layers = w.layers.clone();
    for x in &w.parts {
        if !layers.iter().any(|l| l.name == x.layer) {
            layers.push(Layer { name: x.layer.clone(), description: String::new() });
        }
    }
    let cited: BTreeSet<String> = w.sources().into_iter().map(String::from).collect();
    let mut parts = w.parts;
    for x in &mut parts {
        let names = || x.technology.split(',').map(str::trim);
        let language = names().find_map(|n| p.config.languages.values().find(|l| l.name.eq_ignore_ascii_case(n)));
        (x.badge, x.color) = match (x.kind, language) {
            (PartKind::Own, Some(l)) => (x.icon.is_none().then(|| l.badge.clone()), l.color.clone()),
            (PartKind::Own, None) => (None, "verde".into()),
            (PartKind::Data, _) => (None, "ocre".into()),
            (PartKind::External | PartKind::User, _) => (None, "gris".into()),
        };
    }
    let (author, date, noted) = w.made.map(|m| (m.author, m.date.to_string(), m.sources)).unwrap_or_default();
    let changed = noted.iter().filter(|(source, hash)| cited.contains(*source) && fingerprint(p, source).as_ref() != Some(hash));
    let given = |t: String| Some(t).filter(|t| !t.is_empty());
    let mut a = Architecture {
        path: PATH.into(),
        layers,
        parts,
        flows: w.flows,
        technologies: w.technologies,
        author: given(author),
        date: given(date),
        outdated: changed.map(|(source, _)| source.clone()).collect(),
        text: String::new(),
    };
    a.text = a.written();
    a
}

impl Architecture {
    fn written(&self) -> String {
        let mut t = String::new();
        if !self.outdated.is_empty() {
            let _ = writeln!(
                t,
                "{}\n",
                say!("Puede estar desactualizado: cambió {}.", "It may be out of date. Changed since then: {}.", self.outdated.join(", "))
            );
        }
        let name = |id: &str| self.parts.iter().find(|x| x.id == id).map_or(id, |x| x.name.as_str()).to_string();
        for l in &self.layers {
            let _ = writeln!(t, "{}{}", l.name, if l.description.is_empty() { String::new() } else { format!(": {}", l.description) });
            for x in self.parts.iter().filter(|x| x.layer == l.name) {
                let technology = if x.technology.is_empty() { String::new() } else { format!(" ({})", x.technology) };
                let source = x.source.as_ref().map(|s| format!(", {s}")).unwrap_or_default();
                let _ = writeln!(t, "  {}{technology}{source}", x.name);
                for f in self.flows.iter().filter(|f| f.from == x.id) {
                    let _ = writeln!(t, "    → {}{}", name(&f.to), if f.text.is_empty() { String::new() } else { format!(": {}", f.text) });
                }
            }
        }
        if !self.technologies.is_empty() {
            let _ = writeln!(t, "{}", say!("Tecnologías", "Technologies"));
        }
        for x in &self.technologies {
            let _ = writeln!(t, "  {} ({})", format!("{} {}", x.name, x.version).trim(), x.source);
        }
        t
    }
}

fn fingerprint(p: &Project, source: &str) -> Option<String> {
    p.read(source).ok().map(|l| l.hash[..SHORT].to_string())
}

fn line_of(text: &str, value: &str) -> u32 {
    text.lines().position(|l| value != "\"\"" && l.contains(value)).map_or(1, |n| n as u32 + 1)
}

fn capital(text: &str) -> String {
    let mut c = text.chars();
    c.next().map(|first| first.to_uppercase().chain(c).collect()).unwrap_or_default()
}

/// With seconds, as TOML writes it.
fn now_in_utc() -> String {
    utc(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()))
}

fn utc(seconds: u64) -> String {
    let (day, rest) = (seconds / 86_400, seconds % 86_400);
    // Counting years from March, leap days go last. See http://howardhinnant.github.io/date_algorithms.html
    let z = day + 719_468;
    let (era, day) = (z / 146_097, z % 146_097);
    let year = (day - day / 1_460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let date = day - (153 * month + 2) / 5 + 1;
    let month = if month < 10 { month + 3 } else { month - 9 };
    let year = year + era * 400 + u64::from(month <= 2);
    format!("{year:04}-{month:02}-{date:02}T{:02}:{:02}:{:02}Z", rest / 3_600, rest / 60 % 60, rest % 60)
}

const EXAMPLE_SPANISH: &str = r#"formato = 1

# Opcional: el orden de las capas, de arriba abajo, y qué hay que saber de cada una.
[[capas]]
nombre = "Nombre de una capa"
descripcion = "Qué hay que saber de esta capa"

[[partes]]
id = "parte-uno"
nombre = "Nombre de la parte"
capa = "Nombre de una capa"
tecnologia = "Tecnología principal, otra"
fuente = "ruta/al/archivo-que-lo-comprueba"

[[partes]]
id = "parte-dos"
nombre = "Nombre de otra parte"
capa = "Nombre de otra capa"
tipo = "datos"

[[conexiones]]
de = "parte-uno"
a = "parte-dos"
texto = "qué le pide o le manda"

[[tecnologias]]
nombre = "Nombre de la tecnología"
version = "como está escrita en su archivo"
fuente = "ruta/al/archivo-que-la-declara"
"#;
const EXAMPLE_ENGLISH: &str = r#"formato = 1

# Optional: the order of the layers, from top to bottom, and what to know about each one.
[[capas]]
nombre = "Name of a layer"
descripcion = "What to know about this layer"

[[partes]]
id = "part-one"
nombre = "Name of the part"
capa = "Name of a layer"
tecnologia = "Main technology, another one"
fuente = "path/to/the-file-that-proves-it"

[[partes]]
id = "part-two"
nombre = "Name of another part"
capa = "Name of another layer"
tipo = "datos"

[[conexiones]]
de = "part-one"
a = "part-two"
texto = "what it asks for or sends"

[[tecnologias]]
nombre = "Name of the technology"
version = "as it is written in its file"
fuente = "path/to/the-file-that-declares-it"
"#;

fn assignment(p: &Project, drawing: Option<&Architecture>) -> Result<String, Error> {
    let l = p.language();
    let found = Rules::load()?.technologies(p, l);
    let found: String = found.iter().map(|f| format!("- {} ({})\n", f.value, f.source)).collect();
    let found = if found.is_empty() { l.of("- Nada que se pueda comprobar.\n", "- Nothing that can be checked.\n").into() } else { found };
    let example = l.of(EXAMPLE_SPANISH, EXAMPLE_ENGLISH);
    let (what, changed) = match drawing {
        None => (l.of("Haz", "Make"), String::new()),
        Some(a) => {
            let start = l.of(
                "\nEl actual está en ese archivo. Parte de una copia y cambia solo lo que ya no sea cierto.",
                "\nThe current one is in that file. Start from a copy and change only what is no longer true.",
            );
            let list: String = a.outdated.iter().map(|s| format!("- `{s}`\n")).collect();
            if list.is_empty() {
                (l.of("Revisa", "Review"), format!("{start}\n"))
            } else {
                (
                    l.of("Actualiza", "Update"),
                    write_in!(l, "{start} Desde que se hizo cambió:\n\n{list}", "{start} Changed since it was made:\n\n{list}"),
                )
            }
        }
    };
    Ok(write_in!(
        l,
        "{what} el diagrama de arquitectura de «{}»: `{PATH}`. Tú escribes los datos; la aplicación lo dibuja.
{changed}
## Qué encontró la aplicación

{found}
## Cómo hacerlo

1. Lee `AGENTS.md`, lo que enlaza y los archivos que declaran tecnologías y servicios.
2. Escríbelo en `{DRAFTS}/arquitectura.toml`. Este ejemplo solo enseña el formato: no describe este proyecto. Cambia todos sus valores por lo que compruebes aquí, y no copies sus partes, capas ni tecnologías.

```toml
{example}```

3. `tipo` puede ser `propio`, que es lo normal, `datos`, `externo` o `usuario`. Con `icono` puedes elegir uno de lucide.dev.
4. Entrégalo: `ai-orchestra propose {DRAFTS}/arquitectura.toml --author \"tu nombre\" --reason \"por qué\"`. Si algo está mal, te dice qué corregir. Yo decido en AI Orchestra.

## Límites

- No inventes. Cada parte propia lleva como `fuente` el archivo donde se comprueba, y cada versión se escribe como está en el suyo. Lo que no encuentres, dilo y pregúntame.
- Una parte es algo que se ejecuta, se guarda o se usa por separado; no una carpeta ni una clase. Lo normal son menos de doce.
- No escribas `[hecho]`: lo anota la aplicación.
- No cambies código. Fuera de `{DRAFTS}/`, no escribas directo en `.ai-orchestra/`.
",
        "{what} the architecture diagram of \"{}\": `{PATH}`. You write the data; the app draws it.
{changed}
## What the app found

{found}
## How to do it

1. Read `AGENTS.md`, what it links to and the files that declare technologies and services.
2. Write it in `{DRAFTS}/arquitectura.toml`. This example only shows the format: it doesn't describe this project. Change all of its values for what you check here, and don't copy its parts, layers or technologies. The keys are always in Spanish.

```toml
{example}```

3. `tipo` can be `propio` (the project's own, which is the usual one), `datos` (data), `externo` (external) or `usuario` (user). With `icono` you can choose one from lucide.dev.
4. Hand it in: `ai-orchestra propose {DRAFTS}/arquitectura.toml --author \"your name\" --reason \"why\"`. If something is wrong, it tells you what to fix. I decide in AI Orchestra.

## Limits

- Don't make things up. Each part of the project has as its `fuente` the file where it can be checked, and each version is written as it is in its own. If you can't find something, say so and ask me.
- A part is something that runs, is stored or is used separately; not a folder or a class. Usually there are fewer than twelve.
- Don't write `[hecho]`: the app adds it.
- Don't change code. Outside `{DRAFTS}/`, don't write directly in `.ai-orchestra/`.
",
        p.name()
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_are_right() {
        assert_eq!(utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc(951_782_399), "2000-02-28T23:59:59Z");
        assert_eq!(utc(951_782_400), "2000-02-29T00:00:00Z");
        assert_eq!(utc(1_798_004_312), "2026-12-23T05:38:32Z");
    }

    #[test]
    fn the_examples_for_agents_are_valid() {
        assert!([EXAMPLE_SPANISH, EXAMPLE_ENGLISH].iter().all(|e| parse(e).unwrap().parts.len() == 2));
    }
}
