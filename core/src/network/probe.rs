//! What a machine says of itself. `config/leer-equipo.sh` asks for everything at once and changes nothing; here it is only
//! understood. Each part is apart: if one can't be read, only that one isn't known.

use super::{Catalog, Machine, Network, Place};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::net::Ipv4Addr;
use ts_rs::TS;

/// All that is asked. It is shown as it is.
pub const SCRIPT: &str = include_str!("../../../config/leer-equipo.sh");

/// In bytes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkUse")]
pub struct Use {
    pub used: f64,
    pub total: f64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkDisk")]
pub struct Disk {
    pub mount: String,
    pub used: f64,
    pub total: f64,
}

impl Disk {
    pub fn share(&self) -> f64 {
        if self.total > 0.0 { self.used / self.total } else { 0.0 }
    }
}

/// From where a port can be reached, by the address where it listens.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkReach")]
#[serde(rename_all = "snake_case")]
pub enum Reach {
    Vpn,
    Home,
    World,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkPort")]
pub struct Port {
    pub port: u16,
    /// What usually answers there.
    pub name: Option<String>,
    /// What answers, if the machine says it.
    pub process: Option<String>,
    pub reach: Reach,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkCertificate")]
pub struct Certificate {
    pub name: String,
    /// A date, as in the file.
    pub until: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, rename = "NetworkFacts")]
#[serde(default)]
pub struct Facts {
    pub host: Option<String>,
    pub os: Option<String>,
    pub kernel: Option<String>,
    pub arch: Option<String>,
    pub cpu: Option<String>,
    pub cores: Option<u32>,
    /// How busy the processor is, over 100. With more waiting than it can do, it is more.
    pub load: Option<u32>,
    pub memory: Option<Use>,
    pub disks: Vec<Disk>,
    /// Seconds since it was turned on.
    pub up: Option<u32>,
    pub heat: Option<u32>,
    pub updates: Option<u32>,
    pub card: Option<String>,
    /// In Mb/s.
    pub speed: Option<u32>,
    pub radio: Option<String>,
    pub mac: Option<String>,
    pub vpn: Option<String>,
    /// `None` if they couldn't be seen.
    pub ports: Option<Vec<Port>>,
    /// Those that open only for the machine itself aren't here.
    pub key: Option<String>,
    pub certificate: Option<Certificate>,
    /// How long it takes to answer, in milliseconds.
    pub ms: Option<f64>,
}

impl Facts {
    pub fn fullest(&self) -> Option<&Disk> {
        self.disks.iter().max_by(|a, b| a.share().total_cmp(&b.share()))
    }
}

/// Is it one of the addresses that nobody can reach from the internet?
fn is_private(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    ip.is_private() || ip.is_link_local() || ip.is_loopback() || (a == 100 && (64..128).contains(&b))
}

fn within(ip: Ipv4Addr, range: &str) -> bool {
    super::store::block(range).is_some_and(|(net, bits)| {
        let mask = if bits == 0 { 0 } else { u32::MAX << (32 - u32::from(bits)) };
        u32::from(ip) & mask == u32::from(net) & mask
    })
}

pub fn read_facts(said: &str, m: &Machine, n: &Network, catalog: &Catalog) -> Facts {
    let mut parts: HashMap<&str, Vec<&str>> = HashMap::new();
    let mut now = "";
    for l in said.lines() {
        match l.strip_prefix("==") {
            Some(name) => now = name.trim(),
            None if !l.trim().is_empty() => parts.entry(now).or_default().push(l.trim_end()),
            None => {}
        }
    }
    let part = |name: &str| parts.get(name).map(Vec::as_slice).unwrap_or_default();
    let system = part("system");
    let mac = system.first() == Some(&"Darwin");
    let line = |v: &[&str], at: usize| v.get(at).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let mut f = Facts {
        kernel: line(system, 1).map(|k| if mac { format!("Darwin {k}") } else { k.split('-').next().unwrap_or(&k).to_string() }),
        arch: line(system, 2),
        host: line(system, 3).map(|h| h.split('.').next().unwrap_or(&h).to_string()),
        os: version(part("version")),
        ..Facts::default()
    };
    let cpu = part("cpu");
    f.cores = cpu.first().and_then(|c| c.trim().parse().ok());
    f.cpu = line(cpu, 1).map(|c| c.rsplit(':').next().unwrap_or(&c).trim().to_string());
    let load = part("load").first().and_then(|l| l.trim_start_matches(['{', ' ']).split_whitespace().next()?.parse::<f64>().ok());
    f.load = load.zip(f.cores.filter(|c| *c > 0)).map(|(l, c)| (l / f64::from(c) * 100.0).round() as u32);
    f.memory = memory(part("memory"));
    f.disks = disks(part("disks"));
    f.up = up(part("up"));
    let heats = part("heat").iter().filter_map(|h| h.trim().parse::<f64>().ok()).filter(|h| (1000.0..150_000.0).contains(h));
    f.heat = heats.reduce(f64::max).map(|h| (h / 1000.0).round() as u32);
    f.updates = part("updates").first().and_then(|u| u.trim().parse().ok());
    connection(&mut f, &part, m, n);
    f.ports = ports(part("ports"), m, n, catalog, f.vpn.as_deref());
    f
}

fn version(lines: &[&str]) -> Option<String> {
    let value = |key: &str| lines.iter().find_map(|l| l.strip_prefix(key)).map(|v| v.trim_matches(['"', '\'']).to_string());
    if let Some(name) = value("NAME=") {
        let name = name.trim_end_matches(" GNU/Linux").trim_end_matches(" Linux").to_string();
        return Some(match value("VERSION_ID=") {
            Some(v) => format!("{name} {v}"),
            None => name,
        });
    }
    (!lines.is_empty()).then(|| lines.iter().take(2).map(|l| l.trim()).collect::<Vec<_>>().join(" "))
}

fn number(text: &str) -> Option<f64> {
    text.chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect::<String>()
        .trim_end_matches('.')
        .parse()
        .ok()
}

fn memory(lines: &[&str]) -> Option<Use> {
    let of = |key: &str| lines.iter().find_map(|l| l.strip_prefix(key)).and_then(number);
    if let (Some(total), Some(free)) = (of("MemTotal:"), of("MemAvailable:")) {
        return Some(Use { used: (total - free) * 1024.0, total: total * 1024.0 });
    }
    // In a Mac: the total, and then pages of the size that it says.
    let total = lines.first()?.trim().parse::<f64>().ok()?;
    let page = lines.iter().find(|l| l.contains("page size of")).and_then(|l| number(l.split("page size of").nth(1)?))?;
    let free: f64 = ["Pages free:", "Pages inactive:", "Pages speculative:"].iter().filter_map(|k| of(k)).sum();
    Some(Use { used: (total - free * page).max(0.0), total })
}

/// The ones that are of real disks, each one once.
fn disks(lines: &[&str]) -> Vec<Disk> {
    let mut seen: Vec<&str> = vec![];
    let mut out = vec![];
    for l in lines.iter().skip(1) {
        let c: Vec<&str> = l.split_whitespace().collect();
        let (Some(from), Some(total), Some(used)) =
            (c.first(), c.get(1).and_then(|x| x.parse::<f64>().ok()), c.get(2).and_then(|x| x.parse::<f64>().ok()))
        else {
            continue;
        };
        let mount = c.get(5..).unwrap_or_default().join(" ");
        let real = from.starts_with("/dev/") && !from.starts_with("/dev/loop");
        let small = ["/boot", "/System/Volumes/", "/private/", "/snap/"].iter().any(|x| mount.starts_with(x)) && !mount.ends_with("/Data");
        if !real || small || total < 1_000_000.0 || mount.is_empty() || seen.contains(from) {
            continue;
        }
        seen.push(from);
        // In a Mac the system and the data share the disk, and what a person fills is the second one.
        if mount == "/System/Volumes/Data" {
            out.retain(|d: &Disk| d.mount != "/");
        }
        let mount = if mount == "/System/Volumes/Data" { "/".into() } else { mount };
        out.push(Disk { mount, used: used * 1024.0, total: total * 1024.0 });
    }
    out
}

fn up(lines: &[&str]) -> Option<u32> {
    let first = lines.first()?;
    if let Some(boot) = first.split("sec = ").nth(1).and_then(number) {
        let now: f64 = lines.get(1)?.trim().parse().ok()?;
        return Some((now - boot).max(0.0) as u32);
    }
    first.split_whitespace().next()?.parse::<f64>().ok().map(|s| s as u32)
}

/// The card with which it answers, and its address in the VPN.
fn connection<'a>(f: &mut Facts, part: &impl Fn(&str) -> &'a [&'a str], m: &Machine, n: &Network) {
    let mut own: Vec<(String, Ipv4Addr)> = vec![];
    let mut macs: BTreeMap<String, (String, Option<u32>)> = BTreeMap::new();
    let mut card = String::new();
    for l in part("addresses") {
        let c: Vec<&str> = l.split_whitespace().collect();
        if let Some(at) = c.iter().position(|w| *w == "inet") {
            // `ip` says the card in each line; `ifconfig` only at the beginning.
            let of = if l.starts_with(char::is_numeric) { c.get(1).map(|x| x.to_string()) } else { Some(card.clone()) };
            let ip = c.get(at + 1).and_then(|a| a.split('/').next()?.parse().ok());
            own.extend(of.zip(ip));
        } else if !l.starts_with([' ', '\t']) && l.contains(": flags=") {
            card = l.split(':').next().unwrap_or_default().into();
        } else if c.first() == Some(&"ether") {
            macs.insert(card.clone(), (c.get(1).unwrap_or(&"").to_string(), None));
        }
    }
    for l in part("links") {
        let mut c = l.split_whitespace();
        if let (Some(name), Some(mac)) = (c.next(), c.next()) {
            let speed = c.next().and_then(|s| s.parse::<i64>().ok()).filter(|s| *s > 0 && *s < 1_000_000).map(|s| s as u32);
            macs.insert(name.into(), (mac.into(), speed));
        }
    }
    let address = m.address.as_deref().and_then(|a| a.parse::<Ipv4Addr>().ok());
    let route = part("route");
    let default = route.first().and_then(|l| l.split(" dev ").nth(1)?.split_whitespace().next().map(Into::into));
    let default = default.or_else(|| route.iter().find_map(|l| l.trim().strip_prefix("interface:")).map(|i| i.trim().to_string()));
    f.card = own.iter().find(|(_, ip)| Some(*ip) == address).map(|(c, _)| c.clone()).or(default);
    if let Some((mac, speed)) = f.card.as_ref().and_then(|c| macs.get(c)) {
        f.mac = (mac.len() == 17 && mac != "00:00:00:00:00:00").then(|| mac.to_ascii_lowercase());
        f.speed = *speed;
    }
    let range = n.lan.vpn.as_ref().and_then(|v| v.range.as_deref());
    let vpn = |(card, ip): &&(String, Ipv4Addr)| match range {
        Some(r) => within(*ip, r),
        None => ["tailscale", "wg"].iter().any(|v| card.starts_with(v)),
    };
    f.vpn = own.iter().find(vpn).map(|(_, ip)| ip.to_string());
    let radio = part("radio");
    let of = |key: &str| radio.iter().find_map(|l| l.trim().strip_prefix(key)).map(str::trim);
    let band = of("freq:").and_then(number).map(|f| {
        if f < 3000.0 {
            "2.4 GHz"
        } else if f < 5925.0 {
            "5 GHz"
        } else {
            "6 GHz"
        }
    });
    f.radio = band.map(|b| match of("signal:") {
        Some(s) => format!("{b}, {}", s.replace('-', "−")),
        None => b.into(),
    });
    if f.speed.is_none() {
        f.speed = of("tx bitrate:").and_then(number).map(|s| s.round() as u32);
    }
}

fn ports(lines: &[&str], m: &Machine, n: &Network, catalog: &Catalog, vpn: Option<&str>) -> Option<Vec<Port>> {
    if lines.is_empty() {
        return None;
    }
    let mut out: BTreeMap<u16, Port> = BTreeMap::new();
    for l in lines {
        let c: Vec<&str> = l.split_whitespace().collect();
        // `ss` says the address in the fourth place, and so does `netstat`.
        let Some((at, port)) = c.get(3).and_then(|a| a.rsplit_once(if a.contains(':') { ':' } else { '.' })) else { continue };
        let Ok(port) = port.parse::<u16>() else { continue };
        let at = at.trim_matches(['[', ']']).split('%').next().unwrap_or_default();
        let ip = at.strip_prefix("::ffff:").unwrap_or(at).parse::<Ipv4Addr>().ok();
        let all = matches!(at, "0.0.0.0" | "*" | "::" | "");
        if ip.is_some_and(|i| i.is_loopback()) || at == "::1" || at.starts_with("fe80") {
            continue;
        }
        let only_vpn = !all && (vpn == Some(at) || (vpn.is_some() && at.starts_with("fd7a:115c:a1e0")));
        let reach = if only_vpn { Reach::Vpn } else { Reach::Home };
        let process = l.split("((\"").nth(1).and_then(|p| p.split('"').next()).map(Into::into);
        let one = out.entry(port).or_insert_with(|| Port { port, name: catalog.port_name(port).map(Into::into), process: None, reach });
        one.reach = one.reach.max(reach);
        one.process = one.process.take().or(process);
    }
    let mut out: Vec<Port> = out.into_values().collect();
    opened(&mut out, m, n);
    Some(out)
}

/// The ones that the router lets in from the internet, as it was written down.
fn opened(all: &mut [Port], m: &Machine, n: &Network) {
    for p in all {
        if n.lan.opens.iter().any(|o| o.machine == m.id && o.port == p.port) {
            p.reach = Reach::World;
        }
    }
}

/// What answered when it was only knocked at its doors. In a machine outside, whoever knocked did it through the internet.
pub fn knocked(open: &[u16], m: &Machine, n: &Network, catalog: &Catalog) -> Vec<Port> {
    let public = is_public(m);
    let one = |p: &u16| Port {
        port: *p,
        name: catalog.port_name(*p).map(Into::into),
        process: None,
        reach: if public { Reach::World } else { Reach::Home },
    };
    let mut all: Vec<Port> = open.iter().map(one).collect();
    opened(&mut all, m, n);
    all
}

pub(super) fn is_public(m: &Machine) -> bool {
    m.place == Place::Out && !m.address.as_deref().and_then(|a| a.parse().ok()).is_some_and(is_private)
}
