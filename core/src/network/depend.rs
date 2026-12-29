//! Which of the projects of the person depend on each machine. Only the ones that they have opened are looked at, and only what
//! their files say: the Git repository where they are, and the files that `config/red.toml` knows.

use super::{Catalog, Machine, Network};
use crate::language::say;
use serde::Serialize;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, rename = "NetworkDepend")]
pub struct Depend {
    /// The folder of the project, to go to it. Empty if the person only wrote its name.
    pub project: String,
    pub name: String,
    pub machine: String,
    pub service: String,
    /// What says so.
    pub how: String,
    /// It is written down that the machine gives that.
    pub written: bool,
}

pub fn depends(n: &Network, catalog: &Catalog, root: &Path, others: &[PathBuf]) -> Vec<Depend> {
    let mut out: Vec<Depend> = vec![];
    let mut seen = BTreeSet::new();
    for project in others.iter().filter(|o| *o != root && seen.insert((*o).clone())) {
        let name = project.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
        let mut add = |machine: &Machine, service: &str, how: String| {
            if out.iter().any(|d| Path::new(&d.project) == project && d.machine == machine.id && d.service == service) {
                return;
            }
            out.push(Depend {
                project: project.display().to_string(),
                name: name.clone(),
                machine: machine.id.clone(),
                service: service.into(),
                how,
                written: n.doing(&machine.id).any(|s| s.service == service),
            });
        };
        for host in remotes(project) {
            if let Some(m) = n.machines.iter().find(|m| is_it(m, &host, n)) {
                add(m, "git", say!("Su repositorio remoto está ahí", "Its remote repository is there"));
            }
        }
        for hint in &catalog.hints {
            if let Some(m) = n.machine(&hint.machine).filter(|_| project.join(&hint.file).is_file()) {
                add(m, &hint.service, say!("Tiene un {}", "It has a {}", hint.file));
            }
        }
    }
    for u in &n.uses {
        let project = others.iter().find(|o| o.file_name().is_some_and(|f| *f == *u.project)).map(|o| o.display().to_string());
        if n.machine(&u.machine).is_some() {
            out.push(Depend {
                project: project.unwrap_or_default(),
                name: u.project.clone(),
                machine: u.machine.clone(),
                service: u.service.clone(),
                how: say!("Lo anotaste tú", "You wrote it down"),
                written: n.doing(&u.machine).any(|s| s.service == u.service),
            });
        }
    }
    out
}

fn is_it(m: &Machine, host: &str, n: &Network) -> bool {
    let same = |a: &str| a.eq_ignore_ascii_case(host);
    m.address.as_deref().is_some_and(same) || same(&m.id) || n.lan.domain.as_deref().is_some_and(|d| same(&format!("{}.{d}", m.id)))
}

/// The computers that its Git configuration points to. Nothing else of it is kept: an address may carry a password.
fn remotes(project: &Path) -> Vec<String> {
    let Ok(text) = fs::read_to_string(project.join(".git/config")) else { return vec![] };
    let url = |l: &str| l.trim().strip_prefix("url").and_then(|r| r.trim_start().strip_prefix('=')).map(|u| u.trim().to_string());
    text.lines().filter_map(url).filter_map(|u| host_of(&u)).collect()
}

fn host_of(url: &str) -> Option<String> {
    let rest = match url.split_once("://") {
        Some(("file", _)) => return None,
        Some((_, rest)) => rest.split('/').next()?,
        // As in `git@frambuesa:repos/taller.git`. With a slash before the colon it is a folder.
        None => url.split_once(':').map(|(h, _)| h).filter(|h| !h.contains('/') && h.len() > 1)?,
    };
    let host = rest.rsplit('@').next()?;
    let host = if host.starts_with('[') { host.trim_start_matches('[').split(']').next()? } else { host.split(':').next()? };
    (!host.is_empty()).then(|| host.to_string())
}

#[cfg(test)]
mod tests {
    use super::host_of;

    #[test]
    fn an_address_of_git_says_only_which_computer_it_is() {
        for (url, host) in [
            ("git@frambuesa:repos/a.git", Some("frambuesa")),
            ("ssh://git@192.168.40.10:2222/a.git", Some("192.168.40.10")),
            ("http://ana:secret@192.168.40.10:3000/a.git", Some("192.168.40.10")),
            ("ssh://git@[fe80::1]:22/a.git", Some("fe80::1")),
            ("https://github.com/a/b", Some("github.com")),
            ("/home/ana/repos/a.git", None),
            ("../a:b.git", None),
            ("file:///a", None),
        ] {
            assert_eq!(host_of(url).as_deref(), host, "{url}");
        }
    }
}
