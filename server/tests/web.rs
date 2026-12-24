//! The server as a browser sees it: real requests, with everything in temporary folders.

use serde_json::{Value, json};
use server::Server;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::Path;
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

impl Got {
    fn version(&self) -> &str {
        self.head.lines().find_map(|l| l.strip_prefix("x-version: ")).unwrap()
    }
}

/// `projects/{one,two}` can be opened; `secret` is next to them.
fn site() -> Site {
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
    let server = Server::new(dir.path().join("data"), &dir.path().join("projects"), false, 0).unwrap();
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
            let got = s.send(&format!("POST /api/{name}"), headers, &body);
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
    let one = s.dir.path().join("projects/one").canonicalize().unwrap();
    let opened = s.open(&one);
    let files = |g: &Got| g.body["files"].as_array().unwrap().len();
    // Whoever has an earlier state gets the current one right away.
    assert_eq!(files(&s.ask(Some(&one), "changes", json!({ "version": "1" }))), 1);
    std::thread::scope(|t| {
        let waiting = t.spawn(|| s.ask(Some(&one), "changes", json!({ "version": opened.version() })));
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(!waiting.is_finished(), "nothing changed yet");
        std::fs::write(one.join("new.md"), "Nuevo\n").unwrap();
        let got = waiting.join().unwrap();
        assert!(files(&got) == 2 && got.version() != opened.version());
    });
}

#[test]
fn localhost_leads_to_the_address_of_the_key() {
    let s = site();
    let got = s.send("GET /", &format!("host: localhost:{}\r\n", s.port), "");
    assert!(got.status == 307 && got.head.contains(&format!("location: http://127.0.0.1:{}/", s.port)), "{}", got.head);
    let missing = s.send("GET /../Cargo.toml", "host: 127.0.0.1\r\n", "");
    assert_eq!(missing.status, 404);
}
