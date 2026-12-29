//! `ai-orchestra run`, with a window that isn't one: it only answers. Nothing runs here.
#![cfg(unix)]

use app_core::Project;
use app_core::scripts::door::Door;
use app_core::scripts::{AgentText, Outcome, Refusal, Told, allow_agents, review, to_run};
use std::path::{Path, PathBuf};
use std::process::Command;

struct Place {
    _dir: tempfile::TempDir,
    data: PathBuf,
    root: PathBuf,
}

impl Place {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("p");
        std::fs::create_dir(&root).unwrap();
        for name in ["a.sh", "b.sh"] {
            std::fs::write(root.join(name), "echo no corre nunca aquí > salida\n").unwrap();
        }
        let root = root.canonicalize().unwrap();
        Self { data: dir.path().join("d"), root, _dir: dir }
    }

    fn personal(&self) -> PathBuf {
        app_core::places::personal(&self.data)
    }

    fn project(&self) -> Project {
        Project::open(&self.root).unwrap()
    }

    fn ask(&self, args: &[&str]) -> (String, String, i32) {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        let o = c.args(args).current_dir(&self.root).env("XDG_DATA_HOME", &self.data).env("HOME", &self.data).output().unwrap();
        assert!(!self.root.join("salida").exists(), "the command runs nothing");
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    }
}

fn read_it(p: &Project, personal: &Path, id: &str) {
    let seal = review(p, personal, id).unwrap().seal;
    to_run(p, personal, id, &seal, true).unwrap();
}

#[test]
fn it_says_why_it_does_not_run() {
    let w = Place::new();
    read_it(&w.project(), &w.personal(), "a.sh");
    let (out, err, code) = w.ask(&["run", "a.sh"]);
    assert!(out.is_empty() && code == 1 && err.starts_with("Nothing ran: a person hasn't let agents run scripts"), "{err}");
    assert!(!w.ask(&["scripts"]).0.contains("You can run it"));

    allow_agents(&w.project(), &w.personal(), true).unwrap();
    let listed = w.ask(&["scripts"]).0;
    assert!(listed.contains("You can run it: ai-orchestra run a.sh") && !listed.contains("run b.sh"), "{listed}");
    assert!(w.ask(&["run", "b.sh"]).1.contains("nobody has read `b.sh`"));
    assert!(w.ask(&["run", "no.sh"]).1.contains("there is no script `no.sh`"));
    let (out, err, code) = w.ask(&["run", "a.sh"]);
    assert!(out.is_empty() && code == 1 && err.contains("AI Orchestra has to be open"), "{err}");
    assert_eq!(w.ask(&["run"]).2, 2);

    let _door = Door::open(&w.personal(), |_, tell| tell(Told::Refused(Refusal::NotOpen))).unwrap();
    assert!(w.ask(&["run", "a.sh"]).1.contains("not with this project"));
}

#[test]
fn it_gives_what_the_script_wrote_and_how_it_ended() {
    let w = Place::new();
    read_it(&w.project(), &w.personal(), "a.sh");
    allow_agents(&w.project(), &w.personal(), true).unwrap();
    let root = w.root.clone();
    let _door = Door::open(&w.personal(), move |asked, tell| {
        assert_eq!((asked.project, asked.id.as_str()), (root.clone(), "a.sh"));
        tell(Told::Started);
        tell(Told::Waits);
        let text = AgentText { text: "uno\ndos".into(), covered: 1, left_out: 3 };
        tell(Told::Wrote { how: Outcome::Failed { code: 4, signal: None }, text, runs: 1 });
    })
    .unwrap();
    let (out, err, code) = w.ask(&["run", "a.sh"]);
    assert_eq!(code, 1);
    assert_eq!(
        out,
        "[3 lines of the beginning are missing]\nuno\ndos\n\nIt failed with code 4. 1 of those lines are covered: they look like a \
         secret. How the tests came out is in `ai-orchestra tests`.\n"
    );
    assert_eq!(err, "It is running in the window.\nIt asks for a password. Only a person can write it, in the window.\n");
    let data: serde_json::Value = serde_json::from_str(&w.ask(&["run", "a.sh", "--json"]).0).unwrap();
    assert_eq!((&data["text"], &data["outcome"]["code"]), (&"uno\ndos".into(), &4.into()));
}
