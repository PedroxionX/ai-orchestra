//! The server as a browser sees it: real requests, with everything in temporary folders.

use serde_json::{Value, json};
use server::{Ask, Server};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::Duration;
use tempfile::TempDir;

struct Site {
    dir: TempDir,
    port: u16,
    key: String,
}

struct Got {
    status: u16,
    head: String,
    body: Value,
}

/// `projects/{one,two}` can be opened; `secret` is next to them.
fn site() -> Site {
    site_with(None)
}

fn site_with(ask: Option<Ask>) -> Site {
    let dir = tempfile::tempdir().unwrap();
    for (file, text) in [
        ("projects/one/AGENTS.md", "# Uno\n"),
        ("projects/two/AGENTS.md", "# Dos\n"),
        ("projects/two/more.md", "Más\n"),
        ("secret/AGENTS.md", "No\n"),
    ] {
        let path = dir.path().join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let server = Server::new(dir.path().join("data"), &dir.path().join("projects"), false, 0, ask).unwrap();
    let link = server.link();
    let (address, key) = link.split_once("/#key=").unwrap();
    let port = address.strip_prefix("http://127.0.0.1:").expect("only this computer").parse().unwrap();
    std::thread::spawn(move || server.run());
    Site { dir, port, key: key.into() }
}

impl Site {
    fn send(&self, start: &str, headers: &str, body: &str) -> Got {
        let mut s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        write!(s, "{start} HTTP/1.1\r\nconnection: close\r\ncontent-length: {}\r\n{headers}\r\n{body}", body.len()).unwrap();
        let mut text = String::new();
        s.read_to_string(&mut text).unwrap();
        let (head, body) = text.split_once("\r\n\r\n").unwrap();
        let status = head.split(' ').nth(1).unwrap().parse().unwrap();
        Got { status, head: head.to_lowercase().replace('\r', ""), body: serde_json::from_str(body).unwrap_or_default() }
    }

    fn ask(&self, project: Option<&Path>, name: &str, args: Value) -> Got {
        let headers = format!("host: 127.0.0.1:{}\r\nauthorization: Bearer {}\r\n", self.port, self.key);
        self.send(&format!("POST /api/{name}"), &headers, &json!({ "project": project, "args": args }).to_string())
    }

    fn open(&self, path: &Path) -> Got {
        self.ask(None, "open", json!({ "path": path }))
    }
}

#[test]
fn without_the_key_nothing_is_answered() {
    let s = site();
    let body = json!({ "args": { "path": s.dir.path().join("projects/one") } }).to_string();
    let almost = format!("authorization: Bearer {}x\r\n", &s.key[1..]);
    for headers in ["", "authorization: Bearer \r\n", "authorization: Bearer x\r\n", &format!("cookie: key={}\r\n", s.key), &almost] {
        for name in ["startup", "open", "changes", "read", "nada"] {
            let here = format!("host: 127.0.0.1:{}\r\n{headers}", s.port);
            let got = s.send(&format!("POST /api/{name}"), &here, &body);
            assert_eq!((got.status, got.body), (401, Value::Null), "{name} with {headers:?}");
        }
    }
    assert_eq!(s.ask(None, "startup", json!({})).status, 200);
    assert!(!s.dir.path().join("data").exists(), "looking saves nothing");
}

#[test]
fn only_what_is_inside_the_folder_is_opened() {
    let s = site();
    let projects = s.dir.path().join("projects");
    assert_eq!(s.open(&projects.join("one")).body["view"]["name"], "one");
    #[cfg(unix)]
    std::os::unix::fs::symlink(s.dir.path().join("secret"), projects.join("shortcut")).unwrap();
    for path in ["secret", "projects/../secret", "projects/shortcut", "projects/nada", "."] {
        let path = s.dir.path().join(path);
        assert_eq!(s.open(&path).status, 422, "{}", path.display());
        assert_eq!(s.ask(Some(&path), "read", json!({ "path": "AGENTS.md" })).status, 422, "{}", path.display());
    }
    let startup = s.ask(None, "startup", json!({})).body;
    assert_eq!((startup["recent"].as_array().unwrap().len(), &startup["project"]), (1, &Value::Null));
}

#[test]
fn each_page_has_its_own_project() {
    let s = site();
    let [one, two] = ["one", "two"].map(|n| s.dir.path().join("projects").join(n).canonicalize().unwrap());
    s.open(&one);
    s.open(&two);
    let read = |p: &Path| s.ask(Some(p), "read", json!({ "path": "AGENTS.md" })).body.to_string();
    assert!(read(&one).contains("Uno") && read(&two).contains("Dos") && read(&one).contains("Uno"));
    let none = s.ask(None, "read", json!({ "path": "AGENTS.md" }));
    assert_eq!((none.status, none.body), (422, json!("No hay ningún proyecto abierto.")));
    assert!(s.ask(Some(&one), "read", json!({})).body.as_str().unwrap().contains("`path`"), "says what is missing");
}

#[test]
fn a_page_finds_out_what_changed() {
    let s = site();
    let [one, two] = ["one", "two"].map(|n| s.dir.path().join("projects").join(n).canonicalize().unwrap());
    let [had, other] = [&one, &two].map(|p| s.open(p).body["version"].as_u64().unwrap());
    let changes =
        |one_had: u64| s.ask(None, "changes", json!({ "seen": { one.to_str().unwrap(): one_had, two.to_str().unwrap(): other } }));
    let roots = |g: &Got| g.body.as_array().unwrap().iter().map(|c| c["root"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    // Whoever has an earlier state finds out right away.
    let got = changes(1);
    assert_eq!((roots(&got), &got.body[0]["version"]), (vec![one.display().to_string()], &json!(had)));
    std::thread::scope(|t| {
        let waiting = t.spawn(|| changes(had));
        std::thread::sleep(Duration::from_millis(300));
        assert!(!waiting.is_finished(), "nothing changed yet");
        std::fs::write(one.join("new.md"), "Nuevo\n").unwrap();
        let got = waiting.join().unwrap();
        assert_eq!(roots(&got), [one.display().to_string()], "only the one that changed");
        let now = s.ask(Some(&one), "view", json!({})).body;
        assert!(now["view"]["files"].as_array().unwrap().len() == 2 && now["version"] == got.body[0]["version"]);
    });
    let files = |g: Got| g.body["view"]["files"].as_array().unwrap().len();
    assert_eq!(files(s.ask(Some(&two), "view", json!({}))), 2, "the other one stays as it was");
}

#[test]
fn a_page_finds_out_that_a_folder_is_gone() {
    let s = site();
    let one = s.dir.path().join("projects/one").canonicalize().unwrap();
    let opened = s.open(&one).body;
    assert_eq!(opened["pending"], json!({ "proposals": 0, "mockups": 0, "work": 0, "issues": 0, "errors": false, "network": false }));
    std::fs::rename(&one, s.dir.path().join("projects/moved")).unwrap();
    let got = s.ask(None, "changes", json!({ "seen": { one.to_str().unwrap(): opened["version"] } }));
    assert_eq!((&got.body[0]["root"], &got.body[0]["gone"]), (&json!(one), &json!(true)));
    // Nothing is said of what this page never had open.
    let never = s.dir.path().canonicalize().unwrap().join("projects/../secret2");
    let got = s.ask(
        None,
        "changes",
        json!({ "seen": { never.to_str().unwrap(): 1, one.join("x").to_str().unwrap(): 1, one.to_str().unwrap(): 1 } }),
    );
    assert_eq!(got.body.as_array().unwrap().len(), 1);
}

#[test]
fn it_does_not_say_what_changes_outside_the_folder() {
    let s = site();
    let one = s.dir.path().join("projects/one").canonicalize().unwrap();
    let secret = s.dir.path().join("secret").canonicalize().unwrap();
    let got = s.ask(None, "changes", json!({ "seen": { one.to_str().unwrap(): 1, secret.to_str().unwrap(): 1 } }));
    assert_eq!(got.body.as_array().unwrap().len(), 1);
    assert_eq!(s.ask(None, "changes", json!({ "version": "1" })).status, 400);
    assert_eq!(s.ask(Some(&secret), "view", json!({})).status, 422);
}

#[test]
fn localhost_leads_to_the_address_of_the_key() {
    let s = site();
    let got = s.send("GET /", &format!("host: localhost:{}\r\n", s.port), "");
    assert!(got.status == 307 && got.head.contains(&format!("location: http://127.0.0.1:{}/", s.port)), "{}", got.head);
    let missing = s.send("GET /../Cargo.toml", &format!("host: 127.0.0.1:{}\r\n", s.port), "");
    assert_eq!(missing.status, 404);
}

/// What Tailscale adds to what a device asks.
const ANA: &str = "host: pc.tail1234.ts.net\r\nx-forwarded-host: pc.tail1234.ts.net\r\ntailscale-user-login: ana@example.com\r\n";

/// Each question arrives at the first end, and is answered in the second.
fn asked_site() -> (Site, Receiver<(String, u16)>, Sender<bool>) {
    let (question, questions) = channel();
    let (answer, answers) = channel();
    let ends = std::sync::Mutex::new((question, answers));
    let s = site_with(Some(Box::new(move |v| {
        let ends = ends.lock().unwrap();
        ends.0.send((format!("{} {}", v.name, v.user), v.number)).unwrap();
        ends.1.recv().unwrap_or(false)
    })));
    (s, questions, answer)
}

impl Site {
    fn ask_as(&self, who: &str, key: &str, name: &str, args: Value) -> Got {
        self.send(&format!("POST /api/{name}"), &format!("{who}authorization: Bearer {key}\r\n"), &json!({ "args": args }).to_string())
    }

    /// Until it stops waiting.
    fn outcome(&self, key: &str) -> Value {
        for _ in 0..100 {
            let state = self.ask_as(ANA, key, "enter", json!({})).body["state"].clone();
            if state != "waiting" {
                return state;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        panic!("it is still waiting");
    }
}

#[test]
fn a_device_comes_in_once_it_is_accepted() {
    let (s, questions, answer) = asked_site();
    assert_eq!(s.ask_as(ANA, "", "startup", json!({})).status, 401);
    assert_eq!(s.ask_as(ANA, &s.key, "startup", json!({})).status, 401, "the key of this computer is only for this computer");

    let first = s.ask_as(ANA, "", "enter", json!({ "name": "iPhone\u{1b}[2J\n" })).body;
    let key = first["key"].as_str().unwrap();
    let (who, number) = questions.recv_timeout(Duration::from_secs(5)).unwrap();
    assert_eq!((who.as_str(), &json!(number)), ("iPhone2J ana@example.com", &first["number"]), "nothing that a terminal would obey");
    assert_eq!(s.ask_as(ANA, key, "startup", json!({})).status, 401, "not yet");
    assert_eq!(s.ask_as(ANA, key, "enter", json!({})).body, json!({ "state": "waiting", "number": number }));
    assert_eq!(s.ask_as(ANA, "", "enter", json!({})).body, json!({ "state": "busy" }), "one question at a time");
    answer.send(true).unwrap();
    assert_eq!(s.outcome(key), "in");
    assert_eq!(s.ask_as(ANA, key, "startup", json!({})).status, 200);
    let git = s.ask_as(ANA, key, "sync_on", json!({ "pull": "auto", "push": "auto" }));
    assert!(git.status == 422 && git.body.as_str().unwrap().starts_with("Git se maneja solo desde la computadora"), "{}", git.body);

    let saved = std::fs::read_to_string(s.dir.path().join("data/ai-orchestra/state.toml")).unwrap();
    assert!(saved.contains("iPhone") && !saved.contains(key), "the key is only in the device");
    let other = ANA.replace("ana@", "eva@");
    assert_eq!(s.ask_as(&other, key, "startup", json!({})).status, 401, "it is of no use with another account");
    let here = format!("host: 127.0.0.1:{}\r\n", s.port);
    assert_eq!(s.ask_as(&here, key, "startup", json!({})).status, 401, "nor from this computer");
}

#[test]
fn a_device_that_is_not_accepted_stays_out() {
    let (s, questions, answer) = asked_site();
    let first = s.ask_as(ANA, "", "enter", json!({ "name": "iPhone" })).body;
    questions.recv_timeout(Duration::from_secs(5)).unwrap();
    answer.send(false).unwrap();
    let key = first["key"].as_str().unwrap();
    assert_eq!(s.outcome(key), "no");
    assert_eq!(s.ask_as(ANA, key, "startup", json!({})).status, 401);
    assert!(questions.try_recv().is_err(), "it does not ask again by itself");
}

#[test]
fn nobody_else_gets_an_answer() {
    let (s, questions, _answer) = asked_site();
    let funnel = "host: pc.tail1234.ts.net\r\nx-forwarded-host: pc.tail1234.ts.net\r\ntailscale-funnel-request: ?1\r\n";
    let disguised = "host: evil.example\r\n";
    let forged = ANA.replacen("pc.tail1234.ts.net", "evil.example", 1);
    for who in [funnel, disguised, &forged, ""] {
        for name in ["enter", "startup"] {
            assert_eq!(s.ask_as(who, &s.key, name, json!({})).status, 403, "{name} from {who:?}");
        }
        assert_eq!(s.send("GET /", who, "").status, 403, "{who:?}");
    }
    assert!(questions.try_recv().is_err());
    // Without asking for it, not even one's own devices.
    assert_eq!(site().ask_as(ANA, "", "enter", json!({})).status, 403);
}
