//! A project ready to be drawn. The screens compute none of this.

use crate::config::FileKind;
use crate::model::*;
use crate::project::Project;
use serde::Serialize;
use std::collections::BTreeMap;
use ts_rs::TS;

/// More members do not fit in a tile; only their number is given.
const MAX_MEMBERS: usize = 8;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectView {
    pub name: String,
    pub root: String,
    /// It is a network, with its own screen.
    pub network: bool,
    pub files: Vec<ProjectFile>,
    pub folders: Vec<String>,
    pub connections: Vec<Connection>,
    pub issues: Vec<Issue>,
    pub groups: Vec<FileGroup>,
    /// Each file's classes, already written as in UML.
    pub class_cards: BTreeMap<String, Vec<ClassCard>>,
    pub kinds: BTreeMap<String, FileKind>,
    pub languages: BTreeMap<String, LanguageBadge>,
    pub hidden_files: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ClassCard {
    pub name: String,
    pub kind: ClassKind,
    pub line: usize,
    pub fields: Vec<String>,
    pub methods: Vec<String>,
    pub omitted: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LanguageBadge {
    pub name: String,
    pub badge: String,
    pub color: String,
    /// The app can read what its files declare.
    pub structure: bool,
}

impl From<&Class> for ClassCard {
    fn from(c: &Class) -> Self {
        let write_files = |v: &[Member]| v.iter().take(MAX_MEMBERS).map(ToString::to_string).collect();
        Self {
            name: c.name.clone(),
            kind: c.kind,
            line: c.line,
            fields: write_files(&c.fields),
            methods: write_files(&c.methods),
            omitted: c.fields.len().saturating_sub(MAX_MEMBERS) + c.methods.len().saturating_sub(MAX_MEMBERS),
        }
    }
}

impl From<&Project> for ProjectView {
    fn from(p: &Project) -> Self {
        let badge = |l: &crate::config::LanguageConfig| LanguageBadge {
            name: l.name.clone(),
            badge: l.badge.clone(),
            color: l.color.clone(),
            structure: l.grammar.is_some(),
        };
        Self {
            name: p.name(),
            root: p.root().display().to_string(),
            network: crate::network::is_network(p.root()),
            files: p.files.values().cloned().collect(),
            folders: p.folders.iter().cloned().collect(),
            connections: p.connections.clone(),
            issues: p.issues.clone(),
            groups: p.groups(),
            class_cards: p.classes.iter().map(|(r, c)| (r.clone(), c.iter().map(ClassCard::from).collect())).collect(),
            kinds: p.config.kinds.clone(),
            languages: p.config.languages.iter().map(|(id, l)| (id.clone(), badge(l))).collect(),
            hidden_files: p.hidden_files,
        }
    }
}
