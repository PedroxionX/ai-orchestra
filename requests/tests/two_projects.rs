//! Two projects open at once, with the same files, so that nothing but their folder tells them apart. Whatever is
//! saved in one never reaches the other.

use app_requests::App;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tempfile::TempDir;

struct Both {
    app: App,
    one: PathBuf,
    two: PathBuf,
    _dir: TempDir,
}

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap().flatten() {
        let to = to.join(e.file_name());
        if e.file_type().unwrap().is_dir() { copy(&e.path(), &to) } else { std::fs::write(to, std::fs::read(e.path()).unwrap()).unwrap() }
    }
}

/// `two` is the one opened last.
fn both() -> Both {
    let dir = tempfile::tempdir().unwrap();
    let sample: PathBuf = [env!("CARGO_MANIFEST_DIR"), "..", "examples", "taller-ronda"].iter().collect();
    let [one, two] = ["one", "two"].map(|parent| {
        let root = dir.path().join(parent).join("taller-ronda");
        copy(&sample, &root);
        std::fs::write(
            root.join("BITACORA.md"),
            "| N.º | Fecha | Qué pidió | Qué se hizo |\n|---|---|---|---|\n| 1 | 2026-12-20 | Nada | Nada |\n",
        )
        .unwrap();
        root.canonicalize().unwrap()
    });
    let app = App::new(dir.path().join("data"), true, Arc::new(|_| {}));
    let both = Both { app, one, two, _dir: dir };
    for root in [&both.one, &both.two] {
        both.ask(None, "open", json!({ "path": root }));
    }
    both
}

fn files(root: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let (mut all, mut folders) = (BTreeMap::new(), vec![root.to_path_buf()]);
    while let Some(folder) = folders.pop() {
        for path in std::fs::read_dir(folder).unwrap().flatten().map(|e| e.path()) {
            if path.is_dir() {
                folders.push(path);
            } else {
                all.insert(path.strip_prefix(root).unwrap().into(), std::fs::read(&path).unwrap());
            }
        }
    }
    all
}

impl Both {
    fn ask(&self, project: Option<&Path>, name: &str, args: Value) -> Value {
        let answer = self.app.call(project, name, args).unwrap_or_else(|e| panic!("{name}: {e}"));
        serde_json::from_str(&answer).unwrap()
    }

    /// What is known of a project, also what is kept apart from it.
    fn state(&self, root: &Path) -> (BTreeMap<PathBuf, Vec<u8>>, Vec<Value>) {
        let asked = ["notebook", "comments", "proposals", "project_index", "logbook"].map(|name| self.ask(Some(root), name, json!({})));
        let canvas = self.ask(None, "open", json!({ "path": root }))["canvas"].take();
        (files(root), asked.into_iter().chain([canvas]).collect())
    }
}

/// Everything that a person can save in a project, one thing after another.
fn save_everything(b: &Both, root: &Path, mark: &str, mut after: impl FnMut(&str)) {
    let ask = |name: &str, args: Value| b.ask(Some(root), name, args);

    ask("approve_notebook", json!({}));
    after("approve_notebook");

    let name = ask("create_prompt", json!({ "origin": "project", "title": "Cambio", "command": null, "body": mark }));
    after("create_prompt");
    let doc = ask("read_prompt", json!({ "origin": "project", "name": name }));
    assert_eq!(doc["body"].as_str().unwrap().trim(), mark);
    let body = format!("{mark}, otra vez");
    let saved = ask("save_prompt", json!({ "origin": "project", "name": name, "title": "Cambio", "body": body, "expected": doc["hash"] }));
    assert!(saved.to_string().contains("saved"), "{saved}");
    after("save_prompt");

    ask("create_piece", json!({ "origin": "project", "name": "regla", "description": "Una regla", "purpose": "rule", "content": mark }));
    after("create_piece");
    let piece = ask("read_piece", json!({ "origin": "project", "name": "regla" }));
    let content = format!("{}\n{mark}\n", piece["text"].as_str().unwrap());
    ask("save_piece", json!({ "origin": "project", "name": "regla", "content": content, "expected": piece["hash"] }));
    after("save_piece");

    ask("mark_used", json!({ "origin": "project", "name": name, "content": mark, "when": "2026-12-25-1000" }));
    after("mark_used");
    let shown = ask("notebook", json!({}));
    assert_eq!(shown["view"]["prompts"][0]["state"], "archived", "using it puts it away");
    let prompt = json!({ "origin": "project", "name": name });
    let text =
        |b: &Both| b.ask(Some(root), "preview_prompt", json!({ "command": null, "body": "Hola.", "prompt": prompt }))["text"].to_string();
    assert!(!text(b).contains("ai-orchestra archive"));
    ask("set_prompt_state", json!({ "origin": "project", "name": name, "state": "active" }));
    after("set_prompt_state");
    assert!(text(b).contains("ai-orchestra archive"));
    let change = json!({ "kind": "add", "prompt": { "origin": "project", "name": name }, "date": "2026-12-25", "done": mark });
    let plan = ask("plan_log", json!({ "change": change }));
    ask("save_log", json!({ "change": change, "seen": plan }));
    after("save_log");

    let read = ask("read", json!({ "path": "CLAUDE.md" }));
    let content = format!("{}\n{mark}\n", read["text"].as_str().unwrap());
    ask("save_document", json!({ "path": "CLAUDE.md", "content": content, "expected": read["hash"] }));
    after("save_document");

    ask("save_canvas", json!({ "canvas": { "open_folders": [mark], "moved": {} } }));
    after("save_canvas");

    let spec = "specs/001-registro-de-bicicletas/spec.md";
    let first = ask("read", json!({ "path": spec }))["text"].as_str().unwrap().lines().next().unwrap().to_string();
    ask("add_comment", json!({ "asked": { "path": spec, "line": 1, "quote": first, "text": mark } }));
    after("add_comment");

    let plan = ask("preparation", json!({}));
    assert!(!plan["files"].as_array().unwrap().is_empty(), "{plan}");
    ask("accept_preparation", json!({ "seen": plan["files"] }));
    after("accept_preparation");
    // The watcher finds out a moment later; opening it again reads it now.
    b.ask(None, "open", json!({ "path": root }));
    let index = ask("project_index", json!({}));
    let mut zones = index["zones"].clone();
    zones.as_array_mut().unwrap().push(json!({ "task": mark, "enter": "servicio", "read": [], "test": "", "limit": "", "extra": "", "raw": "", "detected": false, "from_agent": false }));
    let saved = ask("save_index", json!({ "zones": zones, "expected": index["hash"] }));
    assert!(saved.to_string().contains("saved"), "{saved}");
    after("save_index");
}

#[test]
fn what_is_saved_in_one_never_reaches_the_other() {
    let b = both();
    let other = b.state(&b.two);
    let data = b.one.ancestors().nth(2).unwrap().join("data");
    // In the project or in the user's folder: nothing is there until something is saved.
    let kept = || (files(&b.one), if data.exists() { files(&data) } else { BTreeMap::new() });
    let mut mine = kept();
    let mut saved = 0;
    save_everything(&b, &b.one, "Solo en el primero", |what| {
        let now = kept();
        assert!(now != mine, "{what} saved nothing");
        assert!(files(&b.two) == other.0, "{what} reached the other project");
        (mine, saved) = (now, saved + 1);
    });
    assert_eq!(saved, 13);
    // Neither what is kept apart from it.
    assert!(b.state(&b.two) == other);
}

#[test]
fn at_the_same_time_each_one_keeps_its_own() {
    let b = both();
    std::thread::scope(|t| {
        for (root, mark) in [(&b.one, "Solo en el primero"), (&b.two, "Solo en el segundo")] {
            let b = &b;
            t.spawn(move || save_everything(b, root, mark, |_| {}));
        }
    });
    for (root, mark, not) in [(&b.one, "Solo en el primero", "Solo en el segundo"), (&b.two, "Solo en el segundo", "Solo en el primero")] {
        let (files, asked) = b.state(root);
        let all: String =
            files.values().map(|b| String::from_utf8_lossy(b).into_owned()).chain(asked.iter().map(Value::to_string)).collect();
        assert!(all.contains(mark) && !all.contains(not), "{}", root.display());
        assert_eq!(asked[1].as_array().unwrap().len(), 1, "its comment");
        assert_eq!(asked[5]["open_folders"], json!([mark]));
    }
}

#[test]
fn something_saved_after_closing_still_goes_to_its_own() {
    let b = both();
    let other = files(&b.two);
    b.ask(Some(&b.one), "close", json!({}));
    b.ask(Some(&b.one), "approve_notebook", json!({}));
    b.ask(Some(&b.one), "create_prompt", json!({ "origin": "project", "title": "Tarde", "command": null, "body": "Tarde" }));
    assert!(files(&b.one).keys().any(|p| p.ends_with("tarde.md")));
    assert!(files(&b.two) == other);
}

#[test]
fn without_a_project_nothing_is_guessed() {
    let b = both();
    let e = b.app.call(None, "read", json!({ "path": "CLAUDE.md" })).unwrap_err();
    assert_eq!(e, "No hay ningún proyecto abierto.");
}

#[test]
fn dropped_files_are_compared_with_their_project() {
    let b = both();
    std::fs::write(b.one.join("only.md"), "Solo aquí\n").unwrap();
    b.ask(None, "open", json!({ "path": b.one }));
    let given = [b.one.join("only.md"), b.one.join("missing.md")];
    let paths = |root: &Path| {
        let all = b.app.dropped(root, &given).unwrap();
        assert_eq!((all.files.len(), all.problems.len()), (1, 1));
        all.files[0].paths.clone()
    };
    assert_eq!((paths(&b.one), paths(&b.two)), (vec!["only.md".to_string()], vec![]));
}
