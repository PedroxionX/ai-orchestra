//! The core of the explorer and the notebook. It knows nothing about screens and never runs what it reads.

pub mod architecture;
pub mod claude;
mod compare;
pub mod config;
mod detect;
pub mod documents;
mod files;
pub mod index;
mod issues;
pub mod language;
mod links;
pub mod logbook;
pub mod model;
pub mod notebook;
pub mod outline;
mod paths;
pub mod personal;
pub mod places;
pub mod prepare;
mod project;
pub mod structure;
mod view;
mod watch;

pub use compare::Stretch;
pub use files::fingerprint;
pub use project::{FileContent, FileText, LinkTarget, Project};
pub use view::ProjectView;
pub use watch::{ProjectWatcher, watch};
