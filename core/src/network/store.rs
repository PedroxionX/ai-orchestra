//! Reading and writing `red.toml`. What a person writes by hand, or a later version adds, stays as it is; what isn't understood
//! is said, and the rest is still shown.

use super::{
    AddressFrom, Catalog, Here, Internet, Lan, Machine, Network, NetworkIssue, Opening, Place, Span, Use2, Vpn, Wire, file, today,
};
use crate::files;
use crate::language::say;
use crate::model::{Error, Severity};
use crate::places::FOLDER;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use toml::Value;
use toml_edit::DocumentMut;
use ts_rs::TS;

const FORMAT: i64 = 1;

/// One part of the file as it is written. Each one is read apart, so that a mistake doesn't hide the others.
#[derive(Default, Deserialize)]
#[serde(default)]
struct RawLan {
    #[serde(rename = "rango")]
    range: Option<String>,
    #[serde(rename = "salida")]
    gateway: Option<String>,
    dns: Option<String>,
    #[serde(rename = "presta")]
    lends: Option<(u8, u8)>,
    #[serde(rename = "dominio")]
    domain: Option<String>,
    internet: Option<Internet>,
    vpn: Option<Vpn>,
    #[serde(rename = "abierto")]
    opens: Vec<Value>,
}

#[derive(Deserialize)]
struct RawMachine {
    #[serde(rename = "nombre")]
    name: String,
    #[serde(default, rename = "tipo")]
    kind: String,
    #[serde(default, rename = "modelo")]
    model: String,
    #[serde(rename = "lugar")]
    place: Option<Place>,
    #[serde(rename = "direccion")]
    address: Option<String>,
    #[serde(rename = "asignada")]
    assigned: Option<AddressFrom>,
    #[serde(rename = "usuario")]
    user: Option<String>,
    #[serde(rename = "puerto_ssh")]
    ssh_port: Option<u16>,
    #[serde(rename = "conexion")]
    wire: Option<Wire>,
    mac: Option<String>,
    #[serde(rename = "desde")]
    since: Option<Value>,
    #[serde(default, rename = "unidades")]
    units: BTreeMap<String, String>,
    #[serde(default, rename = "puertos")]
    ports: BTreeMap<String, u16>,
}

fn issue(severity: Severity, text: String, why: String, machine: Option<&str>) -> NetworkIssue {
    NetworkIssue { severity, text, why, machine: machine.map(Into::into), written: true }
}

fn unread(what: String, why: impl std::fmt::Display) -> NetworkIssue {
    issue(Severity::Error, what, say!("Está en `{FOLDER}/red.toml`: {why}.", "It is in `{FOLDER}/red.toml`: {why}."), None)
}

fn text_of(root: &Path) -> Result<String, Error> {
    let path = file(root);
    if !files::stays_inside(root, &path) {
        return Err(Error::Network(say!("`red.toml` lleva fuera del proyecto.", "`red.toml` leads outside the project.")));
    }
    fs::read_to_string(&path).map_err(|e| Error::Network(say!("No pude leer `red.toml`: {e}", "Couldn't read `red.toml`: {e}")))
}

pub(super) fn read(root: &Path, catalog: &Catalog) -> Result<(Network, Vec<NetworkIssue>), Error> {
    understand(&text_of(root)?, catalog)
}

/// Also what is proposed, before it is in the project.
pub(super) fn understand(text: &str, catalog: &Catalog) -> Result<(Network, Vec<NetworkIssue>), Error> {
    let bad = |e: &dyn std::fmt::Display| Error::Network(say!("`red.toml` tiene un error: {e}", "`red.toml` has a mistake: {e}"));
    let all: toml::Table = toml::from_str(text).map_err(|e| bad(&e))?;
    match all.get("formato").and_then(Value::as_integer) {
        Some(FORMAT) => {}
        Some(n) if n > FORMAT => {
            return Err(bad(&say!("lo escribió una versión más nueva de AI Orchestra", "a newer version of AI Orchestra wrote it")));
        }
        _ => return Err(bad(&say!("falta `formato = 1` al principio", "`formato = 1` is missing at the beginning"))),
    }
    let mut issues = vec![];
    let lan = lan(all.get("red").cloned(), &mut issues);
    let machines = machines(&list(&all, "equipo"), catalog, &mut issues);
    let mut n = Network { lan, machines, ..Network::default() };
    for (at, change) in list(&all, "cambio").iter().enumerate() {
        if let Err(why) = apply(&mut n, change, catalog) {
            issues.push(unread(say!("No se entiende el cambio {}", "Change {} can't be understood", at + 1), why));
        }
    }
    for u in list(&all, "depende") {
        match u.try_into::<Use2>() {
            Ok(u) => n.uses.push(u),
            Err(e) => issues.push(unread(say!("No se entiende un `[[depende]]`", "A `[[depende]]` can't be understood"), e.message())),
        }
    }
    repeated(&n, &mut issues);
    Ok((n, issues))
}

fn list(all: &toml::Table, key: &str) -> Vec<Value> {
    all.get(key).and_then(Value::as_array).cloned().unwrap_or_default()
}

fn lan(raw: Option<Value>, issues: &mut Vec<NetworkIssue>) -> Lan {
    let Some(raw) = raw else { return Lan::default() };
    let raw: RawLan = match raw.try_into() {
        Ok(r) => r,
        Err(e) => {
            issues.push(unread(say!("No se entienden los datos de la red", "The data of the network can't be understood"), e.message()));
            return Lan::default();
        }
    };
    let mut opens = vec![];
    for o in raw.opens {
        match o.try_into::<Opening>() {
            Ok(o) => opens.push(o),
            Err(e) => {
                issues.push(unread(say!("No se entiende un `[[red.abierto]]`", "A `[[red.abierto]]` can't be understood"), e.message()))
            }
        }
    }
    let range = raw.range.filter(|r| {
        let ok = block(r).is_some();
        if !ok {
            issues
                .push(unread(say!("No se entiende el rango de la red", "The range of the network can't be understood"), format!("`{r}`")));
        }
        ok
    });
    let mut plain = |x: Option<String>| x.filter(|a| is_address(a) || bad_address(a, None, issues));
    let (gateway, dns) = (plain(raw.gateway), plain(raw.dns));
    Lan { range, gateway, dns, lends: raw.lends, domain: raw.domain, internet: raw.internet, vpn: raw.vpn, opens }
}

/// Always false: it is only to say it.
fn bad_address(a: &str, machine: Option<&str>, issues: &mut Vec<NetworkIssue>) -> bool {
    issues.push(issue(
        Severity::Error,
        say!("«{a}» no es una dirección", "`{a}` isn't an address"),
        say!("Una dirección es como 192.168.1.20 o casa.ejemplo.com.", "An address is like 192.168.1.20 or house.example.com."),
        machine,
    ));
    false
}

/// The network address and how many bits it has. Only of version 4.
pub(super) fn block(range: &str) -> Option<(std::net::Ipv4Addr, u8)> {
    let (ip, bits) = range.split_once('/')?;
    let bits: u8 = bits.parse().ok().filter(|b| *b <= 32)?;
    Some((ip.parse().ok()?, bits))
}

/// It goes in an order: nothing that a shell or SSH would take as something else.
pub(super) fn is_address(a: &str) -> bool {
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '_');
    !a.is_empty() && a.len() <= 253 && a.starts_with(|c: char| c.is_ascii_alphanumeric() || c == ':') && a.chars().all(plain)
}

pub(super) fn is_word(w: &str) -> bool {
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '@');
    !w.is_empty() && w.len() <= 64 && !w.starts_with(['-', '.', '@']) && w.chars().all(plain)
}

/// A name for a machine: what a person writes, without what a file or an order would take as something else.
pub fn name_from(written: &str) -> String {
    let mut out = String::new();
    for c in written.trim().to_lowercase().chars() {
        if c.is_alphanumeric() || c == '.' {
            out.push(c);
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches(['-', '.']).to_string()
}

pub(super) fn is_date(d: &str) -> bool {
    let parts: Vec<&str> = d.split('-').collect();
    let full = match parts.as_slice() {
        [y] => format!("{y}-01-01"),
        [y, m] => format!("{y}-{m}-01"),
        _ => d.to_string(),
    };
    full.len() == 10 && full.is_ascii() && chrono::NaiveDate::parse_from_str(&full, "%Y-%m-%d").is_ok()
}

/// TOML has its own dates, without quotes: both ways are fine.
fn date(v: Option<&Value>) -> Result<Option<String>, String> {
    let text = match v {
        None => return Ok(None),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Datetime(d)) => d.date.map(|d| d.to_string()).unwrap_or_default(),
        Some(Value::Integer(y)) => y.to_string(),
        Some(_) => String::new(),
    };
    if is_date(&text) {
        return Ok(Some(text));
    }
    Err(say!("la fecha se escribe como 2026-03-08, 2026-03 o 2026", "a date is written as 2026-03-08, 2026-03 or 2026"))
}

fn machines(raw: &[Value], catalog: &Catalog, issues: &mut Vec<NetworkIssue>) -> Vec<Machine> {
    let mut out: Vec<Machine> = vec![];
    for (at, v) in raw.iter().enumerate() {
        let r: RawMachine = match v.clone().try_into() {
            Ok(r) => r,
            Err(e) => {
                issues.push(unread(say!("No se entiende el equipo {}", "Machine {} can't be understood", at + 1), e.message()));
                continue;
            }
        };
        let id = r.name.trim().to_string();
        let fine = |c: char| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ');
        if id.is_empty() || !id.starts_with(char::is_alphanumeric) || !id.chars().all(fine) {
            issues.push(unread(
                say!("El equipo {} no tiene un nombre que sirva", "Machine {} doesn't have a name that works", at + 1),
                say!("lleva solo letras, números, puntos y guiones", "it only has letters, numbers, dots and hyphens"),
            ));
            continue;
        }
        if out.iter().any(|m| m.id == id) {
            issues.push(unread(
                say!("Hay dos equipos que se llaman «{id}»", "Two machines are called `{id}`"),
                say!("se muestra el primero", "the first one is shown"),
            ));
            continue;
        }
        let kind = catalog.kind(&r.kind).or_else(|| {
            if !r.kind.is_empty() {
                let ids: Vec<&str> = catalog.kinds.iter().map(|k| k.id.as_str()).collect();
                let why = say!("los que hay son {}", "the ones there are: {}", ids.join(", "));
                issues.push(unread(say!("«{}» no es un tipo de equipo, en {id}", "`{}` isn't a kind of machine, in {id}", r.kind), why));
            }
            catalog.kind("otro")
        });
        let Some(kind) = kind else { continue };
        let since = date(r.since.as_ref()).unwrap_or_else(|why| {
            issues.push(unread(say!("No se entiende desde cuándo está {id}", "It can't be understood since when {id} is there"), why));
            None
        });
        let address = r.address.filter(|a| is_address(a) || bad_address(a, Some(&id), issues));
        let mut word = |w: Option<String>, what: String| {
            w.filter(|w| {
                if !is_word(w) {
                    issues.push(unread(say!("No se entiende {what} de {id}", "{what} of {id} can't be understood"), format!("`{w}`")));
                }
                is_word(w)
            })
        };
        let user = word(r.user, say!("el usuario", "The user"));
        let units = r.units.into_iter().filter_map(|(s, u)| Some((s, word(Some(u), say!("una unidad", "A unit"))?))).collect();
        out.push(Machine {
            model: if r.model.is_empty() { kind.name.clone() } else { r.model },
            place: r.place.unwrap_or(kind.place),
            kind: kind.id.clone(),
            address,
            assigned: r.assigned,
            user,
            ssh_port: r.ssh_port,
            wire: r.wire,
            mac: r.mac,
            since,
            units,
            ports: r.ports,
            id,
        });
    }
    out
}

/// One `[[cambio]]`: what a machine stops doing and what it starts with. What was there keeps its dates.
fn apply(n: &mut Network, change: &Value, catalog: &Catalog) -> Result<(), String> {
    let known = date(change.get("fecha"))?;
    let at = match &known {
        Some(d) => Some(d.clone()),
        None => date(change.get("anotado"))?,
    };
    if let (Some(at), Some(why)) = (&at, change.get("por_que").and_then(Value::as_str)) {
        let all = n.why.entry(at.clone()).or_default();
        if !all.is_empty() {
            all.push(' ');
        }
        all.push_str(why);
    }
    let words = |key: &str| -> Result<Vec<String>, String> {
        match change.get(key) {
            None => Ok(vec![]),
            Some(Value::String(s)) => Ok(vec![s.clone()]),
            Some(Value::Array(a)) => {
                a.iter().map(|x| x.as_str().map(Into::into).ok_or_else(|| say!("`{key}` lleva nombres", "`{key}` has names"))).collect()
            }
            Some(_) => Err(say!("`{key}` lleva nombres", "`{key}` has names")),
        }
    };
    let (stops, starts) = (words("deja")?, words("empieza")?);
    if stops.is_empty() && starts.is_empty() {
        return Ok(());
    }
    let id = change.get("equipo").and_then(Value::as_str).ok_or_else(|| say!("falta decir en qué `equipo`", "its `equipo` is missing"))?;
    let there = |id: &str| n.machine(id).map(|_| ()).ok_or_else(|| say!("no hay ningún equipo «{id}»", "there is no machine `{id}`"));
    there(id)?;
    for s in stops.iter().chain(&starts) {
        catalog.service(s).ok_or_else(|| {
            let all: Vec<&str> = catalog.services.iter().map(|s| s.id.as_str()).collect();
            say!(
                "«{s}» no es algo que un equipo haga aquí; hay {}",
                "`{s}` isn't something that a machine does here; there are {}",
                all.join(", ")
            )
        })?;
    }
    let heirs = stops
        .iter()
        .filter_map(|s| Some((s, change.get(format!("{s}_queda_en"))?.as_str()?.to_string())))
        .map(|(s, heir)| there(&heir).map(|()| (s.as_str(), heir)))
        .collect::<Result<Vec<_>, _>>()?;
    let unsure = known.is_none();
    let mut fresh = vec![];
    for s in &stops {
        let old = n.spans.iter_mut().find(|x| x.machine == id && x.service == *s && x.to.is_none());
        let old = old.ok_or_else(|| say!("{id} no hacía «{s}»", "{id} wasn't doing `{s}`"))?;
        old.to = Some(at.clone().unwrap_or_else(today));
        if let Some((_, heir)) = heirs.iter().find(|(x, _)| x == s) {
            fresh.push(Span { machine: heir.clone(), from: at.clone(), to: None, unsure, ..old.clone() });
        }
    }
    for s in &starts {
        let users = words(&format!("usan_{s}"))?;
        let everyone = users.iter().any(|u| u == "casa") && n.machine("casa").is_none();
        let users = if everyone { vec![] } else { users };
        // It was already doing it, maybe because another one left it there: only who uses it may be new.
        if let Some(old) = n.spans.iter_mut().find(|x| x.machine == id && x.service == *s && x.to.is_none()) {
            if everyone || !users.is_empty() {
                (old.users, old.everyone) = (users, everyone);
            }
            continue;
        }
        fresh.push(Span { machine: id.into(), service: s.clone(), from: at.clone(), to: None, users, everyone, unsure });
    }
    n.spans.extend(fresh);
    Ok(())
}

fn repeated(n: &Network, issues: &mut Vec<NetworkIssue>) {
    let mut by: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for m in &n.machines {
        if let Some(a) = &m.address {
            by.entry(a).or_default().push(&m.id);
        }
    }
    for (address, ids) in by.into_iter().filter(|(_, ids)| ids.len() > 1) {
        issues.push(issue(
            Severity::Error,
            say!("{} tienen la misma dirección", "{} have the same address", super::text::list(&ids)),
            say!(
                "Las dos dicen {address}. No se corre nada en ninguno hasta corregirlo.",
                "All of them say {address}. Nothing runs in any of them until it is fixed."
            ),
            Some(ids[0]),
        ));
    }
}

/* Writing */

/// One more machine, as a person or a search gives it.
#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct NewMachine {
    pub name: String,
    pub kind: String,
    pub model: Option<String>,
    pub address: Option<String>,
    pub assigned: Option<String>,
    pub mac: Option<String>,
    /// What it does since today.
    pub service: Option<String>,
}

fn quoted(s: &str) -> String {
    toml_edit::Value::from(s).to_string()
}

/// Checks that it is still understood, and only then writes it.
fn save(root: &Path, text: &str) -> Result<(), Error> {
    let before = text_of(root).ok().and_then(|t| understand(&t, &Catalog::load().ok()?).ok()).map_or(0, |(_, i)| i.len());
    let (_, issues) = understand(text, &Catalog::load()?)?;
    if let Some(new) = issues.get(before..).and_then(|i| i.last()) {
        return Err(Error::Network(format!("{}. {}", new.text, new.why)));
    }
    let path = file(root);
    if !files::stays_inside(root, &path) {
        return Err(Error::Network(say!("`red.toml` lleva fuera del proyecto.", "`red.toml` leads outside the project.")));
    }
    files::replace(&path, text).map_err(|e| Error::Network(say!("No pude guardar `red.toml`: {e}", "Couldn't save `red.toml`: {e}")))
}

/// Adds it at the end. Nothing of what was there is touched.
pub(super) fn append(root: &Path, more: &str) -> Result<(), Error> {
    save(root, &appended(&text_of(root)?, more))
}

pub(super) fn appended(text: &str, more: &str) -> String {
    format!("{}\n\n{}\n", text.trim_end(), more.trim())
}

/// A new network, with this computer and nothing else. It isn't written over anything.
pub fn create(networks: &Path, name: &str, computer: &Here) -> Result<PathBuf, Error> {
    let name = name_from(name);
    if name.is_empty() {
        return Err(Error::Network(say!("Ponle un nombre a la red.", "Give the network a name.")));
    }
    let root = networks.join(&name);
    if root.exists() {
        return Err(Error::Exists(root.display().to_string()));
    }
    let mut text = String::from(
        "# La red, como tú la anotas. Lleva las direcciones de tus equipos: no la subas a un repositorio público.\nformato = 1\n\n[red]\n",
    );
    let mut line = |key: &str, value: &Option<String>| {
        if let Some(v) = value {
            text.push_str(&format!("{key} = {}\n", quoted(v)));
        }
    };
    line("rango", &computer.range);
    line("salida", &computer.gateway);
    line("dns", &computer.dns);
    let me = NewMachine {
        name: computer.name.clone(),
        kind: computer.kind.into(),
        address: computer.address.clone(),
        mac: computer.mac.clone(),
        ..NewMachine::default()
    };
    text = appended(&text, &lines(&me, &today()));
    text = appended(
        &text,
        &format!(
            "[[cambio]]\nfecha = {}\npor_que = {}",
            quoted(&today()),
            quoted(&say!("Es lo primero que anotaste.", "It is the first thing that you wrote down."))
        ),
    );
    let fail = |e: std::io::Error| {
        Error::Network(say!("No pude crear la red en {}: {e}", "Couldn't create the network in {}: {e}", root.display()))
    };
    fs::create_dir_all(root.join(FOLDER)).map_err(fail)?;
    save(&root, &text)?;
    Ok(root)
}

fn lines(m: &NewMachine, since: &str) -> String {
    let mut out = format!("[[equipo]]\nnombre = {}\ntipo = {}\n", quoted(&m.name), quoted(&m.kind));
    let mut line = |key: &str, value: Option<&str>| {
        if let Some(v) = value.map(str::trim).filter(|v| !v.is_empty()) {
            out.push_str(&format!("{key} = {}\n", quoted(v)));
        }
    };
    line("modelo", m.model.as_deref());
    line("direccion", m.address.as_deref());
    line("asignada", m.assigned.as_deref());
    line("mac", m.mac.as_deref());
    line("desde", Some(since));
    out
}

/// Adds them at the end, all or none. A name that is taken gets a number. Returns how they are called.
pub fn add_machines(root: &Path, all: &[NewMachine]) -> Result<Vec<String>, Error> {
    let catalog = Catalog::load()?;
    let mut text = text_of(root)?;
    let (n, _) = understand(&text, &catalog)?;
    let mut taken: Vec<String> = n.machines.iter().map(|m| m.id.clone()).collect();
    let mut names = vec![];
    let today = today();
    for m in all {
        let base = name_from(&m.name);
        if base.is_empty() {
            return Err(Error::Network(say!("Ponle un nombre al equipo.", "Give the machine a name.")));
        }
        let name =
            (1..).map(|k| if k == 1 { base.clone() } else { format!("{base}-{k}") }).find(|x| !taken.contains(x)).unwrap_or_default();
        taken.push(name.clone());
        let m = NewMachine { name: name.clone(), ..m.clone() };
        text = appended(&text, &lines(&m, &today));
        if let Some(s) = m.service.as_deref().and_then(|s| catalog.service(s)) {
            let mut change = format!("[[cambio]]\nfecha = {}\nequipo = {}\nempieza = [{}]", quoted(&today), quoted(&name), quoted(&s.id));
            if s.everyone {
                change.push_str(&format!("\nusan_{} = [\"casa\"]", s.id));
            }
            text = appended(&text, &change);
        }
        names.push(name);
    }
    save(root, &text)?;
    Ok(names)
}

/// Another address for the same machine. Only that line changes.
pub fn readdress(root: &Path, id: &str, address: &str, mac: Option<&str>) -> Result<(), Error> {
    let mut doc: DocumentMut = text_of(root)?.parse().map_err(|e: toml_edit::TomlError| Error::Network(e.message().into()))?;
    let all = doc.get_mut("equipo").and_then(|e| e.as_array_of_tables_mut());
    let one = all.and_then(|all| all.iter_mut().find(|t| t.get("nombre").and_then(|n| n.as_str()).map(str::trim) == Some(id)));
    let one = one.ok_or_else(|| Error::Network(say!("No hay ningún equipo «{id}».", "There is no machine `{id}`.")))?;
    let mut put = |key: &str, value: &str| match one.get_mut(key).and_then(|v| v.as_value_mut()) {
        // What goes after it, like a comment, stays.
        Some(old) => {
            let around = old.decor().clone();
            *old = value.into();
            *old.decor_mut() = around;
        }
        None => one[key] = toml_edit::value(value),
    };
    put("direccion", address);
    if let Some(mac) = mac {
        put("mac", mac);
    }
    save(root, &doc.to_string())
}
