mod common;

use app_core::Project;
use app_core::network::{
    self, Catalog, ChangeStart, ChangeStop, DoneEnd, Found, Here, NetworkChange, NetworkView, NewMachine, Reach, Reading, RemoteScript,
    Wanted,
};
use common::temp_project;
use std::path::Path;

const HOME: &str = r#"# Mi casa
formato = 1

[red]
rango = "192.168.40.0/24"
salida = "192.168.40.1"
dns = "192.168.40.1"
presta = [100, 199]

[red.vpn]
nombre = "Tailscale"
rango = "100.64.0.0/10"

[[red.abierto]]
desde = "2222/tcp"
equipo = "frambuesa"
puerto = 22

[[equipo]]
nombre = "colibri"
tipo = "laptop"
direccion = "192.168.40.21"
mac = "3c:a9:f4:1b:72:21"

[[equipo]]
nombre = "frambuesa"
tipo = "raspberry"
modelo = "Raspberry Pi 4"
direccion = "192.168.40.10" # la del cajón
asignada = "fija"
usuario = "casa"
conexion = "cable"
desde = "2023-06"

[[equipo]]
nombre = "router"
tipo = "router"
direccion = "192.168.40.1"

[[equipo]]
nombre = "vercel"
tipo = "servicio"

[[cambio]]
fecha = 2025-03-08
equipo = "frambuesa"
empieza = ["dns"]
usan_dns = "casa"
por_que = "tecolote tenía espacio."
"#;

struct Place {
    project: tempfile::TempDir,
    personal: tempfile::TempDir,
}

impl Place {
    fn new(net: &str) -> Self {
        let script = "#!/usr/bin/env bash\n# Dice cómo está.\nuptime\n";
        let files = [(".ai-orchestra/red.toml", net), ("scripts/estado.sh", script), ("Makefile", "todo:\n\techo hola\n")];
        Self { project: temp_project(&files), personal: tempfile::tempdir().unwrap() }
    }
    fn root(&self) -> &Path {
        self.project.path()
    }
    fn open(&self) -> Project {
        Project::open(self.root()).unwrap()
    }
    fn view(&self) -> NetworkView {
        network::view(&self.open(), self.personal.path(), &[]).unwrap()
    }
    fn text(&self) -> String {
        std::fs::read_to_string(network::file(self.root())).unwrap()
    }
    fn allow(&self, id: &str, level: u8, what: &[&str]) {
        let p = self.open();
        let what: Vec<String> = what.iter().map(|w| w.to_string()).collect();
        network::permit(p.root(), self.personal.path(), &self.view().network, id, level, &what).unwrap();
    }
}

fn to_git() -> NetworkChange {
    NetworkChange {
        machine: "frambuesa".into(),
        stops: vec![ChangeStop { service: "dns".into(), heir: "router".into() }],
        starts: vec![ChangeStart { service: "git".into(), users: vec!["colibri".into()] }],
        date: Some("2026-11-14".into()),
        why: "Estaban solo en colibri.".into(),
    }
}

#[test]
fn it_reads_what_was_written_and_does_not_invent_the_rest() {
    let v = Place::new(HOME).view();
    assert_eq!(v.issues, []);
    let ids: Vec<&str> = v.network.machines.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, ["colibri", "frambuesa", "router", "vercel"]);
    let router = v.network.machine("router").unwrap();
    assert_eq!((router.assigned, router.wire, &router.since), (None, None, &None));
    assert_eq!(v.network.machine("vercel").unwrap().address, None);
    let dns = v.network.doing("frambuesa").next().unwrap();
    assert_eq!((dns.service.as_str(), dns.from.as_deref(), dns.everyone), ("dns", Some("2025-03-08"), true));
    assert_eq!(v.network.why["2025-03-08"], "tecolote tenía espacio.");
}

#[test]
fn a_mistake_is_said_and_the_rest_is_still_shown() {
    let bad = format!(
        "{HOME}\n[[equipo]]\ntipo = \"pc\"\n\n[[equipo]]\nnombre = \"torre\"\ntipo = \"pc\"\ndireccion = \"-oProxyCommand=x\"\n\n\
         [[equipo]]\nnombre = \"otra\"\ntipo = \"pc\"\ndireccion = \"192.168.40.10\"\n\n[[cambio]]\nfecha = \"ayer\"\nequipo = \"torre\"\nempieza = [\"git\"]\n\n\
         [[cambio]]\nequipo = \"nadie\"\nempieza = [\"git\"]\n"
    );
    let place = Place::new(&bad);
    let v = place.view();
    assert_eq!(v.network.machine("torre").unwrap().address, None, "it would go in an order");
    let said: Vec<&str> = v.issues.iter().map(|i| i.text.as_str()).collect();
    assert_eq!(said.len(), 5, "{said:?}");
    assert!(said.iter().any(|t| t.contains("frambuesa y otra tienen la misma dirección")), "{said:?}");
    assert_eq!(
        place.open().issues.iter().filter(|i| i.path.ends_with("red.toml")).count(),
        5,
        "they are also among the ones of the project"
    );
    let p = place.open();
    for broken in ["", "formato = 1\n[red", "formato = 9"] {
        std::fs::write(network::file(p.root()), broken).unwrap();
        assert!(network::view(&p, place.personal.path(), &[]).is_err(), "{broken}");
        assert_eq!(network::written_issues(p.root()).len(), 1);
    }
}

#[test]
fn a_change_is_added_at_the_end_and_what_was_there_keeps_its_dates() {
    let place = Place::new(HOME);
    let tried = network::try_change(place.root(), &to_git()).unwrap();
    assert_eq!(tried.problem, "");
    assert_eq!(place.text(), HOME, "trying it writes nothing");
    network::note(place.root(), &to_git()).unwrap();
    assert!(place.text().starts_with(HOME.trim_end()) && place.text().trim_end().ends_with(&tried.lines), "{}", place.text());
    let n = place.view().network;
    assert_eq!(n, tried.network, "what was seen is what was written");
    let dns = n.spans.iter().find(|s| s.machine == "frambuesa" && s.service == "dns").unwrap();
    assert_eq!((dns.from.as_deref(), dns.to.as_deref()), (Some("2025-03-08"), Some("2026-11-14")));
    let heir = n.doing("router").next().unwrap();
    assert_eq!((heir.service.as_str(), heir.everyone), ("dns", true));
    assert_eq!(n.doing("frambuesa").next().unwrap().users, ["colibri"]);
}

#[test]
fn a_change_says_what_is_missing_and_not_knowing_is_fine() {
    let place = Place::new(HOME);
    let problem = |c: &NetworkChange| network::try_change(place.root(), c).unwrap().problem;
    assert!(problem(&NetworkChange { machine: "frambuesa".into(), ..Default::default() }).contains("Falta decir qué cambió"));
    let mut open = to_git();
    open.stops[0].heir = String::new();
    assert!(problem(&open).contains("quién queda con DNS"));
    assert!(network::note(place.root(), &open).is_err());
    assert!(problem(&NetworkChange { date: Some("2999-01-01".into()), ..to_git() }).contains("ya haya pasado"));
    assert!(problem(&NetworkChange { date: Some("2024-01-01".into()), ..to_git() }).contains("fecha posterior"));
    assert_eq!(place.text(), HOME);

    let mut unknown = NetworkChange { date: None, ..to_git() };
    unknown.stops[0].heir = "unknown".into();
    unknown.starts[0].users.clear();
    network::note(place.root(), &unknown).unwrap();
    let n = place.view().network;
    let git = n.doing("frambuesa").next().unwrap();
    assert!(git.unsure && git.users.is_empty() && !git.everyone);
    assert!(n.doing("router").next().is_none(), "it isn't given to anybody");
}

#[test]
fn a_new_network_has_this_computer_and_nothing_else() {
    let home = tempfile::tempdir().unwrap();
    let computer = Here {
        name: "colibri".into(),
        kind: "laptop",
        address: Some("192.168.40.21".into()),
        mac: Some("3c:a9:f4:1b:72:21".into()),
        range: Some("192.168.40.0/24".into()),
        gateway: Some("192.168.40.1".into()),
        dns: None,
    };
    let root = network::create(home.path(), "  Casa Jacaranda ", &computer).unwrap();
    assert_eq!(root, home.path().join("casa-jacaranda"));
    assert!(network::is_network(&root));
    assert!(network::create(home.path(), "casa jacaranda", &computer).is_err(), "nothing is written over");
    assert!(network::create(home.path(), " / ", &computer).is_err());

    let more = [
        NewMachine { name: "Frambuesa".into(), kind: "raspberry".into(), service: Some("dns".into()), ..Default::default() },
        NewMachine { name: "frambuesa".into(), kind: "pc".into(), address: Some("192.168.40.30".into()), ..Default::default() },
    ];
    assert_eq!(network::add_machines(&root, &more).unwrap(), ["frambuesa", "frambuesa-2"]);
    let v = network::view(&Project::open(&root).unwrap(), home.path(), &[]).unwrap();
    assert_eq!(v.issues, []);
    assert_eq!(v.network.machines.len(), 3);
    assert!(v.network.doing("frambuesa").next().unwrap().everyone, "a DNS is for the whole house");
    let bad = NewMachine { name: "x".into(), kind: "pc".into(), address: Some("a b; rm".into()), ..Default::default() };
    assert!(network::add_machines(&root, &[bad]).is_err());
}

#[test]
fn another_address_changes_only_its_line() {
    let place = Place::new(HOME);
    network::readdress(place.root(), "frambuesa", "192.168.40.12", None).unwrap();
    assert_eq!(place.text(), HOME.replace("\"192.168.40.10\" # la", "\"192.168.40.12\" # la"));
    assert!(network::readdress(place.root(), "frambuesa", "no es", None).is_err());
}

#[test]
fn a_permission_is_for_the_address_that_was_allowed_and_stays_here() {
    let place = Place::new(HOME);
    assert!(place.view().known.permits.is_empty(), "nothing is allowed until the person says so");
    place.allow("frambuesa", 2, &["scripts", "git", "made-up"]);
    let v = place.view();
    let one = v.network.machine("frambuesa").unwrap();
    assert!(v.known.may(one, "scripts") && !v.known.may(one, "term") && !v.known.may(one, "made-up"));
    assert_eq!(place.text(), HOME, "it doesn't travel");
    // An agent, or somebody else through Git, writes another address.
    network::readdress(place.root(), "frambuesa", "192.168.40.99", None).unwrap();
    let v = place.view();
    let one = v.network.machine("frambuesa").unwrap();
    assert!(!v.known.may(one, "scripts") && !v.known.may_check(one));
    let p = place.open();
    assert!(
        network::permit(p.root(), place.personal.path(), &v.network, "router", 2, &["scripts".into()]).is_err(),
        "nobody gets in there"
    );
    assert!(network::permit(p.root(), place.personal.path(), &v.network, "vercel", 1, &[]).is_err(), "there is nowhere to ask");
}

#[test]
fn what_goes_to_a_machine_is_exactly_what_was_seen() {
    let place = Place::new(HOME);
    let (p, personal) = (place.open(), place.personal.path());
    let n = place.view().network;
    let asked = |script: Option<&str>, order: &str| RemoteScript {
        script: script.map(Into::into),
        order: order.into(),
        machines: vec!["colibri".into(), "frambuesa".into()],
    };
    let script = asked(Some("scripts/estado.sh"), "");
    let seen = network::review_remote(&p, personal, &n, Some("colibri"), &script).unwrap();
    let commands: Vec<&str> = seen.machines.iter().map(|m| m.command.as_str()).collect();
    assert_eq!(
        commands,
        ["bash scripts/estado.sh", "ssh -o BatchMode=yes -o ConnectTimeout=10 casa@192.168.40.10 'bash -s' < scripts/estado.sh"]
    );
    let run = |seal: &str, read| network::reviewed_remote(&p, personal, &n, Some("colibri"), &script, seal, read);
    assert!(run(&seen.seal, true).unwrap_err().to_string().contains("No permitiste"));
    place.allow("frambuesa", 2, &["scripts"]);
    assert!(run(&seen.seal, false).is_err(), "nobody read it");
    assert!(run("other", true).is_err());
    let ran = run(&seen.seal, true).unwrap();
    assert!(ran[0].here && ran[1].input.as_deref() == Some(&*p.root().join("scripts/estado.sh")));
    assert!(run(&seen.seal, false).is_ok(), "it was already read");
    std::fs::write(p.root().join("scripts/estado.sh"), "#!/bin/bash\nrm -rf /\n").unwrap();
    assert!(run(&seen.seal, true).is_err(), "it isn't what was seen");

    let order = asked(None, "df -h / | grep 'a b'");
    let seen = network::review_remote(&p, personal, &n, None, &order).unwrap();
    assert!(seen.machines[1].command.ends_with(r"casa@192.168.40.10 'df -h / | grep '\''a b'\'''"), "{}", seen.machines[1].command);
    assert!(network::review_remote(&p, personal, &n, None, &asked(None, "a\nb")).is_err());
    let make = p.open_script("todo");
    assert!(network::review_remote(&p, personal, &n, None, &asked(Some(&make), "")).is_err(), "it isn't a file that can be handed over");
}

trait OpenScript {
    fn open_script(&self, name: &str) -> String;
}

impl OpenScript for Project {
    fn open_script(&self, name: &str) -> String {
        let personal = tempfile::tempdir().unwrap();
        app_core::scripts::view(self, personal.path()).unwrap().scripts.into_iter().find(|s| s.name == name).unwrap().id
    }
}

#[test]
fn restarting_needs_its_own_permission() {
    let place = Place::new(HOME);
    network::note(place.root(), &to_git()).unwrap();
    let root = place.open().root().to_path_buf();
    let review =
        |s: &str| network::review_restart(&place.view().network, &network::load(&root, place.personal.path()).unwrap(), "frambuesa", s);
    place.allow("frambuesa", 2, &["scripts"]);
    assert!(review("git").is_err());
    place.allow("frambuesa", 2, &["git", "dns"]);
    let seen = review("git").unwrap();
    assert!(seen.command.ends_with("casa@192.168.40.10 'sudo -n systemctl restart gitea'"), "{}", seen.command);
    assert_eq!(seen.port, Some(3000));
    assert!(review("dns").is_err(), "it doesn't do that anymore");
}

#[test]
fn who_answers_in_another_address_is_the_same_one_if_its_mac_is() {
    let place = Place::new(HOME);
    let (root, personal) = (place.open().root().to_path_buf(), place.personal.path());
    let mut one = Reading { machine: "frambuesa".into(), ok: true, at: 100, ..Default::default() };
    one.facts = Some(network::Facts { mac: Some("dc:a6:32:8f:41:10".into()), ..Default::default() });
    network::save_reading(&root, personal, one).unwrap();
    let found =
        |ip: &str, mac: &str, maker: Option<&str>| Found { ip: ip.into(), mac: Some(mac.into()), host: None, maker: maker.map(Into::into) };
    let all = vec![
        found("192.168.40.55", "DC:A6:32:8F:41:10", None),
        found("192.168.40.104", "24:6f:28:d1:07:5a", Some("Espressif Inc.")),
        found("192.168.40.131", "9e:41:d7:20:6c:3b", None),
        found("192.168.40.1", "e0:19:54:c2:aa:01", None),
    ];
    network::save_found(&root, personal, 200, all).unwrap();
    let v = place.view();
    assert_eq!(v.moved.get("frambuesa").map(String::as_str), Some("192.168.40.55"));
    let who: Vec<_> = v.strangers.iter().map(|s| (s.ip.as_str(), s.guess.as_deref().unwrap_or_default())).collect();
    assert_eq!(who[0], ("192.168.40.104", "Suele ser un foco, un enchufe o un sensor"));
    assert!(who[1].1.contains("como la de un teléfono") && who.len() == 2, "{who:?}");
    place.allow("frambuesa", 2, &["scripts"]);
    let ask = RemoteScript { order: "uptime".into(), machines: vec!["frambuesa".into()], ..Default::default() };
    let p = place.open();
    let seen = network::review_remote(&p, personal, &v.network, None, &ask).unwrap();
    assert!(network::reviewed_remote(&p, personal, &v.network, None, &ask, &seen.seal, false).is_err(), "nothing runs there meanwhile");
}

#[test]
fn what_was_known_stays_with_its_date_when_it_does_not_answer() {
    let place = Place::new(HOME);
    let (root, personal) = (place.open().root().to_path_buf(), place.personal.path());
    let say = |ok: bool, at: i64, os: Option<&str>| {
        let facts = ok.then(|| network::Facts { os: os.map(Into::into), ..Default::default() });
        network::save_reading(&root, personal, Reading { machine: "frambuesa".into(), ok, at, facts, ..Default::default() }).unwrap();
        network::load(&root, personal).unwrap().reading("frambuesa").unwrap().clone()
    };
    say(true, 100, Some("Debian 13"));
    say(false, 200, None);
    let off = say(false, 300, None);
    assert_eq!((off.last, off.read, off.tries), (Some(100), Some(100), 2));
    assert_eq!(off.facts.unwrap().os.as_deref(), Some("Debian 13"));
    let back = say(true, 400, None);
    assert_eq!((back.back, back.read), (Some(100), Some(100)), "this time nobody could look inside");
    assert_eq!(say(true, 500, Some("Debian 14")).read, Some(500));
}

#[test]
fn a_project_says_from_its_own_files_what_it_depends_on() {
    let place = Place::new(HOME);
    let other =
        temp_project(&[(".git/config", "[remote \"origin\"]\n\turl = ssh://git@192.168.40.10:2222/taller.git\n"), ("vercel.json", "{}")]);
    let v = network::view(&place.open(), place.personal.path(), &[other.path().into()]).unwrap();
    let on: Vec<_> = v.depends.iter().map(|d| (d.machine.as_str(), d.service.as_str(), d.written)).collect();
    assert_eq!(on, [("frambuesa", "git", false), ("vercel", "publicar", false)]);
    assert!(v.issues.iter().any(|i| i.text == "1 proyecto guarda su repositorio en frambuesa"), "{:?}", v.issues);
    network::note(place.root(), &to_git()).unwrap();
    let v = network::view(&place.open(), place.personal.path(), &[other.path().into()]).unwrap();
    assert!(v.depends[0].written && !v.issues.iter().any(|i| i.text.contains("repositorio")));
}

const LINUX: &str = "\n==system\nLinux\n6.12.47+rpt-rpi-v8\naarch64\nframbuesa\n\n==version\nPRETTY_NAME=\"Debian GNU/Linux 13 (trixie)\"\nNAME=\"Debian GNU/Linux\"\nVERSION_ID=\"13\"\n
==cpu\n4\nmodel name\t: Cortex-A72\n\n==load\n0.36 0.20 0.10 1/200 3000\n\n==memory\nMemTotal:        3885000 kB\nMemAvailable:    2590000 kB\n
==disks\nFilesystem     1024-blocks      Used Available Capacity Mounted on\ntmpfs 388500 10 388490 1% /run\n/dev/mmcblk0p2    30000000  28200000   600000      98% /\n/dev/mmcblk0p1      522232     60000    462232      12% /boot/firmware\n/dev/sda1 100000000 50000000 50000000 50% /mnt/disco uno\n
==up\n3542400.12 100.0\n\n==heat\n58400\n\n==route\ndefault via 192.168.40.1 dev eth0 proto dhcp\n\n==links\neth0 dc:a6:32:8f:41:10 1000\nlo 00:00:00:00:00:00 \nwlan0 dc:a6:32:8f:41:11 \n
==addresses\n1: lo    inet 127.0.0.1/8 scope host lo\n2: eth0    inet 192.168.40.10/24 brd 192.168.40.255 scope global eth0\n5: tailscale0    inet 100.96.14.10/32 scope global tailscale0\n
==ports\nLISTEN 0 128 0.0.0.0:22 0.0.0.0:* \nLISTEN 0 128 [::]:22 [::]:* \nLISTEN 0 4096 *:3000 *:* users:((\"gitea\",pid=812,fd=9))\nLISTEN 0 10 127.0.0.1:631 0.0.0.0:* \nLISTEN 0 10 100.96.14.10:9090 0.0.0.0:*\n
==updates\n12\n\n==end\n";

#[test]
fn it_understands_what_a_linux_says() {
    let n = Place::new(HOME).view().network;
    let f = network::read_facts(LINUX, n.machine("frambuesa").unwrap(), &n, &Catalog::load().unwrap());
    assert_eq!((f.os.as_deref(), f.arch.as_deref(), f.host.as_deref()), (Some("Debian 13"), Some("aarch64"), Some("frambuesa")));
    assert_eq!((f.kernel.as_deref(), f.cpu.as_deref(), f.cores, f.load), (Some("6.12.47+rpt"), Some("Cortex-A72"), Some(4), Some(9)));
    assert_eq!((f.heat, f.updates, f.up), (Some(58), Some(12), Some(3542400)));
    assert_eq!((f.card.as_deref(), f.mac.as_deref(), f.speed), (Some("eth0"), Some("dc:a6:32:8f:41:10"), Some(1000)));
    assert_eq!(f.vpn.as_deref(), Some("100.96.14.10"));
    let disks: Vec<_> = f.disks.iter().map(|d| (d.mount.as_str(), (d.share() * 100.0).round())).collect();
    assert_eq!(disks, [("/", 94.0), ("/mnt/disco uno", 50.0)]);
    let ports: Vec<_> = f.ports.unwrap().into_iter().map(|p| (p.port, p.process.unwrap_or_default(), p.reach)).collect();
    assert_eq!(ports, [(22, String::new(), Reach::World), (3000, "gitea".into(), Reach::Home), (9090, String::new(), Reach::Vpn)]);
}

#[test]
fn it_understands_what_a_mac_says_and_what_it_does_not_say_is_not_known() {
    let said = "\n==system\nDarwin\n25.2.0\narm64\ngorrion.local\n\n==version\nmacOS\n26.2\n\n==cpu\n10\nApple M4\n\n==load\n{ 0.60 0.80 0.90 }\n
==memory\n17179869184\nMach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               100000.\nPages inactive:                           300000.\nPages speculative:                         10000.\n
==disks\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s1s1 482000000 11000000 300000000 4% /\n/dev/disk3s5 482000000 170000000 300000000 37% /System/Volumes/Data\n
==up\n{ sec = 1000, usec = 0 } Thu\n519400\n\n==route\n   route to: default\n  interface: en1\n
==addresses\nlo0: flags=8049<UP> mtu 16384\n\tinet 127.0.0.1 netmask 0xff000000\nen1: flags=8863<UP> mtu 1500\n\tether a4:83:e7:30:c9:24\n\tinet 192.168.40.24 netmask 0xffffff00 broadcast 192.168.40.255\n
==ports\ntcp4       0      0  *.22                   *.*                    LISTEN\ntcp4       0      0  127.0.0.1.631          *.*                    LISTEN\n\n==end\n";
    let n = Place::new(HOME).view().network;
    let f = network::read_facts(said, n.machine("colibri").unwrap(), &n, &Catalog::load().unwrap());
    assert_eq!((f.os.as_deref(), f.kernel.as_deref(), f.cpu.as_deref()), (Some("macOS 26.2"), Some("Darwin 25.2.0"), Some("Apple M4")));
    assert_eq!((f.load, f.up, f.card.as_deref(), f.mac.as_deref()), (Some(6), Some(518400), Some("en1"), Some("a4:83:e7:30:c9:24")));
    assert_eq!((f.heat, f.updates, f.speed, f.vpn.as_deref()), (None, None, None, None));
    assert_eq!(f.disks.len(), 1);
    assert_eq!(f.ports.unwrap().iter().map(|p| p.port).collect::<Vec<_>>(), [22]);
    // Nothing was understood: nothing is known, and nothing breaks.
    let none = network::read_facts("sh: 1: not found", n.machine("colibri").unwrap(), &n, &Catalog::load().unwrap());
    assert_eq!(none, network::Facts::default());
}

#[test]
fn an_almost_full_disk_and_one_that_does_not_answer_are_issues() {
    let place = Place::new(HOME);
    let (root, personal) = (place.open().root().to_path_buf(), place.personal.path());
    let facts = network::read_facts(LINUX, &place.view().network.machines[1], &place.view().network, &Catalog::load().unwrap());
    let one = Reading { machine: "frambuesa".into(), ok: true, at: 100, facts: Some(facts), ..Default::default() };
    network::save_reading(&root, personal, one).unwrap();
    network::save_reading(&root, personal, Reading { machine: "router".into(), at: 100, ..Default::default() }).unwrap();
    let v = place.view();
    let said: Vec<&str> = v.issues.iter().map(|i| i.text.as_str()).collect();
    assert_eq!(said, ["router: no responde", "frambuesa: disco al 94 %"]);
    let text = network::written(&v);
    assert!(text.contains("dc:a6:32:8f:41:10") && text.contains("disco 94 % de 31 GB"), "{text}");
    network::add_done(&root, personal, network::Done { end: DoneEnd::Fail, ..Default::default() }).unwrap();
    assert_eq!(place.view().known.done.len(), 1);
}

#[test]
fn what_an_agent_asks_only_waits_and_leaves_once_answered() {
    let place = Place::new(HOME);
    let view = place.view();
    let p = Project::open(place.project.path()).unwrap();
    let ask = |script: Option<&str>, restart: Option<&str>, machines: &[&str], by: &str| {
        let machines = machines.iter().map(|m| m.to_string()).collect();
        let new = Wanted {
            by: by.into(),
            why: "Para ver el disco.".into(),
            machines,
            script: script.map(Into::into),
            restart: restart.map(Into::into),
            ..Wanted::default()
        };
        network::want(&p, place.personal.path(), &view.network, new)
    };
    assert!(ask(Some("scripts/estado.sh"), None, &["frambuesa"], " ").is_err(), "nobody knows who asks");
    assert!(ask(Some("scripts/otro.sh"), None, &["frambuesa"], "Claude Code").is_err());
    assert!(ask(Some("scripts/estado.sh"), None, &["vercel"], "Claude Code").is_err(), "it has no address");
    assert!(ask(None, Some("git"), &["frambuesa"], "Claude Code").is_err(), "it doesn't do that");
    assert!(ask(None, None, &["frambuesa"], "Claude Code").is_err());
    let id = ask(Some("scripts/estado.sh"), None, &["frambuesa", "router"], "Claude Code").unwrap();
    assert_eq!(ask(Some("scripts/estado.sh"), None, &["frambuesa", "router"], "Claude Code").unwrap(), id, "the same one isn't left twice");
    let other = ask(None, Some("dns"), &["frambuesa"], "Codex").unwrap();
    let now = place.view();
    assert_eq!(now.wanted.len(), 2);
    assert!(network::written(&now).contains("Claude Code"));
    assert!(now.known.permits.is_empty() && now.known.done.is_empty(), "asking allows and runs nothing");
    // Git doesn't see it.
    assert_eq!(std::fs::read_to_string(place.project.path().join(".ai-orchestra/correr/.gitignore")).unwrap(), "*\n");
    let root = place.project.path();
    assert_eq!(network::answered(root, &id).unwrap().as_deref(), Some("Claude Code"));
    assert_eq!(network::answered(root, &id).unwrap(), None);
    assert_eq!(network::answered(root, "../../red").unwrap(), None);
    assert_eq!(network::wanted(root).iter().map(|w| w.id.clone()).collect::<Vec<_>>(), [other]);
}

#[test]
fn a_new_address_keeps_what_was_allowed_only_when_it_is_the_same_machine() {
    let place = Place::new(HOME);
    // The real one: on a Mac the temporary folder is behind a link.
    let (project, personal) = (place.open(), place.personal.path());
    let root = project.root();
    network::permit(root, personal, &place.view().network, "frambuesa", 1, &[]).unwrap();
    network::readdress(root, "frambuesa", "192.168.40.77", None).unwrap();
    let v = place.view();
    assert!(!v.known.may_check(v.network.machine("frambuesa").unwrap()), "an address that somebody else wrote isn't allowed");
    network::follow(root, personal, "frambuesa", "192.168.40.77").unwrap();
    let v = place.view();
    assert!(v.known.may_check(v.network.machine("frambuesa").unwrap()));
}
