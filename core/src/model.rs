//! What the core hands to the screens: files, connections, issues and classes.
//! Paths are relative to the project and use `/`. The root is the empty string.

use crate::language::say;
use serde::Serialize;
use std::fmt;
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectFile {
    pub path: String,
    pub kind: String,
    pub reason: Reason,
    pub language: Option<String>,
    pub size: u64,
    /// Milliseconds since 1970.
    pub modified: u64,
    /// For a symlink, the project file it leads to.
    pub points_to: Option<String>,
    /// Git ignores it, but an agent does receive it (for example, `CLAUDE.local.md`).
    pub ignored_by_git: bool,
}

/// Why a file has the kind it has.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Reason {
    pub level: RuleLevel,
    pub rule: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum RuleLevel {
    NoRule,
    General,
    Project,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
pub struct Connection {
    pub from: String,
    pub to: String,
    pub kind: ConnectionKind,
    pub line: Option<usize>,
    pub status: TargetStatus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ConnectionKind {
    Imports,
    Mentions,
    Tests,
    Inherits,
    Uses,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum TargetStatus {
    Exists,
    Missing,
    /// Outside the project: not checked.
    Outside,
    /// It may hold secrets: not read.
    Hidden,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Issue {
    pub kind: IssueKind,
    pub severity: Severity,
    /// File or folder.
    pub path: String,
    pub line: Option<usize>,
    pub message: String,
    pub fix: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum IssueKind {
    BrokenLink,
    ImportCycle,
    UnreadGuide,
    FolderWithoutGuide,
    UnmentionedGuide,
    InvalidSettings,
    /// The index leads to something that is not there any more.
    StaleIndex,
    /// An important folder the index says nothing about.
    UnlistedFolder,
    /// Something in `red.toml`.
    InvalidNetwork,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
}

/// Many similar files in one folder, shown as one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct FileGroup {
    pub folder: String,
    pub kind: String,
    pub extension: String,
    pub count: usize,
}

/// Data for a UML diagram.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Class {
    pub name: String,
    pub kind: ClassKind,
    pub line: usize,
    pub inherits: Vec<String>,
    pub fields: Vec<Member>,
    pub methods: Vec<Member>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum ClassKind {
    Class,
    Interface,
    Enum,
    Record,
    Struct,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Member {
    pub visibility: Visibility,
    pub name: String,
    /// Methods only, with their parentheses.
    pub params: Option<String>,
    pub type_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize, TS)]
#[ts(export)]
pub enum Visibility {
    #[serde(rename = "publico")]
    Public,
    #[serde(rename = "protegido")]
    Protected,
    #[serde(rename = "paquete")]
    Package,
    #[serde(rename = "privado")]
    Private,
}

impl Visibility {
    pub fn sign(self) -> char {
        match self {
            Self::Public => '+',
            Self::Protected => '#',
            Self::Package => '~',
            Self::Private => '-',
        }
    }
}

impl std::fmt::Display for Member {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} {}{}", self.visibility.sign(), self.name, self.params.as_deref().unwrap_or(""))?;
        match &self.type_name {
            Some(t) => write!(f, ": {t}"),
            None => Ok(()),
        }
    }
}

#[derive(Debug)]
pub enum Error {
    NotAFolder(String),
    Unavailable(String),
    Secret(String),
    NotText(String),
    NoStructure(String),
    Config(String),
    Watch(String),
    Save(String),
    Move(String),
    Prepare(String),
    Proposal(String),
    Logbook(String),
    Document(String),
    Step(String),
    Comment(String),
    Tests(String),
    Script(String),
    Work(String),
    Network(String),
    Sync(String),
    /// Git could not get to the online repository.
    Offline,
    /// It got there, and it was told no.
    NoAccess {
        push: bool,
    },
    Notebook(String),
    BadName(String),
    NotApproved,
    Exists(String),
    ChangedOutside(String),
    Invalid(Vec<crate::notebook::Diagnostic>),
}

impl std::error::Error for Error {}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let text = match self {
            Self::NotAFolder(x) => say!("No encuentro la carpeta «{x}».", "There is no folder `{x}`."),
            Self::Unavailable(x) => say!("«{x}» está fuera del proyecto o no existe.", "`{x}` is outside the project or doesn't exist."),
            Self::Secret(x) => say!("«{x}» puede tener secretos, así que no se muestra.", "`{x}` may hold secrets, so it isn't shown."),
            Self::NotText(x) => say!("«{x}» no es texto o es demasiado grande para mostrarse.", "`{x}` isn't text or is too big to show."),
            Self::NoStructure(x) => say!("Todavía no sé leer la estructura de «{x}».", "The structure of `{x}` can't be read yet."),
            Self::Config(x) => say!("La configuración incluida tiene un error: {x}", "The built-in configuration has an error: {x}"),
            Self::Watch(x) => say!("No puedo avisar de los cambios en la carpeta: {x}", "Can't watch the folder for changes: {x}"),
            Self::Save(x) => say!("No pude guardar en tu carpeta personal: {x}", "Couldn't save in your personal folder: {x}"),
            Self::Notebook(x) => say!("No pude guardar en el cuaderno: {x}", "Couldn't save in the notebook: {x}"),
            Self::BadName(x) => say!(
                "«{x}» no sirve como nombre. Usa minúsculas sin acento, números y guiones.",
                "`{x}` can't be used as a name. Use lowercase letters without accents, numbers and hyphens."
            ),
            Self::NotApproved => say!(
                "Todavía no apruebas que se guarde en el cuaderno de este proyecto.",
                "You haven't approved saving in this project's notebook yet."
            ),
            Self::Exists(x) => say!("Ya existe «{x}».", "`{x}` already exists."),
            Self::ChangedOutside(x) => {
                say!(
                    "«{x}» cambió por fuera mientras lo editabas. No lo toqué.",
                    "`{x}` changed outside while you were editing it. It wasn't touched."
                )
            }
            Self::Move(x)
            | Self::Prepare(x)
            | Self::Proposal(x)
            | Self::Logbook(x)
            | Self::Document(x)
            | Self::Step(x)
            | Self::Comment(x)
            | Self::Tests(x)
            | Self::Script(x)
            | Self::Work(x)
            | Self::Network(x)
            | Self::Sync(x) => x.clone(),
            Self::Offline => say!(
                "No pude conectarme al repositorio en línea. Revisa tu conexión e inténtalo otra vez.",
                "Couldn't connect to the online repository. Check your connection and try again."
            ),
            Self::NoAccess { push: false } => say!(
                "Tu sesión de Git no puede leer el repositorio en línea. Revísala con `git fetch`.",
                "Your Git session can't read the online repository. Check it with `git fetch`."
            ),
            Self::NoAccess { push: true } => say!(
                "Tu sesión de Git puede leer el repositorio en línea, pero no subir. Pídele permiso a quien lo administra.",
                "Your Git session can read the online repository, but it can't push. Ask whoever manages it for permission."
            ),
            Self::Invalid(list) => list.iter().map(ToString::to_string).collect::<Vec<_>>().join("\n"),
        };
        f.write_str(&text)
    }
}
