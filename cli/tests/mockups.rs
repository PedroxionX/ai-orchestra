//! An agent delivers a mockup with nothing but what the command says.

use std::path::Path;
use std::process::Command;
use tempfile::TempDir;

struct Case(TempDir);

impl Case {
    fn new() -> Self {
        let d = tempfile::tempdir().unwrap();
        for (path, text) in [
            ("p/.git/HEAD", ""),
            ("p/drafts/home/index.html", "<!doctype html><title>Home</title><img src=\"../logo.svg\">"),
            ("p/drafts/logo.svg", "<svg/>"),
            ("p/scene.xyz", "?"),
        ] {
            let path = d.path().join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, text).unwrap();
        }
        Case(d)
    }

    /// Output, errors and exit code, from a folder of the project.
    fn run(&self, from: &str, args: &[&str]) -> (String, String, i32) {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(self.0.path().join(from)).env("XDG_DATA_HOME", self.0.path().join("data")).env("HOME", self.0.path());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    }

    fn json(&self, args: &[&str]) -> serde_json::Value {
        serde_json::from_str(&self.run("p", args).0).unwrap()
    }
}

#[test]
fn alone_it_says_how() {
    let c = Case::new();
    let (out, _, code) = c.run("p", &["mockup"]);
    assert_eq!(code, 0);
    for part in [
        ".ai-orchestra/mockups/",
        "index.html",
        "no internet",
        "--title",
        "--about",
        "--option",
        "--with",
        "--run",
        "--author",
        "run the same again",
        "--corrects",
        "--did",
    ] {
        assert!(out.contains(part), "{part}");
    }
    assert!(!c.0.path().join("data").exists(), "explaining writes nothing");
}

#[test]
fn it_is_delivered_and_listed() {
    let c = Case::new();
    let args = [
        "mockup",
        "home",
        "--title",
        "Home screen",
        "--about",
        "Two ways",
        "--option",
        "A. List",
        "--option",
        "B. Board",
        "--author",
        "An agent",
    ];
    let (out, _, code) = c.run("p/drafts", &args);
    assert!(code == 0 && out.starts_with("Delivered: \"Home screen\", version 1, in `drafts/home/index.html`.\n"), "{out}");
    assert!(out.contains("asks for `../logo.svg`, which wasn't delivered. Add `--with drafts/logo.svg`."), "{out}");
    let (out, _, _) = c.run("p/drafts", &[&args[..], &["--with", "drafts/logo.svg"]].concat());
    // As it was told, wherever it is.
    assert!(out.starts_with("Delivered again: ") && !out.contains("may not look right"), "{out}");

    let (out, _, _) = c.run("p", &["mockups"]);
    let expected = "Home screen: waiting for a person to review it\n  File: drafts/home/index.html\n  About: Two ways\n  Options: A. List; B. Board\n  Who: An agent\n";
    assert_eq!(out, expected);
    let data = c.json(&["mockups", "--json"]);
    assert_eq!((data["mockups"][0]["can_be_shown"].as_bool(), data["mockups"][0]["reviewed"].as_bool()), (Some(true), Some(false)));
    assert!(!c.0.path().join("p/.ai-orchestra").exists(), "the project was only read");
}

#[test]
fn a_correction_is_the_next_version() {
    let c = Case::new();
    assert_eq!(c.run("p", &["mockup", "drafts/home", "--corrects", "1"]).2, 1, "there is nothing to correct yet");
    c.run("p", &["mockup", "drafts/home", "--title", "Home screen"]);
    let (_, err, code) = c.run("p", &["mockup", "drafts/home", "--corrects", "2"]);
    assert!(code == 1 && err.contains("is 1, not 2"), "{err}");
    let (_, err, code) = c.run("p", &["mockup", "drafts/home", "--corrects", "1", "--did", "Bigger"]);
    assert!(code == 1 && err.contains("There are 0, and you said 1"), "{err}");
    let (out, _, _) = c.run("p", &["mockup", "drafts/home", "--corrects", "1"]);
    assert!(out.starts_with("Delivered again: \"Home screen\", version 2, "), "{out}");
    assert_eq!(c.json(&["mockups", "--json"])["mockups"][0]["version"], 2);
    assert_eq!((c.run("p", &["mockup", "drafts/home", "--did", "x"]).2, c.run("p", &["mockups", "--corrects", "1"]).2), (2, 2));
}

#[test]
fn what_cannot_be_shown_needs_another_way() {
    let c = Case::new();
    let (_, err, code) = c.run("p", &["mockup", "scene.xyz"]);
    assert!(code == 1 && err.contains("can't show `scene.xyz`") && err.contains("--run"), "{err}");
    let (out, _, code) = c.run("p", &["mockup", "scene.xyz", "--run", "./see.sh"]);
    assert!(code == 0 && out.contains("how to see it outside: `./see.sh`"), "{out}");
    assert!(c.run("p", &["mockups"]).0.contains("  To see it outside: ./see.sh\n  Problem: AI Orchestra can't show this kind of file\n"));
    // From out of any project there is nothing to deliver.
    assert_eq!(c.run(".", &["mockup", "p/nothing", "--title", "x"]).2, 1);
    assert_eq!((c.run("p", &["map", "--title", "x"]).2, c.run("p", &["mockup", "a", "b"]).2, c.run("p", &["mockups", "x"]).2), (2, 2, 2));
    assert!(Path::new(&c.0.path().join("p/scene.xyz")).exists());
}

#[test]
fn where_it_asks_to_put_it_works() {
    let c = Case::new();
    let folder = c.0.path().join("p/.ai-orchestra/mockups/home");
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join("index.html"), "<!doctype html><title>Home</title>").unwrap();
    // From the project's root and from next to it, it is the same one, and of the project.
    for (from, path) in [("p", ".ai-orchestra/mockups/home"), ("p/.ai-orchestra/mockups", "home")] {
        let (out, err, code) = c.run(from, &["mockup", path]);
        assert!(code == 0 && out.contains("in `.ai-orchestra/mockups/home/index.html`"), "{out}{err}");
    }
    let data = c.json(&["mockups", "--json"]);
    assert_eq!((data["mockups"].as_array().unwrap().len(), data["mockups"][0]["can_be_shown"].as_bool()), (1, Some(true)));
}

#[test]
fn from_another_folder_it_says_where_to_move_it_and_keeps_its_place() {
    let c = Case::new();
    assert!(!c.run("p", &["mockup", "drafts/home"]).0.contains("Move it there"), "this project has no folder for them");
    let c = Case::new();
    let place = c.0.path().join("p/.ai-orchestra/mockups");
    std::fs::create_dir_all(&place).unwrap();
    let (out, _, code) = c.run("p", &["mockup", "drafts/home"]);
    assert!(code == 0 && out.contains("go in `.ai-orchestra/mockups/home`. Move it there"), "{out}");
    std::fs::rename(c.0.path().join("p/drafts/home"), place.join("home")).unwrap();
    let (out, _, _) = c.run("p", &["mockup", ".ai-orchestra/mockups/home"]);
    assert!(out.starts_with("Delivered again") && !out.contains("Move it there"), "{out}");
    assert_eq!(c.json(&["mockups", "--json"])["mockups"].as_array().unwrap().len(), 1);
}
