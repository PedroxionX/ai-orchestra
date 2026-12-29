//! What an agent asks to run in a machine. It only waits here: **it never runs by itself**, and each time the person sees it whole
//! and accepts it, or not.

use super::{Catalog, Network, moment_now};
use crate::files;
use crate::kept;
use crate::language::say;
use crate::model::Error;
use crate::project::Project;
use crate::scripts;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use ts_rs::TS;

pub(crate) const WANTED: &str = "correr";
/// With more, nobody would read them.
const MOST: usize = 20;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkWanted")]
#[serde(default)]
pub struct Wanted {
    #[serde(skip_deserializing)]
    pub id: String,
    pub by: String,
    pub why: String,
    pub at: i64,
    pub machines: Vec<String>,
    /// One of the scripts of the project.
    pub script: Option<String>,
    /// Or a service to restart, in a single machine.
    pub restart: Option<String>,
}

fn bad<T>(text: String) -> Result<T, Error> {
    Err(Error::Network(text))
}

fn folder(root: &Path) -> Result<PathBuf, Error> {
    kept::folder(root, WANTED).ok_or_else(|| Error::Network(say!("Este proyecto no es una red.", "This project isn't a network.")))
}

/// Leaves it for the person. Returns how it is called.
pub fn want(p: &Project, personal: &Path, n: &Network, mut new: Wanted) -> Result<String, Error> {
    (new.by, new.why) = (new.by.trim().into(), new.why.trim().into());
    if new.by.is_empty() || new.why.is_empty() {
        return bad(say!("Falta quién lo pide y por qué.", "Who asks for it and why are needed."));
    }
    if new.machines.is_empty() {
        return bad(say!("Falta decir en qué equipo.", "Say in which machine."));
    }
    for id in &new.machines {
        super::target(n, id)?;
    }
    match (&new.script, &new.restart) {
        (Some(id), None) => {
            if !scripts::view(p, personal)?.scripts.iter().any(|s| s.id == *id && !s.gone) {
                return bad(say!("No hay ningún script «{id}».", "There is no script `{id}`."));
            }
        }
        (None, Some(service)) => {
            let known = Catalog::load()?.service(service).is_some_and(|s| s.unit.is_some());
            if new.machines.len() != 1 || !known || !n.doing(&new.machines[0]).any(|s| s.service == *service) {
                return bad(say!(
                    "No está anotado que {} haga «{service}», o no se puede reiniciar.",
                    "It isn't written down that {} does `{service}`, or it can't be restarted.",
                    new.machines.join(", ")
                ));
            }
        }
        _ => return bad(say!("Pide un script o reiniciar un servicio.", "Ask for a script or to restart a service.")),
    }
    let all = wanted(p.root());
    if let Some(same) = all.iter().find(|w| (&w.machines, &w.script, &w.restart) == (&new.machines, &new.script, &new.restart)) {
        return Ok(same.id.clone());
    }
    if all.len() >= MOST {
        return bad(say!("Ya hay {MOST} esperando a la persona.", "There are already {MOST} waiting for the person."));
    }
    new.at = moment_now();
    let folder = folder(p.root())?;
    let fail = |e: &dyn std::fmt::Display| Error::Network(say!("No pude dejarlo: {e}", "Couldn't leave it: {e}"));
    let text = toml::to_string(&new).map_err(|e| fail(&e))?;
    kept::apart(&folder).map_err(|e| fail(&e))?;
    let id = files::fingerprint(text.as_bytes())[..12].to_string();
    kept::write(&folder.join(format!("{id}.toml")), &text).map_err(|e| fail(&e))?;
    Ok(id)
}

/// The oldest first. One that can't be understood isn't one.
pub fn wanted(root: &Path) -> Vec<Wanted> {
    let Some(all) = folder(root).ok().and_then(|f| fs::read_dir(f).ok()) else { return vec![] };
    let mut out: Vec<Wanted> = all
        .flatten()
        .filter_map(|e| {
            let id = e.file_name().to_str()?.strip_suffix(".toml")?.to_string();
            let plain = e.file_type().is_ok_and(|t| t.is_file()) && e.metadata().is_ok_and(|m| m.len() < 64 * 1024);
            let w: Wanted = toml::from_str(&fs::read_to_string(e.path()).ok().filter(|_| plain)?).ok()?;
            (!w.machines.is_empty() && w.script.is_some() != w.restart.is_some()).then_some(Wanted { id, ..w })
        })
        .collect();
    out.sort_by(|a, b| (a.at, &a.id).cmp(&(b.at, &b.id)));
    out
}

/// The person said yes or no. Returns who had asked.
pub fn answered(root: &Path, id: &str) -> Result<Option<String>, Error> {
    let Some(one) = wanted(root).into_iter().find(|w| w.id == id) else { return Ok(None) };
    fs::remove_file(folder(root)?.join(format!("{}.toml", one.id)))
        .map_err(|e| Error::Network(say!("No pude quitarlo: {e}", "Couldn't remove it: {e}")))?;
    Ok(Some(one.by))
}
