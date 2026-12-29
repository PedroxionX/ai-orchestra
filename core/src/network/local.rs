//! What stays in this computer: what the app may do in each machine, what each one answered, who was found in the network and the
//! last things that ran. It never travels: with Git, somebody else could give a permission for the person.

use super::{AddressFrom, Catalog, Facts, Machine, Network};
use crate::files;
use crate::language::say;
use crate::model::Error;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use ts_rs::TS;

const FOLDER: &str = "networks";
/// More of them say nothing new.
const MOST_DONE: usize = 200;

/// What the app may do in a machine, for the address and the user that the person saw when they allowed it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkPermit")]
#[serde(default)]
pub struct Permit {
    pub machine: String,
    pub address: String,
    pub user: String,
    pub port: u16,
    /// 0 only shows, 1 also checks, 2 also acts.
    pub level: u8,
    /// `scripts`, `term` and the services that it may restart.
    pub allows: Vec<String>,
}

pub type Permits = Vec<Permit>;

/// What a machine answered the last time.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct Reading {
    pub machine: String,
    pub ok: bool,
    /// In seconds, as the system counts them.
    pub at: i64,
    /// The last time that it answered.
    pub last: Option<i64>,
    /// When `facts` were read.
    pub read: Option<i64>,
    /// How many times in a row it hasn't answered.
    pub tries: u32,
    /// It answers again: since when it was silent.
    pub back: Option<i64>,
    /// Why nothing could be read inside, although it answers.
    pub closed: Option<String>,
    /// What each service answered, if it has where.
    pub services: BTreeMap<String, bool>,
    pub facts: Option<Facts>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkFound")]
#[serde(default)]
pub struct Found {
    pub ip: String,
    pub mac: Option<String>,
    pub host: Option<String>,
    pub maker: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkDoneEnd")]
#[serde(rename_all = "snake_case")]
pub enum DoneEnd {
    Ok,
    Fail,
    /// The connection was lost: nobody knows how it ended.
    #[default]
    Cut,
    Stopped,
}

/// Something that ran in a machine. What it wrote isn't kept.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkDone")]
#[serde(default)]
pub struct Done {
    pub machine: String,
    pub at: i64,
    pub end: DoneEnd,
    pub text: String,
    /// The service, if it was restarted.
    pub restarted: Option<String>,
    pub seconds: Option<u32>,
    /// The agent that proposed it.
    pub by: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkKnown")]
#[serde(default)]
pub struct Known {
    /// For whoever opens the file: its name doesn't say it.
    #[ts(skip)]
    #[serde(skip_serializing_if = "String::is_empty")]
    project: String,
    /// Which one is this computer, if the app created the network here.
    #[ts(skip)]
    pub(super) here: Option<String>,
    /// When it was searched.
    pub searched: Option<i64>,
    pub permits: Permits,
    pub readings: Vec<Reading>,
    pub found: Vec<Found>,
    pub done: Vec<Done>,
}

impl Known {
    pub fn reading(&self, machine: &str) -> Option<&Reading> {
        self.readings.iter().find(|r| r.machine == machine)
    }

    /// What it may do there. If the address or the user aren't the ones that were allowed, nothing.
    pub fn permit(&self, m: &Machine) -> Option<&Permit> {
        self.permits
            .iter()
            .find(|p| p.machine == m.id && p.address == m.address.clone().unwrap_or_default() && p.user == user(m) && p.port == port(m))
    }

    pub fn may(&self, m: &Machine, what: &str) -> bool {
        self.permit(m).is_some_and(|p| p.level == 2 && p.allows.iter().any(|a| a == what))
    }

    pub fn may_check(&self, m: &Machine) -> bool {
        self.permit(m).is_some_and(|p| p.level > 0)
    }
}

fn user(m: &Machine) -> String {
    m.user.clone().unwrap_or_default()
}

fn port(m: &Machine) -> u16 {
    m.ssh_port.unwrap_or(22)
}

fn path(root: &Path, personal: &Path) -> PathBuf {
    let print = files::fingerprint(root.as_os_str().as_encoded_bytes());
    personal.join(FOLDER).join(format!("{}.toml", &print[..16]))
}

pub fn load(root: &Path, personal: &Path) -> Result<Known, Error> {
    let file = path(root, personal);
    let fail = |e: &dyn std::fmt::Display| {
        Error::Network(say!(
            "No pude leer lo que esta computadora sabe de la red, en {}: {e}",
            "Couldn't read what this computer knows of the network, in {}: {e}",
            file.display()
        ))
    };
    match fs::read_to_string(&file) {
        Ok(text) => toml::from_str(&text).map_err(|e| fail(&e.message())),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Known::default()),
        Err(e) => Err(fail(&e)),
    }
}

fn change(root: &Path, personal: &Path, what: impl FnOnce(&mut Known)) -> Result<(), Error> {
    // Several machines may answer at once.
    static ONE: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let mut known = load(root, personal)?;
    what(&mut known);
    known.project = root.display().to_string();
    let fail = |e: &dyn std::fmt::Display| {
        Error::Network(say!("No pude guardar lo que se sabe de la red: {e}", "Couldn't save what is known of the network: {e}"))
    };
    let text = toml::to_string(&known).map_err(|e| fail(&e))?;
    files::replace(&path(root, personal), &text).map_err(|e| fail(&e))
}

/// The person says up to where it goes in one machine. Level 0 forgets it.
pub fn permit(root: &Path, personal: &Path, n: &Network, id: &str, level: u8, allows: &[String]) -> Result<(), Error> {
    let catalog = Catalog::load()?;
    let m = n.machine(id).ok_or_else(|| Error::Network(say!("No hay ningún equipo «{id}».", "There is no machine `{id}`.")))?;
    let enters = catalog.kind(&m.kind).is_some_and(|k| k.enters);
    if level > 0 && m.address.is_none() {
        return Err(Error::Network(say!("No se sabe la dirección de {id}.", "The address of {id} isn't known.")));
    }
    if level > 2 || (level == 2 && !enters) {
        return Err(Error::Network(say!("En {id} no se entra por SSH.", "One can't get in {id} by SSH.")));
    }
    let known = |a: &String| a == "scripts" || a == "term" || unit(m, a, &catalog).is_some();
    let allows = if level == 2 { allows.iter().filter(|a| known(a)).cloned().collect() } else { vec![] };
    let new = Permit { machine: id.into(), address: m.address.clone().unwrap_or_default(), user: user(m), port: port(m), level, allows };
    change(root, personal, |k| {
        k.permits.retain(|p| p.machine != id);
        if level > 0 {
            k.permits.push(new);
        }
    })
}

pub fn forget_permits(root: &Path, personal: &Path) -> Result<(), Error> {
    change(root, personal, |k| k.permits.clear())
}

/// What a service is called in the system of a machine.
pub(super) fn unit(m: &Machine, service: &str, catalog: &Catalog) -> Option<String> {
    m.units.get(service).cloned().or_else(|| catalog.service(service)?.unit.clone())
}

/// Keeps what one answered. If it didn't answer, what was known of it stays with its date.
pub fn save_reading(root: &Path, personal: &Path, mut new: Reading) -> Result<(), Error> {
    change(root, personal, |k| {
        let old = k.readings.iter().position(|r| r.machine == new.machine).map(|at| k.readings.remove(at)).unwrap_or_default();
        if new.ok {
            new.last = Some(new.at);
            new.read = new.facts.is_some().then_some(new.at);
            new.back = (!old.ok && old.at > 0).then_some(old.last).flatten();
        } else {
            new.last = old.last;
            new.tries = old.tries + 1;
        }
        // What was known of its inside stays, with its date, if this time nobody could look.
        let inside = |f: &Option<Facts>| f.as_ref().is_some_and(|f| f.os.is_some());
        if !new.ok || (inside(&old.facts) && !inside(&new.facts)) {
            (new.facts, new.read) = (old.facts, old.read);
        }
        k.readings.push(new);
    })
}

pub fn save_found(root: &Path, personal: &Path, at: i64, found: Vec<Found>) -> Result<(), Error> {
    change(root, personal, |k| {
        k.searched = Some(at);
        k.found = found;
    })
}

pub fn add_done(root: &Path, personal: &Path, done: Done) -> Result<(), Error> {
    change(root, personal, |k| {
        k.done.insert(0, done);
        k.done.truncate(MOST_DONE);
    })
}

/// Whether a service came back, right after restarting it.
pub fn save_service(root: &Path, personal: &Path, machine: &str, service: &str, answers: bool, at: i64) -> Result<(), Error> {
    change(root, personal, |k| {
        if let Some(r) = k.readings.iter_mut().find(|r| r.machine == machine) {
            (r.ok, r.at, r.last, r.tries) = (true, at, Some(at), 0);
            r.services.insert(service.into(), answers);
        }
    })
}

/// The person accepted the new address of a machine that this computer recognized by its MAC: what they allowed goes with it.
pub fn follow(root: &Path, personal: &Path, id: &str, address: &str) -> Result<(), Error> {
    change(root, personal, |k| k.permits.iter_mut().filter(|p| p.machine == id).for_each(|p| p.address = address.into()))
}

/// The network was created here.
pub fn is_here(root: &Path, personal: &Path, id: &str) -> Result<(), Error> {
    change(root, personal, |k| k.here = Some(id.into()))
}

/// Kept so that the words of the file and the ones of the screen stay together.
pub(super) fn assigned_word(a: AddressFrom) -> String {
    match a {
        AddressFrom::Fixed => say!("Fija", "Fixed"),
        AddressFrom::Kept => say!("Reservada", "Reserved"),
        AddressFrom::Lent => say!("Prestada", "Lent"),
    }
}
