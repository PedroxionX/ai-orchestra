//! What a mockup reaches when it is asked for as a hostile page would: with its own address and nothing else.
//! What the browser does with the rules is checked in `ui/isolation`, with real browsers.

use serde_json::{Value, json};
use server::Server;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use tempfile::TempDir;

struct Site {
    _dir: TempDir,
    shop: PathBuf,
    port: u16,
    key: String,
}

struct Got {
    status: u16,
    head: String,
    body: String,
}

/// Two projects with a mockup each.
fn site() -> Site {
    let dir = tempfile::tempdir().unwrap();
    let note =
        |file: &str| format!("formato = 1\narchivo = \"{file}/index.html\"\ncarpeta = \"{file}\"\ntitulo = \"{file}\"\ncreada = 1\n");
    for (file, text) in [
        ("projects/shop/AGENTS.md", "# Secreto\n"),
        ("projects/shop/home/index.html", "<!doctype html><p>hola"),
        ("projects/shop/home/a.js", "1"),
        ("projects/shop/.ai-orchestra/cuaderno/vitrina/home.toml", &note("home")),
        ("projects/clinic/agenda/index.html", "<p>agenda"),
        ("projects/clinic/.ai-orchestra/cuaderno/vitrina/agenda.toml", &note("agenda")),
    ] {
        let path = dir.path().join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let server = Server::new(dir.path().join("data"), &dir.path().join("projects"), false, 0, Some(Box::new(|_| true))).unwrap();
    let link = server.link();
    let (address, key) = link.split_once("/#key=").unwrap();
    let port = address.strip_prefix("http://127.0.0.1:").unwrap().parse().unwrap();
    std::thread::spawn(move || server.run());
    let shop = dir.path().join("projects/shop").canonicalize().unwrap();
    Site { _dir: dir, shop, port, key: key.into() }
}

impl Site {
    fn send(&self, start: &str, headers: &str, body: &str) -> Got {
        let mut s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        write!(s, "{start} HTTP/1.1\r\nconnection: close\r\ncontent-length: {}\r\n{headers}\r\n{body}", body.len()).unwrap();
        let mut text = String::new();
        s.read_to_string(&mut text).unwrap();
        let (head, body) = text.split_once("\r\n\r\n").unwrap();
        Got { status: head.split(' ').nth(1).unwrap().parse().unwrap(), head: head.to_lowercase().replace('\r', ""), body: body.into() }
    }

    fn get(&self, path: &str) -> Got {
        self.send(&format!("GET {path}"), &format!("host: 127.0.0.1:{}\r\n", self.port), "")
    }

    fn ask(&self, headers: &str, name: &str, args: Value) -> Got {
        let body = json!({ "project": self.shop, "args": args }).to_string();
        self.send(&format!("POST /api/{name}"), headers, &body)
    }

    fn here(&self) -> String {
        format!("host: 127.0.0.1:{}\r\nauthorization: Bearer {}\r\n", self.port, self.key)
    }

    /// Where the frame of a mockup starts, and its name there.
    fn mockup(&self, headers: &str) -> (String, String) {
        let list: Value = serde_json::from_str(&self.ask(headers, "mockups", json!({})).body).unwrap();
        let address: String = serde_json::from_str(&self.ask(headers, "mockup_address", json!({})).body).unwrap();
        (address, list[0]["id"].as_str().unwrap().into())
    }
}

#[test]
fn it_comes_with_the_rules_that_keep_it_apart() {
    let s = site();
    let (address, id) = s.mockup(&s.here());
    let got = s.get(&format!("{address}{id}/home/index.html"));
    assert_eq!((got.status, got.body.contains("<p>hola")), (200, true));
    let own = format!("http://127.0.0.1:{}{address}{id}/", s.port);
    let policy = got.head.lines().find_map(|l| l.strip_prefix("content-security-policy: ")).unwrap();
    assert!(policy.starts_with("sandbox allow-scripts allow-forms; default-src 'none'; "), "{policy}");
    assert!(policy.contains(&format!("connect-src {own} data: blob:")) && !policy.contains("allow-same-origin"), "{policy}");
    for rule in ["connection-allowlist: (response-origin)", "x-content-type-options: nosniff", "cache-control: no-store"] {
        assert!(got.head.lines().any(|l| l == rule), "{rule}");
    }
    // Nor is there a file that comes without them.
    assert!(s.get(&format!("{address}{id}/home/a.js")).head.contains("content-security-policy: sandbox"));
}

#[test]
fn it_reaches_nothing_but_its_files() {
    let s = site();
    let (address, id) = s.mockup(&s.here());
    for path in [
        "AGENTS.md",
        "home/../AGENTS.md",
        "home/%2e%2e/AGENTS.md",
        "home/..%2fAGENTS.md",
        "../AGENTS.md",
        "%2e%2e/%2e%2e/api/startup",
        "home",
    ] {
        let got = s.get(&format!("{address}{id}/{path}"));
        assert!(got.status == 404 && !got.body.contains("Secreto"), "{path}: {}", got.status);
    }
    // It doesn't know the name of any other.
    assert_eq!(s.get(&format!("{address}{}/home/index.html", "0".repeat(64))).status, 404);
    assert_eq!(s.get(&format!("{address}home/home/index.html")).status, 404);
    assert_eq!(s.get(&address).status, 404);
    // What it knows is not the key.
    let pass = address.split('/').nth(2).unwrap();
    for key in [pass, &id] {
        let headers = format!("host: 127.0.0.1:{}\r\norigin: null\r\nauthorization: Bearer {key}\r\n", s.port);
        for name in ["startup", "read", "mockups", "mockup_address", "review_mockup", "note_mockup"] {
            assert_eq!(s.ask(&headers, name, json!({ "path": "AGENTS.md" })).status, 401, "{name}");
        }
    }
    let other = s.get(&format!("{address}{id}/home/index.html").replacen(pass, &"0".repeat(64), 1));
    assert_eq!(other.status, 401);
    let elsewhere = s.send(&format!("GET {address}{id}/home/index.html"), "host: evil.example\r\n", "");
    assert_eq!(elsewhere.status, 403);
}

#[test]
fn the_screen_only_has_mockups_in_its_frames() {
    let s = site();
    let got = s.get("/");
    // Without the screen compiled there is nothing to check here.
    if got.status == 200 {
        let policy = got.head.lines().find_map(|l| l.strip_prefix("content-security-policy: ")).unwrap();
        assert!(policy.ends_with(&format!("frame-src http://127.0.0.1:{}/mockup/", s.port)) && policy.contains("frame-ancestors 'none'"));
    }
}

#[test]
fn a_device_that_can_no_longer_come_in_stops_seeing_them() {
    let s = site();
    let from = "host: pc.red.ts.net\r\nx-forwarded-host: pc.red.ts.net\r\ntailscale-user-login: ana@example.com\r\n";
    let entered: Value = serde_json::from_str(&s.ask(from, "enter", json!({ "name": "Teléfono" })).body).unwrap();
    let headers = format!("{from}authorization: Bearer {}\r\n", entered["key"].as_str().unwrap());
    let accepted = (0..100).any(|_| {
        std::thread::sleep(std::time::Duration::from_millis(20));
        s.ask(&headers, "startup", json!({})).status == 200
    });
    assert!(accepted);
    let (address, id) = s.mockup(&headers);
    assert_ne!(address, s.mockup(&s.here()).0, "each one has its own");
    let page = format!("GET {address}{id}/home/index.html");
    let got = s.send(&page, from, "");
    assert!(got.status == 200 && got.head.contains(&format!("connect-src https://pc.red.ts.net{address}{id}/ ")), "{}", got.head);
    assert_eq!(s.send(&page, &from.replace("ana@", "eva@"), "").status, 401, "somebody else's account");
    let state = s._dir.path().join("data/ai-orchestra/state.toml");
    let text = std::fs::read_to_string(&state).unwrap();
    std::fs::write(&state, text.replace("ana@example.com", "nobody@example.com")).unwrap();
    assert_eq!(s.send(&page, from, "").status, 401);
}

#[test]
fn a_person_says_how_far_its_review_is() {
    let s = site();
    let (_, id) = s.mockup(&s.here());
    let state = |id: &str, state: &str| {
        s.ask(&s.here(), "review_mockup", json!({ "id": id, "review": { "state": state, "approved": null, "why": "no" } }))
    };
    assert_eq!(state(&id, "reviewed").status, 200);
    let list: Value = serde_json::from_str(&s.ask(&s.here(), "mockups", json!({})).body).unwrap();
    assert_eq!((list[0]["state"].as_str(), list[0]["project"].as_str()), (Some("reviewed"), Some("shop")));
    assert_eq!((state("home", "reviewed").status, state(&id, "nada").status), (422, 422));
    assert_eq!(state(&id, "discarded").status, 200);
    let list: Value = serde_json::from_str(&s.ask(&s.here(), "mockups", json!({})).body).unwrap();
    assert_eq!((list[0]["state"].as_str(), list[0]["why"].as_str()), (Some("discarded"), Some("no")));
    // Each version has its own address.
    let version = list[0]["versions"][0]["id"].as_str().unwrap();
    let address = serde_json::from_str::<String>(&s.ask(&s.here(), "mockup_address", json!({})).body).unwrap();
    assert!(version != id && s.get(&format!("{address}{version}/home/index.html")).status == 200);
}
