//! What the core hands to the screens: files, connections, issues and classes.
//! Paths are relative to the project and use `/`. The root is the empty string.

use serde::Serialize;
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

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("No encuentro la carpeta «{0}».")]
    NotAFolder(String),
    #[error("«{0}» está fuera del proyecto o no existe.")]
    Unavailable(String),
    #[error("«{0}» puede tener secretos, así que no se muestra.")]
    Secret(String),
    #[error("«{0}» no es texto o es demasiado grande para mostrarse.")]
    NotText(String),
    #[error("Todavía no sé leer la estructura de «{0}».")]
    NoStructure(String),
    #[error("La configuración incluida tiene un error: {0}")]
    Config(String),
    #[error("No puedo avisar de los cambios en la carpeta: {0}")]
    Watch(String),
    #[error("No pude guardar en tu carpeta personal: {0}")]
    Save(String),
    #[error("{0}")]
    Move(String),
    #[error("{0}")]
    Prepare(String),
    #[error("{0}")]
    Proposal(String),
    #[error("{0}")]
    Logbook(String),
    #[error("{0}")]
    Document(String),
    #[error("No pude guardar en el cuaderno: {0}")]
    Notebook(String),
    #[error("«{0}» no sirve como nombre. Usa minúsculas sin acento, números y guiones.")]
    BadName(String),
    #[error("Todavía no apruebas que se guarde en el cuaderno de este proyecto.")]
    NotApproved,
    #[error("Ya existe «{0}».")]
    Exists(String),
    #[error("«{0}» cambió por fuera mientras lo editabas. No lo toqué.")]
    ChangedOutside(String),
    #[error("{}", .0.iter().map(ToString::to_string).collect::<Vec<_>>().join("\n"))]
    Invalid(Vec<crate::notebook::Diagnostic>),
}
