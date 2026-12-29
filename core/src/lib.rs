//! The core of the explorer and the notebook. It knows nothing about screens and never runs what it reads.
//! Two parts are apart, because they use the network: `update`, which also runs the installer that the app itself
//! publishes, and `sync`, which runs the Git of this computer once a person turns it on for a project.

pub mod architecture;
pub mod check;
pub mod claude;
mod compare;
pub mod config;
mod detect;
pub mod documents;
mod files;
pub mod index;
mod issues;
mod kept;
pub mod language;
mod links;
pub mod logbook;
pub mod model;
pub mod network;
pub mod notebook;
pub mod outline;
pub mod outside;
mod paths;
mod pending;
pub mod personal;
pub mod places;
pub mod prepare;
mod project;
pub mod received;
pub mod runs;
pub mod scripts;
mod secrets;
pub mod specs;
pub mod structure;
pub mod sync;
pub mod update;
mod view;
mod watch;
pub mod work;

pub use compare::Stretch;
pub use files::fingerprint;
pub use kept::bring_home;
pub use pending::Pending;
pub use project::{FileContent, FileText, LinkTarget, Project};
pub use view::ProjectView;
pub use watch::{ProjectWatcher, watch};
