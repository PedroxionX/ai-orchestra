//! `.ai-orchestra/` up to date with Git, as the UI asks for it. Turned off, Git isn't run.

use crate::{Context, Reply, text};
use app_core::model::Error;
use app_core::sync::{self as git, Cleaned, SyncList, SyncMode, SyncPlan, SyncSettings, SyncStatus, SyncText};
use serde::Serialize;
use std::path::PathBuf;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SyncTrouble {
    Offline,
    NoAccess,
    /// It can read, but not upload.
    NoPush,
    Other,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SyncProblem {
    pub kind: SyncTrouble,
    pub text: String,
}

/// How it is after what was asked. If that failed, it still says how everything is.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SyncView {
    pub settings: SyncSettings,
    /// It was turned on some time, so there is nothing to explain.
    pub known: bool,
    /// `None` while it is off, or if it can't be known.
    pub status: Option<SyncStatus>,
    pub problem: Option<SyncProblem>,
}

fn problem(e: &Error) -> SyncProblem {
    let kind = match e {
        Error::Offline => SyncTrouble::Offline,
        Error::NoAccess { push: true } => SyncTrouble::NoPush,
        Error::NoAccess { push: false } => SyncTrouble::NoAccess,
        _ => SyncTrouble::Other,
    };
    SyncProblem { kind, text: e.to_string() }
}

/// What is needed to ask for anything. Nothing stays locked: the network may take long.
struct Asked {
    root: PathBuf,
    not_secrets: Vec<String>,
    settings: SyncSettings,
    known: bool,
}

impl Asked {
    fn of(app: &Context) -> Reply<Self> {
        let root = app.project()?.root().to_path_buf();
        let p = app.personal();
        let saved = p.sync(&root);
        Ok(Self { not_secrets: p.state.not_secrets.clone(), settings: saved.unwrap_or_default(), known: saved.is_some(), root })
    }

    fn view(self, action: impl FnOnce(&Self) -> Result<SyncStatus, Error>) -> SyncView {
        let (status, problem) = match self.settings.on.then(|| action(&self)) {
            None => (None, None),
            Some(Ok(s)) => (Some(s), None),
            Some(Err(e)) => (git::status(&self.root, &self.not_secrets).ok(), Some(problem(&e))),
        };
        SyncView { settings: self.settings, known: self.known, status, problem }
    }

    fn push(&self) -> Result<SyncStatus, Error> {
        git::push(&self.root, &self.not_secrets, self.settings.pull != SyncMode::Never)
    }
}

fn save(app: &Context, settings: SyncSettings) -> Reply<()> {
    let root = app.project()?.root().to_path_buf();
    let mut p = app.personal();
    p.set_sync(&root, settings);
    p.save().map_err(text)
}

pub fn sync(app: &Context) -> Reply<SyncView> {
    Ok(Asked::of(app)?.view(|a| git::status(&a.root, &a.not_secrets)))
}

/// What would happen when turning it on. It doesn't connect.
pub fn sync_plan(app: &Context) -> Reply<SyncPlan> {
    let a = Asked::of(app)?;
    git::plan(&a.root, &a.not_secrets).map_err(text)
}

/// A person saw what it does and accepted. It stays on although it can't be uploaded now.
pub fn sync_on(app: &Context, pull: SyncMode, push: SyncMode) -> Reply<SyncView> {
    let a = Asked::of(app)?;
    let connect = (pull, push) != (SyncMode::Never, SyncMode::Never);
    git::turn_on(&a.root, &a.not_secrets, connect).map_err(text)?;
    save(app, SyncSettings { on: true, pull, push })?;
    Ok(Asked::of(app)?.view(|a| if push == SyncMode::Never { git::status(&a.root, &a.not_secrets) } else { a.push() }))
}

pub fn sync_off(app: &Context) -> Reply<SyncView> {
    save(app, SyncSettings { on: false, ..Asked::of(app)?.settings })?;
    sync(app)
}

pub fn sync_set(app: &Context, pull: SyncMode, push: SyncMode) -> Reply<SyncView> {
    save(app, SyncSettings { on: Asked::of(app)?.settings.on, pull, push })?;
    sync(app)
}

/// Looks for what is new and, only if the person chose it so, brings it.
pub fn sync_check(app: &Context) -> Reply<SyncView> {
    Ok(Asked::of(app)?.view(|a| {
        let s = git::check(&a.root, &a.not_secrets)?;
        let brings = a.settings.pull == SyncMode::Auto && !s.incoming.is_empty() && s.conflicts.is_empty() && s.paused.is_none();
        if brings { git::pull(&a.root, &a.not_secrets) } else { Ok(s) }
    }))
}

pub fn sync_pull(app: &Context) -> Reply<SyncView> {
    Ok(Asked::of(app)?.view(|a| git::pull(&a.root, &a.not_secrets)))
}

pub fn sync_push(app: &Context) -> Reply<SyncView> {
    Ok(Asked::of(app)?.view(Asked::push))
}

pub fn sync_seen(app: &Context) -> Reply<SyncView> {
    Ok(Asked::of(app)?.view(|a| git::seen(&a.root, &a.not_secrets)))
}

pub fn sync_text(app: &Context, list: SyncList, path: String) -> Reply<SyncText> {
    let a = Asked::of(app)?;
    must_be_on(&a)?;
    git::text(&a.root, &a.not_secrets, list, &path).map_err(text)
}

/// Takes the folder out of those branches, with a commit in each.
pub fn sync_clean(app: &Context, branches: Vec<String>) -> Reply<Vec<Cleaned>> {
    let a = Asked::of(app)?;
    must_be_on(&a)?;
    git::clean(&a.root, &branches, &a.not_secrets).map_err(text)
}

/// The person says that those lines aren't a password.
pub fn sync_allow(app: &Context, fingerprints: Vec<String>) -> Reply<SyncView> {
    {
        let mut p = app.personal();
        p.state.not_secrets.extend(fingerprints);
        p.save().map_err(text)?;
    }
    sync(app)
}

fn must_be_on(a: &Asked) -> Reply<()> {
    if a.settings.on { Ok(()) } else { Err("Git está apagado en este proyecto.".into()) }
}

#[cfg(test)]
mod tests {
    use crate::App;
    use serde_json::{Value, json};
    use std::path::Path;
    use std::process::Command;
    use std::sync::Arc;

    fn git(dir: &Path, args: &[&str]) {
        assert!(Command::new("git").args(args).current_dir(dir).status().unwrap().success(), "{args:?}");
    }

    fn write(path: &Path, text: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    struct Computer {
        app: App,
        root: std::path::PathBuf,
    }

    impl Computer {
        fn new(base: &Path, name: &str) -> Self {
            let root = base.join(name).canonicalize().unwrap();
            git(&root, &["config", "user.name", name]);
            git(&root, &["config", "user.email", "prueba@example.com"]);
            Self { app: App::new(base.join(format!("datos-{name}")), true, Arc::new(|_| {})), root }
        }

        fn ask(&self, name: &str, args: Value) -> Value {
            let answer = self.app.call(Some(&self.root), name, args).unwrap_or_else(|e| panic!("{name}: {e}"));
            serde_json::from_str(&answer).unwrap()
        }
    }

    #[test]
    fn only_what_a_person_chose_happens_by_itself() {
        let d = tempfile::tempdir().unwrap();
        git(d.path(), &["init", "-q", "--bare", "-b", "main", "online.git"]);
        git(d.path(), &["init", "-q", "-b", "main", "ana"]);
        let ana = Computer::new(d.path(), "ana");
        write(&ana.root.join("a.txt"), "a\n");
        git(&ana.root, &["add", "."]);
        git(&ana.root, &["commit", "-qm", "x"]);
        git(&ana.root, &["remote", "add", "origin", "../online.git"]);
        git(&ana.root, &["push", "-q", "-u", "origin", "main"]);
        write(&ana.root.join(".ai-orchestra/INDICE.md"), "uno\n");

        // Off, it isn't touched, and it says nothing of what it doesn't know.
        let v = ana.ask("sync", json!({}));
        assert_eq!((&v["known"], &v["settings"]["on"], &v["status"]), (&json!(false), &json!(false), &Value::Null));
        assert!(ana.app.call(Some(&ana.root), "sync_text", json!({ "list": "outgoing", "path": "INDICE.md" })).is_err());
        assert_eq!(ana.ask("sync_push", json!({}))["status"], Value::Null);
        assert!(!ana.root.join(".git/ai-orchestra").exists());

        assert_eq!(ana.ask("sync_plan", json!({}))["files"], json!(["INDICE.md"]));
        let v = ana.ask("sync_on", json!({ "pull": "button", "push": "button" }));
        assert!(v["problem"].is_null() && v["status"]["outgoing"] == json!([]), "{v}");

        git(d.path(), &["clone", "-q", "online.git", "beto"]);
        let beto = Computer::new(d.path(), "beto");
        beto.ask("sync_on", json!({ "pull": "auto", "push": "button" }));
        write(&beto.root.join(".ai-orchestra/INDICE.md"), "uno\ndos\n");
        assert_eq!(beto.ask("sync", json!({}))["status"]["outgoing"][0]["path"], "INDICE.md");
        beto.ask("sync_push", json!({}));

        // With a button it only tells.
        let v = ana.ask("sync_check", json!({}));
        assert_eq!((&v["status"]["incoming"][0]["author"], &v["status"]["arrived"]), (&json!("beto"), &json!([])));
        let t = ana.ask("sync_text", json!({ "list": "incoming", "path": "INDICE.md" }));
        assert!(t["before"][0]["text"] == "uno\n" && t["after"].to_string().contains("dos"), "{t}");
        assert!(ana.app.call(Some(&ana.root), "sync_text", json!({ "list": "incoming", "path": "../a.txt" })).is_err());
        assert_eq!(std::fs::read_to_string(ana.root.join(".ai-orchestra/INDICE.md")).unwrap(), "uno\n");

        // By itself, it brings it and keeps it marked until it is seen.
        ana.ask("sync_set", json!({ "pull": "auto", "push": "button" }));
        let v = ana.ask("sync_check", json!({}));
        assert_eq!((&v["status"]["incoming"], &v["status"]["arrived"][0]["path"]), (&json!([]), &json!("INDICE.md")));
        assert_eq!(std::fs::read_to_string(ana.root.join(".ai-orchestra/INDICE.md")).unwrap(), "uno\ndos\n");
        assert!(ana.ask("sync_text", json!({ "list": "arrived", "path": "INDICE.md" }))["after"].to_string().contains("dos"));
        assert_eq!(ana.ask("sync_seen", json!({}))["status"]["arrived"], json!([]));

        // Never bringing, it doesn't upload over what it hasn't seen.
        beto.ask("sync_check", json!({}));
        write(&beto.root.join(".ai-orchestra/dos.md"), "x\n");
        beto.ask("sync_push", json!({}));
        write(&ana.root.join(".ai-orchestra/tres.md"), "x\n");
        ana.ask("sync_set", json!({ "pull": "never", "push": "button" }));
        let v = ana.ask("sync_push", json!({}));
        assert_eq!(v["problem"]["kind"], "other", "{v}");
        assert!(!ana.root.join(".ai-orchestra/dos.md").exists());

        // Without the online one, it still says how everything is here.
        std::fs::rename(d.path().join("online.git"), d.path().join("lejos.git")).unwrap();
        let v = ana.ask("sync_check", json!({}));
        assert!(v["problem"]["kind"] == "no_access" && v["status"]["outgoing"][0]["path"] == "tres.md", "{v}");

        let v = ana.ask("sync_off", json!({}));
        assert_eq!(
            (&v["known"], &v["settings"], &v["status"]),
            (&json!(true), &json!({ "on": false, "pull": "never", "push": "button" }), &Value::Null)
        );
        assert!(ana.root.join(".ai-orchestra/tres.md").is_file());
    }
}
