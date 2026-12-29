//! What is sent to a machine, word by word. The person sees exactly this before it runs, and its seal says that it is still the
//! same when they accept. **Nothing runs from here.**

use super::local::unit;
use super::{Catalog, Known, Machine, Network, load, probe, store};
use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::project::Project;
use crate::scripts::{self, ReviewState, ScriptReview, quoted};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use ts_rs::TS;

/// It stops instead of asking for a password, and it doesn't wait forever.
const QUIET: [&str; 4] = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10"];
/// What can read a script from what it is given, and how.
const READS: [(&str, &str); 9] = [
    ("bash", "-s"),
    ("sh", "-s"),
    ("dash", "-s"),
    ("zsh", "-s"),
    ("ksh", "-s"),
    ("python3", "-"),
    ("python", "-"),
    ("perl", "-"),
    ("ruby", "-"),
];

/// Where to get in.
#[derive(Debug, Clone, PartialEq)]
pub struct RemoteTarget {
    pub machine: String,
    pub address: String,
    pub port: u16,
    /// As SSH takes it: `casa@192.168.40.10`.
    pub login: String,
}

/// What a person asks: a script or an order written by them, and where.
#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct RemoteScript {
    /// Without it, `order` runs.
    pub script: Option<String>,
    pub order: String,
    pub machines: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RemoteMachine {
    pub machine: String,
    pub command: String,
}

/// All that a person sees before it runs.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RemoteReview {
    /// It runs only if all of this is still the same.
    pub seal: String,
    pub machines: Vec<RemoteMachine>,
    /// The script, and whether the person already read it. `None` if it is only an order.
    pub script: Option<ScriptReview>,
}

/// What runs in one machine.
#[derive(Debug, Clone, PartialEq)]
pub struct RemoteOrder {
    pub machine: String,
    /// It is this computer: it doesn't go through SSH.
    pub here: bool,
    /// What it is called in the terminal and in the history.
    pub command: String,
    pub words: Vec<String>,
    /// A file that is given to it, instead of what is written.
    pub input: Option<PathBuf>,
    pub folder: PathBuf,
}

pub fn target(n: &Network, id: &str) -> Result<RemoteTarget, Error> {
    let bad = |text: String| Err(Error::Network(text));
    let Some(m) = n.machine(id) else { return bad(say!("No hay ningún equipo «{id}».", "There is no machine `{id}`.")) };
    let Some(address) = &m.address else {
        return bad(say!("No se sabe la dirección de {id}.", "The address of {id} isn't known."));
    };
    if n.machines.iter().any(|o| o.id != m.id && o.address == m.address) {
        return bad(say!("Hay dos equipos con la dirección {address}.", "Two machines have the address {address}."));
    }
    let login = m.user.as_ref().map_or(address.clone(), |u| format!("{u}@{address}"));
    Ok(RemoteTarget { machine: id.into(), address: address.clone(), port: m.ssh_port.unwrap_or(22), login })
}

fn ssh(t: &RemoteTarget, quiet: bool) -> Vec<String> {
    let mut words = vec!["ssh".to_string()];
    if quiet {
        words.extend(QUIET.map(Into::into));
    }
    if t.port != 22 {
        words.extend(["-p".into(), t.port.to_string()]);
    }
    words.push(t.login.clone());
    words
}

fn shown(words: &[String]) -> String {
    words.iter().map(|w| quoted(w)).collect::<Vec<_>>().join(" ")
}

/// How to ask a machine to do something, without anybody there to answer.
pub fn order_for(t: &RemoteTarget, order: &str) -> Vec<String> {
    let mut words = ssh(t, true);
    words.push(order.into());
    words
}

/// To write in it: SSH may ask here, because what is asked is seen only by the person.
pub fn shell_order(t: &RemoteTarget) -> Vec<String> {
    ssh(t, false)
}

/// What it takes to restart a service, as the person sees it before accepting.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RestartReview {
    pub seal: String,
    /// The whole order, as it is sent.
    pub command: String,
    /// Where it has to answer again. `None` if nobody knows.
    pub port: Option<u16>,
    #[serde(skip)]
    pub target: RemoteTarget,
    #[serde(skip)]
    pub words: Vec<String>,
    /// What to ask if it doesn't come back.
    #[serde(skip)]
    pub status: Vec<String>,
}

pub fn review_restart(n: &Network, known: &Known, id: &str, service: &str) -> Result<RestartReview, Error> {
    let bad = |text: String| Err(Error::Network(text));
    let catalog = Catalog::load()?;
    let target = target(n, id)?;
    let Some(m) = n.machine(id).filter(|m| known.may(m, service)) else {
        return bad(say!("Reiniciar «{service}» no está permitido en {id}.", "Restarting `{service}` isn't allowed in {id}."));
    };
    if !n.doing(id).any(|s| s.service == service) {
        return bad(say!("No está anotado que {id} haga «{service}».", "It isn't written down that {id} does `{service}`."));
    }
    if super::moved(n, known).contains_key(id) {
        return bad(say!("{id} cambió de dirección.", "{id} changed its address."));
    }
    let Some(unit) = unit(m, service, &catalog).filter(|u| store::is_word(u)) else {
        return bad(say!("No se sabe cómo se llama «{service}» en {id}.", "It isn't known what `{service}` is called in {id}."));
    };
    let words = order_for(&target, &format!("sudo -n systemctl restart {unit}"));
    let command = shown(&words);
    Ok(RestartReview {
        seal: files::fingerprint(command.as_bytes()),
        command,
        port: port_of(m, service, &catalog),
        status: order_for(&target, &format!("systemctl status --no-pager --lines=8 {unit}")),
        target,
        words,
    })
}

/// Where a service answers in a machine.
pub fn port_of(m: &Machine, service: &str, catalog: &Catalog) -> Option<u16> {
    m.ports.get(service).copied().or_else(|| catalog.service(service)?.port)
}

struct Ready {
    review: RemoteReview,
    orders: Vec<RemoteOrder>,
}

/// `here` is which of the machines is this computer.
fn ready(p: &Project, personal: &Path, n: &Network, here: Option<&str>, asked: &RemoteScript) -> Result<Ready, Error> {
    if asked.machines.is_empty() {
        return Err(Error::Network(say!("Escoge un equipo.", "Choose a machine.")));
    }
    let script = asked.script.as_deref().map(|id| scripts::review(p, personal, id)).transpose()?;
    let reads = script.as_ref().map(|s| reader(p, s)).transpose()?;
    if script.is_none() && (asked.order.trim().is_empty() || asked.order.contains(['\n', '\r', '\0'])) {
        return Err(Error::Network(say!("Escribe una orden, en un solo renglón.", "Write an order, in a single line.")));
    }
    let mut orders = vec![];
    for id in &asked.machines {
        if orders.iter().any(|o: &RemoteOrder| o.machine == *id) {
            continue;
        }
        let local = here == Some(id.as_str());
        let order = match (&script, &reads) {
            (Some(s), Some((program, how))) if !local => {
                let words = order_for(&target(n, id)?, &format!("{program} {how}"));
                RemoteOrder {
                    machine: id.clone(),
                    here: false,
                    command: format!("{} < {}", shown(&words), quoted(&s.id)),
                    words,
                    input: Some(p.root().join(&s.id)),
                    folder: p.root().into(),
                }
            }
            (Some(s), _) => {
                // The same order as in any project.
                let (words, folder) = scripts::words_of(p, &s.id)?;
                RemoteOrder { machine: id.clone(), here: true, command: s.command.clone(), words, input: None, folder }
            }
            (None, _) => {
                let words =
                    if local { vec!["sh".into(), "-c".into(), asked.order.clone()] } else { order_for(&target(n, id)?, &asked.order) };
                let command = if local { asked.order.clone() } else { shown(&words) };
                RemoteOrder { machine: id.clone(), here: local, command, words, input: None, folder: p.root().into() }
            }
        };
        orders.push(order);
    }
    let machines: Vec<RemoteMachine> =
        orders.iter().map(|o| RemoteMachine { machine: o.machine.clone(), command: o.command.clone() }).collect();
    let all = format!("{:?} {:?}", machines, script.as_ref().map(|s| &s.seal));
    Ok(Ready { review: RemoteReview { seal: files::fingerprint(all.as_bytes()), machines, script }, orders })
}

pub fn review_remote(p: &Project, personal: &Path, n: &Network, here: Option<&str>, asked: &RemoteScript) -> Result<RemoteReview, Error> {
    Ok(ready(p, personal, n, here, asked)?.review)
}

/// What to run, if it is still what the person saw and they allowed it in all of them. `read` is that they say now that they read it.
pub fn reviewed_remote(
    p: &Project,
    personal: &Path,
    n: &Network,
    here: Option<&str>,
    asked: &RemoteScript,
    seal: &str,
    read: bool,
) -> Result<Vec<RemoteOrder>, Error> {
    let now = ready(p, personal, n, here, asked)?;
    if now.review.seal != seal {
        return Err(Error::Network(say!(
            "Algo cambió desde que lo viste. No corrí nada: revísalo otra vez.",
            "Something changed since you saw it. Nothing ran: review it again."
        )));
    }
    let known: Known = load(p.root(), personal)?;
    let moved = super::moved(n, &known);
    for o in now.orders.iter().filter(|o| !o.here) {
        let m = n.machine(&o.machine).filter(|m| known.may(m, "scripts"));
        if m.is_none() {
            return Err(Error::Network(say!("No permitiste correr scripts en {}.", "You didn't allow running scripts in {}.", o.machine)));
        }
        if moved.contains_key(&o.machine) {
            return Err(Error::Network(say!("{} cambió de dirección.", "{} changed its address.", o.machine)));
        }
    }
    if let Some(s) = &now.review.script {
        // It is the one that was seen, and this keeps that it was read.
        scripts::to_run(p, personal, &s.id, &s.seal, read || s.state == ReviewState::Reviewed)?;
    }
    Ok(now.orders)
}

/// Which program reads it there, as its first line says.
fn reader(p: &Project, s: &ScriptReview) -> Result<(String, &'static str), Error> {
    let whole = s.source.len() == 1 && s.source[0].line == 1 && p.files.contains_key(&s.id);
    let known = |name: &str| READS.iter().find(|(n, _)| *n == name).map(|(n, how)| (n.to_string(), *how));
    let first = s.source.first().and_then(|t| t.text.lines().next()).unwrap_or_default();
    let named = first.strip_prefix("#!").map(|r| {
        let mut words = r.split_whitespace().filter(|w| *w != "-S");
        let program = words.next().and_then(|w| w.rsplit('/').next()).unwrap_or_default();
        if program == "env" { words.next().unwrap_or_default().to_string() } else { program.to_string() }
    });
    let found = match named {
        Some(name) => known(&name),
        None if s.id.ends_with(".sh") => known("bash"),
        None => None,
    };
    found.filter(|_| whole).ok_or_else(|| {
        Error::Network(say!(
            "«{}» solo corre en esta computadora: no es un script que se le pueda pasar a otro equipo.",
            "`{}` only runs in this computer: it isn't a script that can be handed to another machine.",
            s.id
        ))
    })
}

/// What asks a machine how it is.
pub fn reading_order(t: &RemoteTarget) -> (Vec<String>, &'static str) {
    (order_for(t, "sh -s"), probe::SCRIPT)
}
