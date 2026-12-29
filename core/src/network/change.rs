//! A change that a person writes down: what a machine stops doing, who keeps it, what it starts with and since when.

use super::store::{append, appended, is_date, understand};
use super::{Catalog, Network, file, today};
use crate::language::say;
use crate::model::Error;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use ts_rs::TS;

#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct NetworkChange {
    pub machine: String,
    pub stops: Vec<ChangeStop>,
    pub starts: Vec<ChangeStart>,
    /// `None` if the person doesn't remember it.
    pub date: Option<String>,
    pub why: String,
}

#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct ChangeStop {
    pub service: String,
    /// The machine that keeps it, `nobody` or `unknown`. Empty while it isn't chosen.
    pub heir: String,
}

#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct ChangeStart {
    pub service: String,
    /// Empty if it isn't known who.
    pub users: Vec<String>,
}

/// How everything would be with the change, before anything is written.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TriedChange {
    pub network: Network,
    /// What is missing to write it down. Empty if nothing is.
    pub problem: String,
    /// What would be added to the file.
    pub lines: String,
}

const NOBODY: &str = "nobody";

fn text(root: &Path) -> Result<String, Error> {
    fs::read_to_string(file(root)).map_err(|e| Error::Network(say!("No pude leer `red.toml`: {e}", "Couldn't read `red.toml`: {e}")))
}

pub fn try_change(root: &Path, change: &NetworkChange) -> Result<TriedChange, Error> {
    let (catalog, before) = (Catalog::load()?, text(root)?);
    let (now, issues) = understand(&before, &catalog)?;
    if change.stops.is_empty() && change.starts.is_empty() {
        return Ok(TriedChange {
            network: now,
            problem: say!("Falta decir qué cambió.", "What changed is missing."),
            lines: String::new(),
        });
    }
    let problem = problem(&now, change, &catalog);
    // What isn't chosen yet is shown as if nobody knew it.
    let lines = lines(&now, change);
    let (network, after) = understand(&appended(&before, &lines), &catalog)?;
    let problem = match after.get(issues.len()..).and_then(|i| i.first()) {
        Some(new) if problem.is_empty() => new.why.clone(),
        _ => problem,
    };
    Ok(TriedChange { network, problem, lines })
}

/// Adds it at the end of the file.
pub fn note(root: &Path, change: &NetworkChange) -> Result<(), Error> {
    let tried = try_change(root, change)?;
    if !tried.problem.is_empty() {
        return Err(Error::Network(tried.problem));
    }
    append(root, &tried.lines)
}

fn problem(n: &Network, c: &NetworkChange, catalog: &Catalog) -> String {
    let short = |s: &str| catalog.service(s).map_or(s.to_string(), |s| s.short.clone());
    if let Some(d) = &c.date {
        if !is_date(d) || *d > today() {
            return say!("Escoge una fecha que ya haya pasado.", "Choose a date that has already passed.");
        }
        let late = c.stops.iter().filter_map(|s| n.doing(&c.machine).find(|x| x.service == s.service)).find(|x| x.from.as_ref() >= Some(d));
        if let Some(x) = late {
            let since = super::text::day(x.from.as_deref().unwrap_or_default());
            return say!(
                "{} empezó con {} el {since}. Escoge una fecha posterior.",
                "{} started with {} on {since}. Choose a later date.",
                c.machine,
                short(&x.service)
            );
        }
    }
    match c.stops.iter().find(|s| s.heir.is_empty()) {
        Some(s) => say!("Falta decir quién queda con {}.", "Who keeps {} is missing.", short(&s.service)),
        None => String::new(),
    }
}

fn lines(n: &Network, c: &NetworkChange) -> String {
    let q = |s: &str| toml_edit::Value::from(s).to_string();
    let all = |v: Vec<&str>| v.into_iter().map(q).collect::<Vec<_>>().join(", ");
    let mut out = vec!["[[cambio]]".to_string()];
    match &c.date {
        Some(d) => out.push(format!("fecha = {}", q(d))),
        None => out.push(format!("anotado = {} # la fecha no se sabe", q(&today()))),
    }
    out.push(format!("equipo = {}", q(&c.machine)));
    if !c.stops.is_empty() {
        out.push(format!("deja = [{}]", all(c.stops.iter().map(|s| s.service.as_str()).collect())));
    }
    if !c.starts.is_empty() {
        out.push(format!("empieza = [{}]", all(c.starts.iter().map(|s| s.service.as_str()).collect())));
    }
    for s in &c.starts {
        out.push(match s.users.len() {
            0 => format!("# quién usa {}: no se sabe", s.service),
            _ => format!("usan_{} = [{}]", s.service, all(s.users.iter().map(String::as_str).collect())),
        });
    }
    for s in &c.stops {
        out.push(match s.heir.as_str() {
            NOBODY => format!("# {}: ya nadie lo da", s.service),
            heir if n.machine(heir).is_some() => format!("{}_queda_en = {}", s.service, q(heir)),
            _ => format!("# {}: no se sabe quién lo da", s.service),
        });
    }
    if !c.why.trim().is_empty() {
        out.push(format!("por_que = {}", q(c.why.trim())));
    }
    out.join("\n")
}
