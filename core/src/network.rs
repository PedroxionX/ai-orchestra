//! A network as a project: its machines, what each one does, how they connect and what changed. What a person writes is in
//! `.ai-orchestra/red.toml` and travels with the project; what each machine answered and what the app may do there stay in this
//! computer. **Nothing connects from here**: only the window does it, with the orders that this prepares.

mod agent;
mod ask;
mod change;
mod depend;
mod failure;
mod here;
mod local;
mod orders;
mod probe;
mod store;
mod text;
mod wanted;

pub use agent::{RemoteWrote, for_agent};
pub(crate) use ask::check;
pub use ask::prompt;
pub use change::{ChangeStart, ChangeStop, NetworkChange, TriedChange, note, try_change};
pub use depend::{Depend, depends};
pub use failure::{SshFailure, ssh_failure};
pub use here::{Here, here};
pub use local::{
    Done, DoneEnd, Found, Known, Permit, Permits, Reading, add_done, follow, forget_permits, is_here, load, permit, save_found,
    save_reading, save_service,
};
pub use orders::{
    RemoteMachine, RemoteOrder, RemoteReview, RemoteScript, RemoteTarget, RestartReview, order_for, port_of, reading_order, review_remote,
    review_restart, reviewed_remote, shell_order, target,
};
pub use probe::{Certificate, Disk, Facts, Port, Reach, SCRIPT as READ_SCRIPT, Use, knocked, read_facts};
pub use store::{NewMachine, add_machines, create, name_from, readdress};
pub use text::written;
pub(crate) use wanted::WANTED;
pub use wanted::{Wanted, answered, want, wanted};

use crate::language::say;
use crate::model::{Error, Severity};
use crate::places;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use ts_rs::TS;

pub const FILE: &str = "red.toml";
const CONFIG: &str = include_str!("../../config/red.toml");
/// From here on, it is said that a disk is almost full.
const FULL: f64 = 0.9;

pub fn file(root: &Path) -> PathBuf {
    root.join(places::FOLDER).join(FILE)
}

/// Whether the project is a network. There is no other mark.
pub fn is_network(root: &Path) -> bool {
    file(root).is_file()
}

/* What a network can have */

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, TS)]
#[ts(export, rename = "NetworkKind")]
#[serde(deny_unknown_fields)]
pub struct Kind {
    pub id: String,
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(rename(deserialize = "en_ingles"))]
    pub english: String,
    #[serde(rename(deserialize = "icono"))]
    pub icon: String,
    #[serde(rename(deserialize = "lugar"))]
    pub place: Place,
    /// Whether one can get in by SSH.
    #[serde(rename(deserialize = "entra"))]
    pub enters: bool,
    #[serde(rename(deserialize = "palabras"))]
    pub words: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, TS)]
#[ts(export, rename = "NetworkService")]
#[serde(deny_unknown_fields)]
pub struct Service {
    pub id: String,
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(rename(deserialize = "corto"))]
    pub short: String,
    #[serde(rename(deserialize = "en_ingles"))]
    pub english: String,
    #[serde(rename(deserialize = "icono"))]
    pub icon: String,
    #[serde(rename(deserialize = "tono"))]
    pub tone: String,
    /// What it is called in systemd, to restart it.
    #[serde(rename(deserialize = "unidad"))]
    pub unit: Option<String>,
    #[serde(rename(deserialize = "puerto"))]
    pub port: Option<u16>,
    /// The whole house uses it, unless something else is said.
    #[serde(default, rename(deserialize = "para_todos"))]
    pub everyone: bool,
    #[serde(rename(deserialize = "palabras"))]
    pub words: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Ports {
    #[serde(rename = "toca")]
    knocks: Vec<u16>,
    #[serde(rename = "nombres")]
    names: BTreeMap<String, String>,
}

/// A file of a project that says that it depends on a machine.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Hint {
    #[serde(rename = "archivo")]
    file: String,
    #[serde(rename = "equipo")]
    machine: String,
    #[serde(rename = "servicio")]
    service: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Catalog {
    #[serde(rename = "formato")]
    _format: u32,
    #[serde(rename = "tipos")]
    pub kinds: Vec<Kind>,
    #[serde(rename = "servicios")]
    pub services: Vec<Service>,
    #[serde(rename = "puertos")]
    ports: Ports,
    #[serde(rename = "fabricantes")]
    makers: BTreeMap<String, String>,
    #[serde(rename = "pistas")]
    hints: Vec<Hint>,
}

impl Catalog {
    pub fn load() -> Result<Self, Error> {
        toml::from_str(CONFIG).map_err(|e| Error::Config(format!("red.toml: {e}")))
    }

    pub fn kind(&self, id: &str) -> Option<&Kind> {
        self.kinds.iter().find(|k| k.id == id)
    }

    pub fn service(&self, id: &str) -> Option<&Service> {
        self.services.iter().find(|s| s.id == id)
    }

    /// The ports to try in a machine that doesn't let anybody in.
    pub fn knocks(&self) -> &[u16] {
        &self.ports.knocks
    }

    fn port_name(&self, port: u16) -> Option<&str> {
        self.ports.names.get(&port.to_string()).map(String::as_str)
    }

    /// What a device usually is, by who made it.
    fn usually(&self, maker: &str) -> Option<&str> {
        self.makers.iter().find(|(m, _)| maker.contains(m.as_str())).map(|(_, what)| what.as_str())
    }
}

/* What a person wrote */

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, TS)]
#[ts(export, rename = "NetworkPlace")]
#[serde(rename_all = "snake_case")]
pub enum Place {
    #[serde(rename(deserialize = "casa"))]
    Home,
    #[serde(rename(deserialize = "afuera"))]
    Out,
}

/// How a machine has its address.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, TS)]
#[ts(export, rename = "AddressFrom")]
#[serde(rename_all = "snake_case")]
pub enum AddressFrom {
    #[serde(rename(deserialize = "fija"))]
    Fixed,
    #[serde(rename(deserialize = "reservada"))]
    Kept,
    #[serde(rename(deserialize = "prestada"))]
    Lent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, TS)]
#[ts(export, rename = "NetworkWire")]
#[serde(rename_all = "snake_case")]
pub enum Wire {
    Cable,
    Wifi,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Lan {
    /// As in `192.168.1.0/24`.
    pub range: Option<String>,
    pub gateway: Option<String>,
    pub dns: Option<String>,
    /// The last number of the first and the last address that the router lends.
    pub lends: Option<(u8, u8)>,
    pub domain: Option<String>,
    pub internet: Option<Internet>,
    pub vpn: Option<Vpn>,
    pub opens: Vec<Opening>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, TS)]
#[ts(export)]
pub struct Internet {
    pub ip: Option<String>,
    /// In Mb/s.
    #[serde(rename(deserialize = "bajada"))]
    pub down: Option<u32>,
    #[serde(rename(deserialize = "subida"))]
    pub up: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, TS)]
#[ts(export)]
pub struct Vpn {
    #[serde(rename(deserialize = "nombre"))]
    pub name: String,
    #[serde(rename(deserialize = "rango"))]
    pub range: Option<String>,
}

/// Something that the router lets in from the internet.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize, TS)]
#[ts(export)]
pub struct Opening {
    /// As in `2222/tcp`.
    #[serde(rename(deserialize = "desde"))]
    pub from: String,
    #[serde(rename(deserialize = "equipo"))]
    pub machine: String,
    #[serde(rename(deserialize = "puerto"))]
    pub port: u16,
    #[serde(default, rename(deserialize = "por_que"))]
    pub why: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, rename = "NetworkMachine")]
pub struct Machine {
    /// The name that the person gives it, which is also how it is told from the others.
    pub id: String,
    pub kind: String,
    pub model: String,
    pub place: Place,
    pub address: Option<String>,
    pub assigned: Option<AddressFrom>,
    pub user: Option<String>,
    /// The one of SSH, if it isn't 22.
    pub ssh_port: Option<u16>,
    pub wire: Option<Wire>,
    pub mac: Option<String>,
    /// A year, a month or a day, as it is known.
    pub since: Option<String>,
    /// Those that aren't the usual ones, by service.
    pub units: BTreeMap<String, String>,
    pub ports: BTreeMap<String, u16>,
}

/// What a machine did, from when and until when.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, rename = "NetworkSpan")]
pub struct Span {
    pub machine: String,
    pub service: String,
    /// `None` if nobody knows it.
    pub from: Option<String>,
    pub to: Option<String>,
    /// Empty if it isn't known who.
    pub users: Vec<String>,
    /// The whole house uses it.
    pub everyone: bool,
    /// `from` is when it was written down: nobody knows the real one.
    pub unsure: bool,
}

/// What `red.toml` says, already understood.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Network {
    pub lan: Lan,
    pub machines: Vec<Machine>,
    pub spans: Vec<Span>,
    /// Why something changed, by its date.
    pub why: BTreeMap<String, String>,
    /// Written by the person: a project that uses something of a machine.
    #[serde(skip)]
    uses: Vec<Use2>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
struct Use2 {
    #[serde(rename = "proyecto")]
    project: String,
    #[serde(rename = "equipo")]
    machine: String,
    #[serde(rename = "servicio")]
    service: String,
}

impl Network {
    pub fn machine(&self, id: &str) -> Option<&Machine> {
        self.machines.iter().find(|m| m.id == id)
    }

    /// What it does today.
    pub fn doing<'a>(&'a self, id: &'a str) -> impl Iterator<Item = &'a Span> {
        self.spans.iter().filter(move |s| s.machine == id && s.to.is_none())
    }
}

/* What the screens and the terminal show */

/// Something that a person should look at.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NetworkIssue {
    pub severity: Severity,
    pub text: String,
    pub why: String,
    /// The machine that it is about.
    pub machine: Option<String>,
    /// It is something in `red.toml` that isn't understood or repeats.
    pub written: bool,
}

/// Somebody that answered in the network and isn't written down.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Stranger {
    pub ip: String,
    pub mac: Option<String>,
    pub host: Option<String>,
    pub maker: Option<String>,
    /// What it usually is, and where that comes from.
    pub guess: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NetworkView {
    pub network: Network,
    /// The day of today, as the dates of the file.
    pub today: String,
    /// Which one is this computer, if it is any of them.
    pub here: Option<String>,
    /// What this computer is called.
    pub computer: String,
    pub depends: Vec<Depend>,
    pub issues: Vec<NetworkIssue>,
    pub known: Known,
    /// The ones that answered in another address, and which one.
    pub moved: BTreeMap<String, String>,
    pub strangers: Vec<Stranger>,
    pub kinds: Vec<Kind>,
    pub services: Vec<Service>,
    /// All that is asked when a machine is checked.
    pub reads_with: String,
    /// What agents ask to run. It waits for the person.
    pub wanted: Vec<Wanted>,
}

/// `others` are the folders of the projects that the person has opened in this computer.
pub fn view(p: &Project, personal: &Path, others: &[PathBuf]) -> Result<NetworkView, Error> {
    let catalog = Catalog::load()?;
    let (network, mut issues) = store::read(p.root(), &catalog)?;
    let known = load(p.root(), personal)?;
    let computer = here();
    let mine = here::which(&network, &computer, &known);
    let depends = depends(&network, &catalog, p.root(), others);
    let moved = moved(&network, &known);
    seen(&network, &known, &moved, &mut issues);
    missing(&network, &catalog, &depends, &mut issues);
    let strangers = strangers(&network, &known, &catalog, mine.as_deref(), &computer);
    // What is worse goes first, and the rest stay in the order in which they were found.
    issues.sort_by_key(|i| i.severity);
    Ok(NetworkView {
        network,
        today: today(),
        here: mine,
        computer: computer.name,
        depends,
        issues,
        known,
        moved,
        strangers,
        kinds: catalog.kinds,
        services: catalog.services,
        reads_with: probe::SCRIPT.into(),
        wanted: wanted(p.root()),
    })
}

/// Only what is wrong in the file, for whoever doesn't know what this computer has seen.
pub fn written_issues(root: &Path) -> Vec<NetworkIssue> {
    match Catalog::load().and_then(|c| store::read(root, &c)) {
        Ok((_, issues)) => issues,
        Err(e) => vec![NetworkIssue {
            severity: Severity::Error,
            text: say!("No se entiende la red anotada", "The network that was written down can't be read"),
            why: e.to_string(),
            machine: None,
            written: true,
        }],
    }
}

/// In seconds, as the system counts them.
pub fn moment_now() -> i64 {
    chrono::Local::now().timestamp()
}

pub fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

pub(crate) fn same_mac(a: &str, b: &str) -> bool {
    let clean = |m: &str| m.chars().filter(char::is_ascii_hexdigit).map(|c| c.to_ascii_lowercase()).collect::<String>();
    !clean(a).is_empty() && clean(a) == clean(b)
}

/// The same machine, by its MAC, in an address that isn't the one written down.
pub fn moved(n: &Network, known: &Known) -> BTreeMap<String, String> {
    let mac = |m: &Machine| m.mac.clone().or_else(|| known.reading(&m.id)?.facts.as_ref()?.mac.clone());
    let mut out = BTreeMap::new();
    for m in &n.machines {
        let (Some(mac), Some(address)) = (mac(m), &m.address) else { continue };
        let at: Vec<&Found> = known.found.iter().filter(|f| f.mac.as_deref().is_some_and(|x| same_mac(x, &mac))).collect();
        if !at.is_empty() && at.iter().all(|f| f.ip != *address) {
            out.insert(m.id.clone(), at[0].ip.clone());
        }
    }
    out
}

fn strangers(n: &Network, known: &Known, catalog: &Catalog, mine: Option<&str>, computer: &Here) -> Vec<Stranger> {
    let written: BTreeSet<&str> = n.machines.iter().filter_map(|m| m.address.as_deref()).collect();
    let macs: Vec<String> = n
        .machines
        .iter()
        .flat_map(|m| [m.mac.clone(), known.reading(&m.id).and_then(|r| r.facts.as_ref()?.mac.clone())])
        .flatten()
        .collect();
    let mut out: Vec<Stranger> = known
        .found
        .iter()
        .filter(|f| !written.contains(f.ip.as_str()) && !(mine.is_some() && computer.address.as_deref() == Some(&f.ip)))
        .filter(|f| !f.mac.as_deref().is_some_and(|x| macs.iter().any(|m| same_mac(m, x))))
        .map(|f| Stranger { guess: guess(f, catalog), ip: f.ip.clone(), mac: f.mac.clone(), host: f.host.clone(), maker: f.maker.clone() })
        .collect();
    out.sort_by_key(|s| s.ip.parse::<std::net::Ipv4Addr>().ok());
    out
}

fn guess(f: &Found, catalog: &Catalog) -> Option<String> {
    let first = u8::from_str_radix(f.mac.as_deref()?.get(..2)?, 16).ok()?;
    // This bit says that whoever has it chose it.
    if first & 2 != 0 {
        return Some(say!("Su MAC cambia sola, como la de un teléfono", "Its MAC changes by itself, like the one of a phone"));
    }
    catalog.usually(f.maker.as_deref()?).map(Into::into)
}

/// What was seen from this computer.
fn seen(n: &Network, known: &Known, moved: &BTreeMap<String, String>, issues: &mut Vec<NetworkIssue>) {
    let mut add =
        |severity, text, why, id: &str| issues.push(NetworkIssue { severity, text, why, machine: Some(id.into()), written: false });
    for (id, at) in moved {
        let written = n.machine(id).and_then(|m| m.address.as_deref()).unwrap_or_default();
        add(
            Severity::Warning,
            say!("{id} cambió de dirección", "{id} changed its address"),
            say!("Anotada {written}, contestó en {at}.", "It is written as {written} and it answered in {at}."),
            id,
        );
    }
    for m in &n.machines {
        let Some(r) = known.reading(&m.id) else { continue };
        let when = text::moment(r.at);
        if !r.ok {
            add(
                Severity::Error,
                say!("{}: no responde", "{}: it doesn't answer", m.id),
                say!("Se comprobó {when}.", "It was checked {when}."),
                &m.id,
            );
            continue;
        }
        for (service, answers) in &r.services {
            if !answers && n.doing(&m.id).any(|s| s.service == *service) {
                let name = Catalog::load().ok().and_then(|c| c.service(service).map(|s| s.short.clone())).unwrap_or(service.clone());
                add(
                    Severity::Error,
                    say!("{}: {name} no responde", "{}: {name} doesn't answer", m.id),
                    say!("Se comprobó {when}.", "It was checked {when}."),
                    &m.id,
                );
            }
        }
        if let Some(d) = r.facts.as_ref().and_then(|f| f.fullest()).filter(|d| d.share() >= FULL) {
            let share = (d.share() * 100.0).round();
            let read = text::moment(r.read.unwrap_or(r.at));
            add(
                Severity::Warning,
                say!("{}: disco al {share} %", "{}: disk at {share}%", m.id),
                say!("Se leyó {read}.", "It was read {read}."),
                &m.id,
            );
        }
    }
}

/// Projects that point to a machine for something that isn't written down there.
fn missing(n: &Network, catalog: &Catalog, depends: &[Depend], issues: &mut Vec<NetworkIssue>) {
    let mut odd: BTreeMap<(&str, &str), Vec<&Depend>> = BTreeMap::new();
    for d in depends.iter().filter(|d| !d.written) {
        odd.entry((&d.machine, &d.service)).or_default().push(d);
    }
    for ((id, service), all) in odd {
        if n.machine(id).is_none() {
            continue;
        }
        let names = text::list(&all.iter().map(|d| d.name.as_str()).collect::<Vec<_>>());
        let what = catalog.service(service).map_or(service, |s| &s.name);
        let (text, why) = if service == "git" {
            (
                say!(
                    "{} su repositorio en {id}",
                    "{} their repository in {id}",
                    if all.len() == 1 {
                        say!("1 proyecto guarda", "1 project keeps")
                    } else {
                        say!("{} proyectos guardan", "{} projects keep", all.len())
                    }
                ),
                say!(
                    "Ahí no está anotado ningún servidor de Git. Lo dice la configuración de Git de {names}.",
                    "No Git server is written down there. The Git configuration of {names} says it."
                ),
            )
        } else {
            (
                say!("{names} usa algo de {id} que no está anotado", "{names} uses something of {id} that isn't written down"),
                say!("Falta anotar que ahí está «{what}». {}.", "It isn't written down that `{what}` is there. {}.", all[0].how),
            )
        };
        issues.push(NetworkIssue { severity: Severity::Warning, text, why, machine: Some(id.into()), written: false });
    }
}
