//! Reaching the machines of a network: asking one of them something through the SSH of this computer, knocking at its doors and
//! seeing who answers nearby. Nothing here decides whether it may: whoever calls already knows that the person allowed it.

use nix::sys::signal::{Signal, killpg};
use nix::unistd::Pid;
use std::collections::{BTreeMap, HashMap};
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

/// More than what any of the questions answers.
const LONGEST: u64 = 512 * 1024;
/// How many are asked at once.
const TOGETHER: usize = 32;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Answer {
    /// `None` if something ended it, or it took too long.
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
    pub late: bool,
}

/// Runs it without anybody in front, and waits for what it says. There is no terminal: it can't ask for anything.
pub fn ask(words: &[String], input: &str, limit: Duration) -> Answer {
    let failed = |e: String| Answer { err: e, ..Answer::default() };
    let Some((program, rest)) = words.split_first() else { return Answer::default() };
    let mut c = Command::new(program);
    // On its own: what it opens ends with it.
    c.args(rest).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).process_group(0);
    let mut child = match c.spawn() {
        Ok(child) => child,
        Err(e) if e.kind() == ErrorKind::NotFound => return failed(format!("{program}: not found")),
        Err(e) => return failed(e.to_string()),
    };
    let (stdin, out, err) = (child.stdin.take(), child.stdout.take(), child.stderr.take());
    let input = input.to_string();
    thread::spawn(move || stdin.map(|mut s| s.write_all(input.as_bytes())));
    fn all(from: Option<impl Read + Send + 'static>) -> thread::JoinHandle<String> {
        thread::spawn(move || {
            let mut bytes = vec![];
            if let Some(mut from) = from {
                let _ = from.by_ref().take(LONGEST).read_to_end(&mut bytes);
                // The rest is read too: otherwise it would wait forever.
                let _ = std::io::copy(&mut from, &mut std::io::sink());
            }
            String::from_utf8_lossy(&bytes).into_owned()
        })
    }
    let (out, err) = (all(out), all(err));
    let (group, end) = (Pid::from_raw(child.id() as i32), Instant::now() + limit);
    let mut late = false;
    let code = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.code(),
            Ok(None) if Instant::now() < end => thread::sleep(Duration::from_millis(15)),
            _ => {
                late = true;
                let _ = killpg(group, Signal::SIGKILL);
                let _ = child.wait();
                break None;
            }
        }
    };
    // Something it left behind may keep the other side open.
    let _ = killpg(group, Signal::SIGKILL);
    Answer { code, out: out.join().unwrap_or_default(), err: err.join().unwrap_or_default(), late }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Knock {
    /// Somebody answers there, and how long it took.
    Open(Duration),
    /// There is a machine, but nobody at that door.
    Closed(Duration),
    Silent,
}

pub fn knock(address: &str, port: u16, limit: Duration) -> Knock {
    let Some(at) = (address, port).to_socket_addrs().ok().and_then(|mut a| a.next()) else { return Knock::Silent };
    let start = Instant::now();
    match TcpStream::connect_timeout(&at, limit) {
        Ok(_) => Knock::Open(start.elapsed()),
        Err(e) if e.kind() == ErrorKind::ConnectionRefused => Knock::Closed(start.elapsed()),
        Err(_) => Knock::Silent,
    }
}

/// At all of them at once.
pub fn knock_all(address: &str, ports: &[u16], limit: Duration) -> Vec<(u16, Knock)> {
    let all: Vec<_> =
        ports.iter().map(|p| (*p, address.to_string())).map(|(p, a)| thread::spawn(move || (p, knock(&a, p, limit)))).collect();
    all.into_iter().filter_map(|t| t.join().ok()).collect()
}

/// Whether it answers there before that time is over.
pub fn comes_back(address: &str, port: u16, limit: Duration) -> bool {
    let end = Instant::now() + limit;
    while Instant::now() < end {
        if matches!(knock(address, port, Duration::from_secs(2)), Knock::Open(_)) {
            return true;
        }
        thread::sleep(Duration::from_millis(500));
    }
    false
}

/// What this computer already knows of who is nearby: the address and its MAC. `sure` if they answered just now.
fn nearby() -> BTreeMap<Ipv4Addr, (String, bool)> {
    let said = ask(&["ip".into(), "-4".into(), "neigh".into(), "show".into()], "", Duration::from_secs(3));
    if said.code == Some(0) {
        return neighbors(&said.out);
    }
    if let Ok(text) = std::fs::read_to_string("/proc/net/arp") {
        return table(&text);
    }
    arp(&ask(&["arp".into(), "-an".into()], "", Duration::from_secs(5)).out)
}

fn neighbors(text: &str) -> BTreeMap<Ipv4Addr, (String, bool)> {
    let one = |l: &str| {
        let words: Vec<&str> = l.split_whitespace().collect();
        let mac = words.iter().position(|w| *w == "lladdr").and_then(|at| words.get(at + 1))?;
        let state = *words.last()?;
        (!matches!(state, "FAILED" | "INCOMPLETE")).then_some(())?;
        Some((words[0].parse().ok()?, (mac.to_string(), matches!(state, "REACHABLE" | "PERMANENT"))))
    };
    text.lines().filter_map(one).collect()
}

fn table(text: &str) -> BTreeMap<Ipv4Addr, (String, bool)> {
    let one = |l: &str| {
        let words: Vec<&str> = l.split_whitespace().collect();
        let there = words.get(2).is_some_and(|f| *f != "0x0") && words.get(3).is_some_and(|m| *m != "00:00:00:00:00:00");
        there.then(|| Some((words[0].parse().ok()?, (words[3].to_string(), true)))).flatten()
    };
    text.lines().skip(1).filter_map(one).collect()
}

fn arp(text: &str) -> BTreeMap<Ipv4Addr, (String, bool)> {
    let one = |l: &str| {
        let ip = l.split('(').nth(1)?.split(')').next()?.parse().ok()?;
        let mac = l.split(" at ").nth(1)?.split_whitespace().next()?;
        // A Mac writes `0:1a:…` without the first zero.
        let mac: Vec<String> = mac.split(':').map(|p| format!("{p:0>2}")).collect();
        (mac.len() == 6).then(|| (ip, (mac.join(":"), true)))
    };
    text.lines().filter_map(one).collect()
}

#[derive(Debug, Clone, PartialEq)]
pub struct Neighbor {
    pub ip: String,
    pub mac: String,
    pub host: Option<String>,
    pub maker: Option<String>,
}

/// All the addresses where there may be somebody. `None` if it is a range that isn't searched: too big, or of another kind.
pub fn addresses(range: &str) -> Option<Vec<Ipv4Addr>> {
    let (ip, bits) = range.split_once('/')?;
    let (ip, bits): (Ipv4Addr, u32) = (ip.parse().ok()?, bits.parse().ok()?);
    if !(22..=30).contains(&bits) || !(ip.is_private() || ip.is_link_local()) {
        return None;
    }
    let size = 1u32 << (32 - bits);
    let first = u32::from(ip) & !(size - 1);
    Some((1..size - 1).map(|n| Ipv4Addr::from(first + n)).collect())
}

/// Whether this computer is in that range: from outside, nobody would answer.
pub fn is_inside(all: &[Ipv4Addr]) -> bool {
    let Some(first) = all.first() else { return false };
    let own = UdpSocket::bind("0.0.0.0:0").and_then(|s| s.connect((*first, 9)).and_then(|()| s.local_addr()));
    own.is_ok_and(|a| matches!(a.ip(), IpAddr::V4(ip) if all.contains(&ip)))
}

/// Asks each address whether there is somebody: one empty packet to each one makes this computer look for its owner. It doesn't get
/// in anywhere.
pub fn search(all: &[Ipv4Addr]) -> Vec<Neighbor> {
    let Ok(socket) = UdpSocket::bind("0.0.0.0:0") else { return vec![] };
    for _ in 0..2 {
        for ip in all {
            let _ = socket.send_to(&[], SocketAddr::from((*ip, 9)));
            thread::sleep(Duration::from_millis(2));
        }
        thread::sleep(Duration::from_millis(700));
    }
    // The system remembers for a while who was there. Until it asks them again, it isn't known whether they still are.
    let end = Instant::now() + Duration::from_secs(10);
    let found = loop {
        let found: BTreeMap<_, _> = nearby().into_iter().filter(|(ip, _)| all.contains(ip)).collect();
        if Instant::now() > end || found.values().all(|(_, sure)| *sure) {
            break found;
        }
        thread::sleep(Duration::from_millis(500));
    };
    let found: Vec<(Ipv4Addr, String)> = found.into_iter().filter(|(_, (_, sure))| *sure).map(|(ip, (mac, _))| (ip, mac)).collect();
    let makers = makers(found.iter().map(|(_, m)| m.as_str()));
    let mut out = vec![];
    for some in found.chunks(TOGETHER) {
        let names: Vec<_> = some.iter().map(|(ip, _)| *ip).map(|ip| thread::spawn(move || name_of(ip))).collect();
        for ((ip, mac), name) in some.iter().zip(names) {
            let maker = makers.get(&prefix(mac)).cloned();
            out.push(Neighbor { ip: ip.to_string(), mac: mac.to_lowercase(), host: name.join().ok().flatten(), maker });
        }
    }
    out
}

/// The MAC of one that was just reached, if it is nearby.
pub fn mac_of(address: &str) -> Option<String> {
    let ip: Ipv4Addr = address.parse().ok()?;
    nearby().remove(&ip).map(|(mac, _)| mac.to_lowercase())
}

/// What the network says that it is called.
fn name_of(ip: Ipv4Addr) -> Option<String> {
    let said = ask(&["getent".into(), "hosts".into(), ip.to_string()], "", Duration::from_secs(3));
    let name = said.out.split_whitespace().nth(1)?.split('.').next()?.to_string();
    (name != "_gateway" && !name.is_empty()).then_some(name)
}

fn prefix(mac: &str) -> String {
    mac.chars().filter(char::is_ascii_hexdigit).take(6).collect::<String>().to_uppercase()
}

/// Who made each one, by the first half of its MAC, if this computer has the list.
fn makers<'a>(macs: impl Iterator<Item = &'a str>) -> HashMap<String, String> {
    const LISTS: [&str; 4] =
        ["/usr/share/hwdata/oui.txt", "/usr/share/ieee-data/oui.txt", "/var/lib/ieee-data/oui.txt", "/usr/share/nmap/nmap-mac-prefixes"];
    let wanted: Vec<String> = macs.map(prefix).collect();
    let text = LISTS.iter().find_map(|f| std::fs::read(f).ok()).unwrap_or_default();
    makers_in(&String::from_utf8_lossy(&text), &wanted)
}

fn makers_in(text: &str, wanted: &[String]) -> HashMap<String, String> {
    let one = |l: &str| {
        let (key, rest) = l.split_once(char::is_whitespace)?;
        let key = prefix(key);
        (key.len() == 6 && wanted.contains(&key)).then_some(())?;
        Some((key, rest.trim().trim_start_matches("(hex)").trim().to_string()))
    };
    text.lines().filter(|l| !l.contains("(base 16)")).filter_map(one).collect()
}

/// The fingerprint that this computer keeps of a machine, from when the person accepted it.
pub fn known_key(address: &str, port: u16) -> Option<String> {
    let name = if port == 22 { address.to_string() } else { format!("[{address}]:{port}") };
    let said = ask(&["ssh-keygen".into(), "-l".into(), "-F".into(), name], "", Duration::from_secs(5));
    let keys: Vec<&str> = said.out.lines().filter(|l| l.contains("SHA256:")).collect();
    let best = keys.iter().find(|l| l.contains("ED25519")).or(keys.first())?;
    best.split_whitespace().find(|w| w.starts_with("SHA256:")).map(Into::into)
}

/// The certificate that a website gives, as `openssl` tells it: its name and until when it is good.
pub fn certificate(address: &str) -> Option<(String, String)> {
    let connect = ["openssl", "s_client", "-connect"].map(String::from).into_iter().chain([format!("{address}:443")]).collect::<Vec<_>>();
    let given = ask(&connect, "", Duration::from_secs(6));
    let from = given.out.find("-----BEGIN CERTIFICATE-----")?;
    let read = ["openssl", "x509", "-noout", "-enddate", "-dateopt", "iso_8601", "-ext", "subjectAltName"].map(String::from);
    let said = ask(&read, &given.out[from..], Duration::from_secs(5)).out;
    let until = said.lines().find_map(|l| l.strip_prefix("notAfter="))?.get(..10)?.to_string();
    let name = said.split("DNS:").nth(1)?.split([',', '\n']).next()?.trim().to_string();
    Some((name, until))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    fn words(all: &[&str]) -> Vec<String> {
        all.iter().map(|w| w.to_string()).collect()
    }

    #[test]
    fn it_gets_what_it_says_and_never_waits_forever() {
        let said = ask(&words(&["sh", "-s"]), "echo hi; echo no >&2; exit 3", Duration::from_secs(5));
        assert_eq!((said.code, said.out.as_str(), said.err.as_str(), said.late), (Some(3), "hi\n", "no\n", false));
        let start = Instant::now();
        // What it leaves behind keeps the other side open.
        let said = ask(&words(&["sh", "-c", "sleep 60 & sleep 61"]), "", Duration::from_millis(300));
        assert!(said.late && said.code.is_none() && start.elapsed() < Duration::from_secs(5));
        assert!(ask(&words(&["there-is-no-such-program"]), "", Duration::from_secs(1)).err.contains("not found"));
        let said = ask(&words(&["sh", "-c", "yes | head -c 3000000"]), "", Duration::from_secs(20));
        assert_eq!((said.code, said.out.len() as u64), (Some(0), LONGEST));
    }

    #[test]
    fn a_closed_door_also_says_that_there_is_somebody() {
        let open = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = open.local_addr().unwrap().port();
        assert!(matches!(knock("127.0.0.1", port, Duration::from_secs(1)), Knock::Open(_)));
        drop(open);
        // Another test may be starting a program, which has it open for an instant.
        let closed = || matches!(knock("127.0.0.1", port, Duration::from_secs(1)), Knock::Closed(_));
        assert!((0..20).any(|_| closed() || {
            thread::sleep(Duration::from_millis(50));
            false
        }));
        assert!(!comes_back("127.0.0.1", port, Duration::from_millis(100)));
    }

    #[test]
    fn only_a_private_range_of_a_house_is_searched() {
        assert_eq!(addresses("192.168.40.0/24").unwrap().len(), 254);
        assert_eq!(addresses("192.168.40.9/30").unwrap(), [Ipv4Addr::new(192, 168, 40, 9), Ipv4Addr::new(192, 168, 40, 10)]);
        for no in ["10.0.0.0/8", "203.0.113.0/24", "192.168.40.0", "192.168.40.0/33", "x/24"] {
            assert_eq!(addresses(no), None, "{no}");
        }
        assert!(!is_inside(&[]));
    }

    #[test]
    fn it_reads_who_is_nearby_in_each_system() {
        let ip = |n| Ipv4Addr::new(192, 168, 40, n);
        let linux = "192.168.40.1 dev wlan0 lladdr e0:19:54:c2:aa:01 router REACHABLE\n192.168.40.9 dev wlan0 FAILED\n\
            192.168.40.23 dev wlan0 lladdr 70:85:c2:5e:0d:23 STALE\n";
        let all = neighbors(linux);
        assert_eq!(all.keys().copied().collect::<Vec<_>>(), [ip(1), ip(23)]);
        assert!(all[&ip(1)].1 && !all[&ip(23)].1);
        let table = table(
            "IP address HW type Flags HW address Mask Device\n192.168.40.1 0x1 0x2 e0:19:54:c2:aa:01 * wlan0\n192.168.40.9 0x1 0x0 00:00:00:00:00:00 * wlan0\n",
        );
        assert_eq!(table.len(), 1);
        let mac = arp("? (192.168.40.10) at dc:a6:32:f:41:1 on en1 ifscope [ethernet]\n? (192.168.40.11) at (incomplete) on en1\n");
        assert_eq!(mac.values().next().unwrap().0, "dc:a6:32:0f:41:01");
        assert_eq!(mac.len(), 1);
    }

    #[test]
    fn who_made_it_comes_from_the_list_of_this_computer() {
        let list = "24-6F-28   (hex)\t\tEspressif Inc.\n246F28     (base 16)\t\tEspressif Inc.\n\nE01954   (hex)\t\tOther\n";
        let found = makers_in(list, &[prefix("24:6f:28:d1:07:5a")]);
        assert_eq!(found, HashMap::from([("246F28".to_string(), "Espressif Inc.".to_string())]));
        assert_eq!(makers_in("246F28 Espressif\n", &["246F28".into()])["246F28"], "Espressif");
    }
}
