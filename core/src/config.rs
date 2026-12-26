//! File kinds and languages. Everything comes from `config/`; here it is only read and validated.
//!
//! Settings files are written by people, so their keys are in Spanish (see `rename`).

use crate::language::{Language, say, spoken};
use crate::model::{Error, Reason, RuleLevel, Visibility};
use globset::{GlobBuilder, GlobMatcher};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

const FILE_KINDS: &str = include_str!("../../config/tipos.toml");
const LANGUAGES: [&str; 15] = [
    include_str!("../../config/lenguajes/java.toml"),
    include_str!("../../config/lenguajes/python.toml"),
    include_str!("../../config/lenguajes/typescript.toml"),
    include_str!("../../config/lenguajes/csharp.toml"),
    include_str!("../../config/lenguajes/rust.toml"),
    include_str!("../../config/lenguajes/c.toml"),
    include_str!("../../config/lenguajes/go.toml"),
    include_str!("../../config/lenguajes/javascript.toml"),
    include_str!("../../config/lenguajes/kotlin.toml"),
    include_str!("../../config/lenguajes/php.toml"),
    include_str!("../../config/lenguajes/ruby.toml"),
    include_str!("../../config/lenguajes/swift.toml"),
    include_str!("../../config/lenguajes/dart.toml"),
    include_str!("../../config/lenguajes/gdscript.toml"),
    include_str!("../../config/lenguajes/otros.toml"),
];
const COLORS: [&str; 8] = ["acento", "azul", "ciruela", "naranja", "verde", "ocre", "rojo", "gris"];
const SHAPES: [&str; 8] = ["lleno", "hoja", "sello", "globo", "clase", "punteada", "monton", "simple"];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GeneralConfig {
    #[serde(rename = "formato")]
    format: u32,
    #[serde(rename = "agrupar_desde")]
    group_above: usize,
    #[serde(rename = "codigo_sin_guia")]
    unguided_code_limit: usize,
    #[serde(rename = "secretos")]
    secrets: Vec<String>,
    #[serde(rename = "no_secretos")]
    not_secrets: Vec<String>,
    #[serde(rename = "tipos")]
    kinds: BTreeMap<String, RawFileKind>,
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Settings {
    #[serde(rename = "formato")]
    format: u32,
    #[serde(rename = "agrupar_desde")]
    group_above: Option<usize>,
    #[serde(rename = "codigo_sin_guia")]
    unguided_code_limit: Option<usize>,
    /// Of what the app writes in this project.
    #[serde(default, rename = "idioma")]
    language: Language,
    #[serde(default, rename = "importantes")]
    important: Vec<String>,
    #[serde(default, rename = "ignorar")]
    ignored: Vec<String>,
    #[serde(default, rename = "secretos")]
    secrets: Vec<String>,
    #[serde(default, rename = "tipos")]
    kinds: BTreeMap<String, RawFileKind>,
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct RawFileKind {
    #[serde(rename = "nombre")]
    name: Option<String>,
    #[serde(rename = "en_ingles")]
    english: Option<String>,
    #[serde(rename = "icono")]
    icon: Option<String>,
    #[serde(rename = "silueta")]
    shape: Option<String>,
    color: Option<String>,
    #[serde(rename = "avisar_sin_menciones")]
    warn_if_unmentioned: Option<bool>,
    #[serde(default, rename = "archivos")]
    files: Vec<String>,
    /// Same as `files`; reads better when extending a kind that already exists.
    #[serde(default, rename = "agregar")]
    add: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LanguagesFile {
    #[serde(rename = "lenguajes")]
    languages: BTreeMap<String, LanguageConfig>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct LanguageConfig {
    #[serde(rename = "nombre")]
    pub name: String,
    #[serde(rename = "marca")]
    pub badge: String,
    pub color: String,
    #[serde(rename = "extensiones")]
    pub extensions: Vec<String>,
    /// What a file's test is called; `{}` is the name without extension.
    #[serde(default, rename = "pruebas")]
    pub tests: Vec<String>,
    /// How a file says which others it uses. What each expression captures is the path or the names of what it brings.
    #[serde(default, rename = "importa")]
    pub imports: Vec<String>,
    #[serde(rename = "gramatica")]
    pub grammar: Option<String>,
    #[serde(rename = "consulta")]
    pub query: Option<String>,
    #[serde(rename = "consulta_de")]
    pub query_from: Option<String>,
    #[serde(rename = "visibilidad")]
    pub visibility: Option<Visibility>,
    #[serde(default, rename = "guion_es_privado")]
    pub underscore_is_private: bool,
    #[serde(default, rename = "omitir_parametros")]
    pub omit_params: Vec<String>,
    /// Inside a struct, when it is not the same as inside a class.
    #[serde(rename = "visibilidad_en_estructura")]
    pub struct_visibility: Option<Visibility>,
    /// Outside of a class: what each word means. The empty one is when there is none.
    #[serde(rename = "fuera_de_clase")]
    pub outside: Option<BTreeMap<String, Visibility>>,
    #[serde(default, rename = "mayuscula_es_publica")]
    pub capital_is_public: bool,
    /// What goes between the parameters and what it returns; `: ` if it is not said.
    #[serde(rename = "devuelve")]
    pub returns: Option<String>,
    /// Languages that use each other's code share it; if it is not said, it is the badge.
    #[serde(rename = "familia")]
    pub family: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct FileKind {
    pub name: String,
    /// For the terminal. `None` if the project gave it a name of its own.
    #[serde(skip)]
    pub english: Option<String>,
    pub icon: String,
    pub shape: String,
    pub color: String,
    pub warn_if_unmentioned: bool,
}

impl FileKind {
    pub(crate) fn spoken(&self) -> &str {
        spoken().of(None, self.english.as_deref()).unwrap_or(&self.name)
    }
}

struct Rule {
    kind: String,
    reason: Reason,
    glob: GlobMatcher,
    weight: (RuleLevel, bool, usize),
}

pub struct Config {
    pub kinds: BTreeMap<String, FileKind>,
    pub languages: BTreeMap<String, LanguageConfig>,
    pub group_above: usize,
    pub unguided_code_limit: usize,
    pub ignored: Vec<String>,
    pub language: Language,
    important: Vec<GlobMatcher>,
    secrets: Vec<GlobMatcher>,
    not_secrets: Vec<GlobMatcher>,
    rules: Vec<Rule>,
}

/// Compiles a path pattern. `*` does not cross folders; `**` does.
pub fn pattern(text: &str) -> Result<GlobMatcher, String> {
    GlobBuilder::new(text)
        .literal_separator(true)
        .build()
        .map(|g| g.compile_matcher())
        .map_err(|_| say!("el patrón «{text}» no se entiende", "can't understand the pattern `{text}`"))
}

fn name_pattern(text: &str) -> Result<GlobMatcher, String> {
    GlobBuilder::new(text)
        .case_insensitive(true)
        .build()
        .map(|g| g.compile_matcher())
        .map_err(|_| say!("el patrón «{text}» no se entiende", "can't understand the pattern `{text}`"))
}

fn rule(kind: &str, text: &str, level: RuleLevel) -> Result<Rule, String> {
    let last = text.rsplit('/').next().unwrap_or(text);
    let exact = !last.contains(['*', '?', '[', '{']);
    let literal_chars = text.chars().filter(|c| !matches!(c, '*' | '?' | '/')).count();
    Ok(Rule { kind: kind.into(), reason: Reason { level, rule: text.into() }, glob: pattern(text)?, weight: (level, exact, literal_chars) })
}

impl Config {
    /// General rules only.
    pub fn general() -> Result<Self, Error> {
        Self::read_general().map_err(Error::Config)
    }

    fn read_general() -> Result<Self, String> {
        let g: GeneralConfig = toml::from_str(FILE_KINDS).map_err(|e| e.to_string())?;
        check_format(g.format)?;
        let mut languages = BTreeMap::new();
        for text in LANGUAGES {
            let a: LanguagesFile = toml::from_str(text).map_err(|e| e.to_string())?;
            languages.extend(a.languages);
        }
        let mut c = Config {
            kinds: BTreeMap::new(),
            group_above: g.group_above,
            unguided_code_limit: g.unguided_code_limit,
            ignored: vec![],
            language: Language::default(),
            important: vec![],
            secrets: g.secrets.iter().map(|p| name_pattern(p)).collect::<Result<_, _>>()?,
            not_secrets: g.not_secrets.iter().map(|p| name_pattern(p)).collect::<Result<_, _>>()?,
            rules: vec![],
            languages,
        };
        for l in c.languages.values() {
            for ext in &l.extensions {
                c.rules.push(rule("codigo", &format!("**/*.{ext}"), RuleLevel::General)?);
            }
        }
        for (id, t) in g.kinds {
            c.add_kind(id, t, RuleLevel::General)?;
        }
        Ok(c)
    }

    /// General rules plus the project's settings. If the settings are invalid, returns
    /// the general rules and the explanation, so the project can be opened anyway.
    pub fn with_settings(settings: Option<&str>) -> Result<(Self, Option<SettingsError>), Error> {
        let mut c = Self::general()?;
        let Some(text) = settings else { return Ok((c, None)) };
        let error = match toml::from_str::<Settings>(text) {
            Err(e) => toml_error(text, &e),
            Ok(a) => match c.apply_settings(a) {
                Ok(()) => return Ok((c, None)),
                Err(message) => SettingsError { line: None, message },
            },
        };
        Ok((Self::general()?, Some(error)))
    }

    fn apply_settings(&mut self, a: Settings) -> Result<(), String> {
        check_format(a.format)?;
        self.group_above = a.group_above.unwrap_or(self.group_above);
        self.unguided_code_limit = a.unguided_code_limit.unwrap_or(self.unguided_code_limit);
        self.language = a.language;
        self.ignored = a.ignored;
        for p in &a.important {
            self.important.push(pattern(p.trim_end_matches('/'))?);
        }
        for p in &a.secrets {
            self.secrets.push(name_pattern(p)?);
        }
        for (id, t) in a.kinds {
            self.add_kind(id, t, RuleLevel::Project)?;
        }
        Ok(())
    }

    fn add_kind(&mut self, id: String, t: RawFileKind, level: RuleLevel) -> Result<(), String> {
        let previous = self.kinds.get(&id);
        let kind = FileKind {
            english: t.english.or(previous.filter(|_| t.name.is_none()).and_then(|p| p.english.clone())),
            name: t
                .name
                .or(previous.map(|p| p.name.clone()))
                .ok_or(say!("al tipo «{id}» le falta `nombre`", "the kind `{id}` is missing `nombre`"))?,
            icon: t.icon.or(previous.map(|p| p.icon.clone())).unwrap_or("file".into()),
            shape: t.shape.or(previous.map(|p| p.shape.clone())).unwrap_or("simple".into()),
            color: t.color.or(previous.map(|p| p.color.clone())).unwrap_or("gris".into()),
            warn_if_unmentioned: t.warn_if_unmentioned.or(previous.map(|p| p.warn_if_unmentioned)).unwrap_or(false),
        };
        if !COLORS.contains(&kind.color.as_str()) {
            return Err(say!(
                "el color «{}» del tipo «{id}» no existe. Usa uno de estos: {}",
                "there is no color `{}`, used by the kind `{id}`. Use one of these: {}",
                kind.color,
                COLORS.join(", ")
            ));
        }
        if !SHAPES.contains(&kind.shape.as_str()) {
            return Err(say!(
                "la silueta «{}» del tipo «{id}» no existe. Usa una de estas: {}",
                "there is no shape `{}`, used by the kind `{id}`. Use one of these: {}",
                kind.shape,
                SHAPES.join(", ")
            ));
        }
        for p in t.files.iter().chain(&t.add) {
            self.rules.push(rule(&id, p, level)?);
        }
        self.kinds.insert(id, kind);
        Ok(())
    }

    /// A file's kind and the rule that won.
    pub fn classify(&self, path: &str) -> (String, Reason) {
        self.rules
            .iter()
            .filter(|r| r.glob.is_match(path))
            .max_by(|a, b| a.weight.cmp(&b.weight).then_with(|| b.kind.cmp(&a.kind)))
            .map(|r| (r.kind.clone(), r.reason.clone()))
            .unwrap_or(("otro".into(), Reason { level: RuleLevel::NoRule, rule: String::new() }))
    }

    pub fn language(&self, path: &str) -> Option<&str> {
        let ext = extension(path)?.to_lowercase();
        self.languages.iter().find(|(_, l)| l.extensions.contains(&ext)).map(|(id, _)| id.as_str())
    }

    pub fn is_secret(&self, path: &str) -> bool {
        let name = path.rsplit('/').next().unwrap_or(path);
        !self.not_secrets.iter().any(|g| g.is_match(name)) && self.secrets.iter().any(|g| g.is_match(name))
    }

    pub fn is_important(&self, folder: &str) -> bool {
        self.important.iter().any(|g| g.is_match(folder))
    }
}

pub struct SettingsError {
    pub line: Option<usize>,
    pub message: String,
}

fn check_format(f: u32) -> Result<(), String> {
    match f {
        1 => Ok(()),
        _ => Err(say!(
            "`formato = {f}` es más nuevo que esta aplicación. Usa `formato = 1` o actualízala",
            "`formato = {f}` is newer than this app. Use `formato = 1` or update it"
        )),
    }
}

pub(crate) fn toml_error(text: &str, e: &toml::de::Error) -> SettingsError {
    let line = e.span().map(|s| text[..s.start.min(text.len())].matches('\n').count() + 1);
    SettingsError { line, message: explained(e.message()) }
}

/// The most common TOML errors, in plain words; the rest go through unchanged.
fn explained(m: &str) -> String {
    let between = |m: &str| m.split('`').nth(1).unwrap_or_default().to_string();
    if m.starts_with("unknown field") {
        say!("no conozco la opción `{}`", "unknown option `{}`", between(m))
    } else if m.starts_with("missing field") {
        say!("falta `{}`", "`{}` is missing", between(m))
    } else if m.starts_with("invalid type") {
        say!("un valor no es del tipo esperado ({m})", "a value doesn't have the expected type ({m})")
    } else {
        say!("no se entiende lo que está escrito ({m})", "can't understand what is written ({m})")
    }
}

pub fn extension(path: &str) -> Option<&str> {
    let name = path.rsplit('/').next()?;
    name.rsplit_once('.').filter(|(before, _)| !before.is_empty()).map(|(_, e)| e)
}
