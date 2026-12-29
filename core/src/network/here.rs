//! This computer, as its own system says it. Nothing runs and nothing is sent to know it.

use super::{Known, Network, same_mac};
use std::fs;
use std::net::{IpAddr, Ipv4Addr, UdpSocket};

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Here {
    pub name: String,
    pub kind: &'static str,
    /// The one with which it goes out.
    pub address: Option<String>,
    pub mac: Option<String>,
    pub range: Option<String>,
    pub gateway: Option<String>,
    pub dns: Option<String>,
}

pub fn here() -> Here {
    let read = |f: &str| fs::read_to_string(f).ok().map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
    let name = read("/proc/sys/kernel/hostname").or_else(|| std::env::var("HOSTNAME").ok()).unwrap_or_else(|| "esta-computadora".into());
    let name = own_name(&name);
    // Choosing where it would leave from sends nothing: the address is one that nobody has, reserved for examples.
    let address = UdpSocket::bind("0.0.0.0:0").and_then(|s| s.connect("192.0.2.1:9").and_then(|()| s.local_addr())).ok();
    let address = address.and_then(|a| match a.ip() {
        IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_unspecified() => Some(ip),
        _ => None,
    });
    let routes = read("/proc/net/route").unwrap_or_default();
    let (gateway, range, card) = routes_of(&routes, address);
    let laptop =
        fs::read_dir("/sys/class/power_supply").is_ok_and(|all| all.flatten().any(|e| e.file_name().to_string_lossy().starts_with("BAT")));
    Here {
        name,
        kind: if cfg!(target_os = "macos") {
            "mac"
        } else if laptop {
            "laptop"
        } else {
            "pc"
        },
        address: address.map(|a| a.to_string()),
        mac: card.and_then(|c| read(&format!("/sys/class/net/{c}/address"))).filter(|m| m.len() == 17),
        dns: gateway.as_ref().and_then(|_| dns(&read("/run/systemd/resolve/resolv.conf").or_else(|| read("/etc/resolv.conf"))?)),
        range,
        gateway,
    }
}

fn dns(text: &str) -> Option<String> {
    let server = |l: &str| l.trim().strip_prefix("nameserver").map(|r| r.trim().to_string());
    text.lines().filter_map(server).find(|d| d.parse::<Ipv4Addr>().is_ok_and(|ip| !ip.is_loopback()))
}

/// The way out, its range and its card, from the table of routes of Linux: each number is written backwards.
fn routes_of(table: &str, address: Option<Ipv4Addr>) -> (Option<String>, Option<String>, Option<String>) {
    let number = |x: &str| u32::from_str_radix(x, 16).ok().map(|n| Ipv4Addr::from(n.swap_bytes()));
    let rows: Vec<Vec<&str>> = table.lines().skip(1).map(|l| l.split_whitespace().collect()).filter(|r: &Vec<&str>| r.len() > 7).collect();
    let Some(address) = address else { return (None, None, None) };
    let within = |r: &&Vec<&str>| {
        let (Some(to), Some(mask)) = (number(r[1]), number(r[7])) else { return false };
        mask != Ipv4Addr::UNSPECIFIED && u32::from(address) & u32::from(mask) == u32::from(to)
    };
    let Some(own) = rows.iter().find(within) else { return (None, None, None) };
    let bits = number(own[7]).map_or(0, |m| u32::from(m).count_ones());
    let range = number(own[1]).map(|to| format!("{to}/{bits}"));
    let gateway = rows.iter().find(|r| r[0] == own[0] && r[1] == "00000000").and_then(|r| number(r[2])).map(|g| g.to_string());
    (gateway, range, Some(own[0].into()))
}

/// Some routers call a computer by its address, and that isn't how anybody calls it.
fn own_name(host: &str) -> String {
    let name = super::name_from(host.split('.').next().unwrap_or_default());
    let parts: Vec<&str> = name.split('-').collect();
    let address = parts.len() >= 4 && parts.iter().all(|p| p.len() <= 4 && p.chars().all(|c| c.is_ascii_hexdigit()));
    if name.is_empty() || name == "localhost" || address { "esta-computadora".into() } else { name }
}

/// Which of the machines is this one. The file travels, so it can't say it: it is known by its MAC or by its name.
pub(super) fn which(n: &Network, computer: &Here, known: &Known) -> Option<String> {
    let by_mac = |m: &&super::Machine| m.mac.as_deref().zip(computer.mac.as_deref()).is_some_and(|(a, b)| same_mac(a, b));
    let by_name = |m: &&super::Machine| super::name_from(&m.id) == computer.name;
    let chosen = |m: &&super::Machine| known.here.as_deref() == Some(&m.id);
    let all = &n.machines;
    all.iter().find(chosen).or_else(|| all.iter().find(by_mac)).or_else(|| all.iter().find(by_name)).map(|m| m.id.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_way_out_is_read_from_the_table_of_routes() {
        let table = "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n\
            wlp2s0\t00000000\t0128A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0\n\
            docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0\n\
            wlp2s0\t0028A8C0\t00000000\t0001\t0\t0\t600\t00FFFFFF\t0\t0\t0\n";
        let (gateway, range, card) = routes_of(table, Some(Ipv4Addr::new(192, 168, 40, 21)));
        assert_eq!(
            (gateway.as_deref(), range.as_deref(), card.as_deref()),
            (Some("192.168.40.1"), Some("192.168.40.0/24"), Some("wlp2s0"))
        );
        assert_eq!(routes_of(table, None), (None, None, None));
        assert_eq!(dns("# x\nnameserver 127.0.0.53\nnameserver 192.168.40.1\n").as_deref(), Some("192.168.40.1"));
    }

    #[test]
    fn an_address_is_not_the_name_of_a_computer() {
        for (host, name) in [
            ("colibri.casa.lan", "colibri"),
            ("2001-0db8-c80b-700a-dc4a-6136-9694-7af1", "esta-computadora"),
            ("192-168-40-21.casa.lan", "esta-computadora"),
            ("localhost", "esta-computadora"),
            ("la-pc-de-ana", "la-pc-de-ana"),
        ] {
            assert_eq!(super::own_name(host), name);
        }
    }
}
