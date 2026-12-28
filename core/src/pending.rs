//! What waits for a person in a project, in a few numbers. It is told also of the projects that nobody is looking at, so
//! nothing is read again or compared for this.

use crate::model::Severity;
use crate::notebook::{Notebooks, Tray, showcase};
use crate::project::Project;
use crate::work;
use serde::Serialize;
use std::path::Path;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct Pending {
    /// Texts to review. The ones for the personal notebook are not of a project: they would be in all of them.
    pub proposals: usize,
    pub mockups: usize,
    /// Cards that an agent proposes, or that are ready to be reviewed.
    pub work: usize,
    pub issues: usize,
    /// Some of those issues is an error.
    pub errors: bool,
}

impl Pending {
    pub fn of(project: &Project, personal: &Path) -> Self {
        let notebooks = Notebooks::open(personal.into(), Some(project.root()));
        Self {
            proposals: Tray::new(&notebooks, Some(project)).waiting(),
            mockups: showcase::waiting(personal, project),
            work: work::waiting(project, personal),
            issues: project.issues.len(),
            errors: project.issues.iter().any(|i| i.severity == Severity::Error),
        }
    }
}
