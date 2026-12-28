//! `.ai-orchestra/` in its own branch, against real repositories made for each test.
mod common;
use app_core::Project;
use app_core::model::Error;
use app_core::notebook::Notebooks;
use app_core::notebook::showcase::{self, MockupNote, NewMockup};
use app_core::scripts::{self, ScriptNote};
use app_core::sync::{self, SyncAction, SyncList, SyncStatus};
use app_core::work::{self, NewCard, WorkEdit, WorkKind, WorkMove, WorkSpot, WorkText, WorkTo};
use common::*;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const PROMPT: &str = ".ai-orchestra/cuaderno/prompts/uno.md";

fn try_git(dir: &Path, args: &[&str]) -> Result<String, String> {
    let o = Command::new("git").args(args).current_dir(dir).env("LC_ALL", "C").output().unwrap();
    let text = |b: &[u8]| String::from_utf8_lossy(b).trim_end().to_string();
    if o.status.success() { Ok(text(&o.stdout)) } else { Err(text(&o.stderr)) }
}

fn git(dir: &Path, args: &[&str]) -> String {
    try_git(dir, args).unwrap_or_else(|e| panic!("git {args:?}: {e}"))
}

fn who(dir: &Path, name: &str) {
    git(dir, &["config", "user.name", name]);
    git(dir, &["config", "user.email", "prueba@example.com"]);
    git(dir, &["config", "commit.gpgsign", "false"]);
}

/// An online repository and a computer, with the folder still in `main` and in `vieja`.
struct World {
    d: tempfile::TempDir,
    ana: PathBuf,
}

impl World {
    fn new() -> Self {
        let d = tempfile::tempdir().unwrap();
        git(d.path(), &["init", "-q", "--bare", "-b", "main", "online.git"]);
        git(d.path(), &["init", "-q", "-b", "main", "ana"]);
        let ana = d.path().join("ana").canonicalize().unwrap();
        who(&ana, "Ana");
        write_files(
            &ana,
            &[
                ("src/a.txt", "código\n"),
                (PROMPT, "uno\ndos\ntres\ncuatro\ncinco\n"),
                (".ai-orchestra/INDICE.md", "# Índice\n"),
                (".ai-orchestra/cuaderno/.gitignore", "propuestas/\nusados/\nvitrina/\n"),
            ],
        );
        git(&ana, &["add", "."]);
        git(&ana, &["commit", "-qm", "inicio"]);
        git(&ana, &["branch", "vieja"]);
        git(&ana, &["remote", "add", "origin", "../online.git"]);
        git(&ana, &["push", "-q", "-u", "origin", "main"]);
        Self { d, ana }
    }

    /// Turned on, uploaded and out of every branch.
    fn ready() -> Self {
        let w = Self::new();
        sync::turn_on(&w.ana, &[], true).unwrap();
        sync::push(&w.ana, &[], true).unwrap();
        let done = sync::clean(&w.ana, &["main".into(), "vieja".into()], &[]).unwrap();
        assert!(done.len() == 2 && done.iter().all(|c| c.problem.is_none()), "{done:?}");
        git(&w.ana, &["push", "-q", "origin", "main"]);
        w
    }

    fn another(&self, name: &str) -> PathBuf {
        git(self.d.path(), &["clone", "-q", "online.git", name]);
        let path = self.d.path().join(name).canonicalize().unwrap();
        who(&path, name);
        path
    }

    fn online(&self) -> Vec<String> {
        let list = git(&self.d.path().join("online.git"), &["ls-tree", "-r", "--name-only", sync::BRANCH]);
        list.lines().map(String::from).collect()
    }
}

fn paths(list: &[sync::SyncChange]) -> Vec<&str> {
    list.iter().map(|c| c.path.as_str()).collect()
}

fn same(s: &SyncStatus) -> bool {
    s.incoming.is_empty() && s.outgoing.is_empty() && s.conflicts.is_empty()
}

fn only_files(root: &Path) -> Vec<(String, Vec<u8>, std::time::SystemTime)> {
    contents(root).into_iter().filter(|(p, _)| p != ".git").map(|(p, (b, t))| (p, b, t)).collect()
}

fn said(e: Error) -> String {
    e.to_string()
}

#[test]
fn turning_it_on_moves_no_file_and_uploads_only_the_folder() {
    let w = World::new();
    write_files(
        &w.ana,
        &[
            (".ai-orchestra/cuaderno/propuestas/a/archivo.md", "x"),
            (".ai-orchestra/cuaderno/vitrina/a.toml", "x"),
            (".ai-orchestra/cuaderno/usados/a.md", "x"),
            (".ai-orchestra/cuaderno/vitrina/a/2.nueva/index.html", "x"),
            (".ai-orchestra/pruebas/a.toml", "x"),
            (".ai-orchestra/pruebas/huella-e3b0c44298fc.json", "{}"),
            (".ai-orchestra/borradores/a.md", "x"),
            (".ai-orchestra/arquitectura.toml", "formato = 1\n"),
            (".ai-orchestra/mockups/inicio/index.html", "<p>x"),
            (".ai-orchestra/.env", "CLAVE=1"),
            ("src/a.txt", "sin guardar\n"),
            ("src/lista.txt", "lista\n"),
        ],
    );
    git(&w.ana, &["add", "src/lista.txt"]);
    let (files, state, head) =
        (only_files(&w.ana.join(".ai-orchestra")), git(&w.ana, &["status", "--porcelain", "src"]), git(&w.ana, &["rev-parse", "HEAD"]));

    let plan = sync::plan(&w.ana, &[]).unwrap();
    assert!(!plan.ready && !w.ana.join(".ai-orchestra/.git").exists());
    assert_eq!(plan.carried, ["main", "vieja"]);
    assert_eq!(plan.held.iter().map(|h| h.path.as_str()).collect::<Vec<_>>(), [".env"]);

    sync::turn_on(&w.ana, &[], true).unwrap();
    assert!(same(&sync::push(&w.ana, &[], true).unwrap()));

    assert_eq!(only_files(&w.ana.join(".ai-orchestra")), files);
    assert_eq!(git(&w.ana, &["status", "--porcelain", "src"]), state);
    assert_eq!(git(&w.ana, &["rev-parse", "HEAD"]), head);
    assert_eq!(git(&w.ana, &["branch", "--show-current"]), "main");
    // All of it, whatever its `.gitignore` says, but for what the app writes for itself.
    assert_eq!(
        w.online(),
        [
            "INDICE.md",
            "arquitectura.toml",
            "borradores/a.md",
            "cuaderno/.gitignore",
            "cuaderno/prompts/uno.md",
            "cuaderno/propuestas/a/archivo.md",
            "cuaderno/usados/a.md",
            "cuaderno/vitrina/a.toml",
            "mockups/inicio/index.html",
            "pruebas/a.toml",
        ]
    );
    assert_eq!(w.online(), plan.files);
    // The person's own branch wasn't uploaded.
    assert_eq!(git(&w.d.path().join("online.git"), &["rev-parse", "main"]), head);
}

#[test]
fn cleaning_the_branches_keeps_the_files_and_what_was_ready_to_commit() {
    let w = World::new();
    write_files(&w.ana, &[("src/lista.txt", "lista\n"), ("src/a.txt", "sin guardar\n")]);
    git(&w.ana, &["add", "src/lista.txt"]);
    sync::turn_on(&w.ana, &[], true).unwrap();
    let files = only_files(&w.ana.join(".ai-orchestra"));

    // Until then it isn't ignored: Git refuses instead of writing over it.
    assert!(!fs::read_to_string(w.ana.join(".git/info/exclude")).unwrap_or_default().contains(".ai-orchestra"));
    assert_eq!(sync::status(&w.ana, &[]).unwrap().paused.as_deref(), Some("main"));

    let done = sync::clean(&w.ana, &["main".into(), "vieja".into()], &[]).unwrap();
    assert!(done.iter().all(|c| c.problem.is_none()), "{done:?}");
    assert_eq!(only_files(&w.ana.join(".ai-orchestra")), files);
    assert_eq!(git(&w.ana, &["status", "--porcelain"]), " M src/a.txt\nA  src/lista.txt");
    for b in ["main", "vieja"] {
        assert_eq!(git(&w.ana, &["ls-tree", "-r", "--name-only", b]), "src/a.txt");
    }
    let s = sync::status(&w.ana, &[]).unwrap();
    assert!(s.paused.is_none() && s.carried.is_empty());
}

#[test]
fn the_folder_is_the_same_in_every_branch() {
    let w = World::ready();
    fs::write(w.ana.join(PROMPT), "cambiado\n").unwrap();
    git(&w.ana, &["switch", "-q", "vieja"]);
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "cambiado\n");
    git(&w.ana, &["clean", "-fdxq"]);
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "cambiado\n");
    assert_eq!(git(&w.ana, &["status", "--porcelain"]), "");
    // The app still reads it, even though Git ignores it.
    let p = Project::open(&w.ana).unwrap();
    assert!(p.files.contains_key(PROMPT) && p.files.contains_key("src/a.txt"));
    assert!(!p.files.keys().any(|f| f.contains(".git/") || f.ends_with("/.git")));
}

#[test]
fn a_branch_with_an_old_copy_never_wins_over_what_was_saved() {
    let w = World::new();
    git(&w.ana, &["switch", "-q", "vieja"]);
    fs::write(w.ana.join(PROMPT), "muy viejo\n").unwrap();
    git(&w.ana, &["commit", "-qam", "viejo"]);
    git(&w.ana, &["switch", "-q", "main"]);
    sync::turn_on(&w.ana, &[], true).unwrap();
    sync::clean(&w.ana, &["main".into()], &[]).unwrap();
    fs::write(w.ana.join(PROMPT), "lo nuevo\n").unwrap();
    sync::status(&w.ana, &[]).unwrap();

    assert!(try_git(&w.ana, &["switch", "-q", "vieja"]).is_err(), "Git tiene que negarse");
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "lo nuevo\n");

    // By force it does go, and on the way back the files of that branch are gone.
    git(&w.ana, &["switch", "-q", "-f", "vieja"]);
    assert_eq!(sync::status(&w.ana, &[]).unwrap().paused.as_deref(), Some("vieja"));
    git(&w.ana, &["switch", "-q", "main"]);
    let s = sync::status(&w.ana, &[]).unwrap();
    assert!(s.paused.is_none());
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "lo nuevo\n");
    assert!(!s.outgoing.iter().any(|c| c.action == SyncAction::Removed), "{:?}", s.outgoing);
}

#[test]
fn passing_through_a_branch_that_came_from_online_gives_the_folder_back() {
    let w = World::new();
    git(&w.ana, &["push", "-q", "origin", "vieja:lejana"]);
    sync::turn_on(&w.ana, &[], true).unwrap();
    sync::clean(&w.ana, &["main".into(), "vieja".into()], &[]).unwrap();
    fs::write(w.ana.join(PROMPT), "lo nuevo\n").unwrap();
    sync::status(&w.ana, &[]).unwrap();
    git(&w.ana, &["fetch", "-q"]);

    // It is ignored by now, so Git puts the copy of that branch over it.
    git(&w.ana, &["switch", "-q", "lejana"]);
    assert_eq!(sync::status(&w.ana, &[]).unwrap().paused.as_deref(), Some("lejana"));
    assert!(sync::push(&w.ana, &[], true).is_ok_and(|s| s.outgoing.is_empty()) && w.online().len() == 3);
    git(&w.ana, &["switch", "-q", "main"]);
    sync::status(&w.ana, &[]).unwrap();
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "lo nuevo\n");
    let there = format!("{}:cuaderno/prompts/uno.md", sync::BRANCH);
    assert_eq!(git(&w.d.path().join("online.git"), &["show", &there]), "lo nuevo");
}

#[test]
fn a_file_that_a_person_deletes_stays_deleted() {
    let w = World::ready();
    fs::remove_file(w.ana.join(PROMPT)).unwrap();
    let s = sync::push(&w.ana, &[], true).unwrap();
    assert!(same(&s) && !w.ana.join(PROMPT).exists());
    assert_eq!(w.online(), ["INDICE.md", "cuaderno/.gitignore"]);
}

#[test]
fn two_computers_exchange_what_changed() {
    let w = World::ready();
    let beto = w.another("Beto");
    assert!(!beto.join(".ai-orchestra").exists());
    sync::turn_on(&beto, &[], true).unwrap();
    assert_eq!(fs::read_to_string(beto.join(PROMPT)).unwrap(), fs::read_to_string(w.ana.join(PROMPT)).unwrap());

    // Each one in another line of the same file, and one more.
    fs::write(beto.join(PROMPT), "UNO\ndos\ntres\ncuatro\ncinco\n").unwrap();
    write_files(&beto, &[(".ai-orchestra/cuaderno/piezas/nueva.md", "pieza\n")]);
    assert!(same(&sync::push(&beto, &[], true).unwrap()));
    fs::write(w.ana.join(PROMPT), "uno\ndos\ntres\ncuatro\nCINCO\n").unwrap();
    fs::write(w.ana.join("src/a.txt"), "sin guardar\n").unwrap();

    assert!(sync::status(&w.ana, &[]).unwrap().incoming.is_empty(), "no se conecta solo");
    let s = sync::check(&w.ana, &[]).unwrap();
    assert_eq!(paths(&s.incoming), ["cuaderno/piezas/nueva.md", "cuaderno/prompts/uno.md"]);
    assert_eq!(paths(&s.outgoing), ["cuaderno/prompts/uno.md"]);
    assert!(s.incoming.iter().all(|c| c.author.as_deref() == Some("Beto") && c.at.is_some()), "{:?}", s.incoming);
    assert!(!w.ana.join(".ai-orchestra/cuaderno/piezas/nueva.md").exists());

    let s = sync::pull(&w.ana, &[]).unwrap();
    assert!(s.incoming.is_empty() && paths(&s.outgoing) == ["cuaderno/prompts/uno.md"]);
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "UNO\ndos\ntres\ncuatro\nCINCO\n");
    assert_eq!(git(&w.ana, &["status", "--porcelain"]), " M src/a.txt");

    sync::push(&w.ana, &[], true).unwrap();
    sync::check(&beto, &[]).unwrap();
    assert!(same(&sync::pull(&beto, &[]).unwrap()));
    assert_eq!(fs::read_to_string(beto.join(PROMPT)).unwrap(), "UNO\ndos\ntres\ncuatro\nCINCO\n");
}

/// What an agent delivers in one computer is seen in the other, with what a person said about it.
#[test]
fn a_mockup_is_seen_in_the_other_computer() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    let personal = w.d.path().join("personal");
    let deliver_it = |corrects, did: &[String]| {
        let project = Project::open(&w.ana).unwrap();
        let path = w.ana.join(".ai-orchestra/mockups/inicio");
        let new = NewMockup { path: &path, title: "Inicio", about: "", options: &[], with: &[], run: None, author: "A", corrects, did };
        showcase::deliver(&Notebooks::open(personal.clone(), Some(&w.ana)), &project, &new).unwrap().mockup
    };
    write_files(&w.ana, &[(".ai-orchestra/mockups/inicio/index.html", "<p>uno</p>")]);
    let first = deliver_it(None, &[]);
    showcase::set_notes(&first.place, 1, vec![MockupNote { text: "Más grande".into(), point: None, did: None }]).unwrap();
    write_files(&w.ana, &[(".ai-orchestra/mockups/inicio/index.html", "<p>dos</p>")]);
    deliver_it(Some(1), &["Listo".into()]);
    sync::push(&w.ana, &[], true).unwrap();

    sync::check(&beto, &[]).unwrap();
    assert!(same(&sync::pull(&beto, &[]).unwrap()));
    let seen = showcase::list(&w.d.path().join("otra"), &Project::open(&beto).unwrap());
    let [m] = &seen[..] else { panic!("{seen:?}") };
    assert!(m.title == "Inicio" && m.page.is_some() && m.versions.len() == 2 && m.versions.iter().all(|v| v.page.is_some()), "{m:?}");
    assert_eq!((m.versions[0].notes[0].text.as_str(), m.versions[0].notes[0].did.as_deref()), ("Más grande", Some("Listo")));
    let page = |n| String::from_utf8(showcase::serve(&m.place.at(n), ".ai-orchestra/mockups/inicio/index.html").unwrap().bytes).unwrap();
    assert!(page(1).contains("uno") && page(2).contains("dos"));

    // And back: what is said there is seen here.
    showcase::set_notes(&m.place, 2, vec![MockupNote { text: "Ya casi".into(), point: None, did: None }]).unwrap();
    sync::push(&beto, &[], true).unwrap();
    sync::check(&w.ana, &[]).unwrap();
    sync::pull(&w.ana, &[]).unwrap();
    assert_eq!(showcase::list(&personal, &Project::open(&w.ana).unwrap())[0].versions[1].notes[0].text, "Ya casi");
}

/// Something that Git ignores is still of a person: what comes never goes over it.
#[test]
fn what_comes_never_replaces_an_ignored_file_that_is_not_kept() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    let note = ".ai-orchestra/cuaderno/usados/a.md";
    write_files(&w.ana, &[(note, "de Ana\n")]);
    sync::push(&w.ana, &[], true).unwrap();
    // Held, so it isn't in any commit.
    write_files(&beto, &[(".ai-orchestra/cuaderno/usados/.gitignore", "*\n"), (note, "La contraseña: Taller2026\n")]);
    sync::check(&beto, &[]).unwrap();
    assert!(sync::pull(&beto, &[]).is_err());
    assert_eq!(fs::read_to_string(beto.join(note)).unwrap(), "La contraseña: Taller2026\n");
}

#[test]
fn a_clash_changes_nothing() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    fs::write(beto.join(PROMPT), "de Beto\n").unwrap();
    sync::push(&beto, &[], true).unwrap();
    fs::write(w.ana.join(PROMPT), "de Ana\n").unwrap();
    let online = git(&w.d.path().join("online.git"), &["rev-parse", sync::BRANCH]);

    assert_eq!(sync::check(&w.ana, &[]).unwrap().conflicts, ["cuaderno/prompts/uno.md"]);
    let files = only_files(&w.ana.join(".ai-orchestra"));
    assert!(said(sync::pull(&w.ana, &[]).unwrap_err()).contains("cuaderno/prompts/uno.md"));
    assert!(said(sync::push(&w.ana, &[], true).unwrap_err()).contains("cuaderno/prompts/uno.md"));
    assert_eq!(only_files(&w.ana.join(".ai-orchestra")), files);
    assert_eq!(git(&w.d.path().join("online.git"), &["rev-parse", sync::BRANCH]), online);
}

#[test]
fn another_computer_with_the_folder_of_an_old_branch_joins_without_clashes() {
    let w = World::new();
    // Beto has the folder as it was in `main`, and something of his own.
    let beto = w.another("Beto");
    write_files(&beto, &[(".ai-orchestra/cuaderno/prompts/beto.md", "mío\n")]);
    sync::turn_on(&w.ana, &[], true).unwrap();
    sync::push(&w.ana, &[], true).unwrap();
    fs::write(w.ana.join(PROMPT), "más nuevo\n").unwrap();
    // While her branch has its own copy, it says so instead of pretending that it was uploaded.
    assert!(said(sync::push(&w.ana, &[], true).unwrap_err()).contains("main"));
    sync::clean(&w.ana, &["main".into()], &[]).unwrap();
    assert!(same(&sync::push(&w.ana, &[], true).unwrap()));

    sync::turn_on(&beto, &[], true).unwrap();
    let s = sync::status(&beto, &[]).unwrap();
    assert!(s.conflicts.is_empty(), "{s:?}");
    assert_eq!(paths(&s.outgoing), ["cuaderno/prompts/beto.md"]);
    // The branch he is on still has its own copy.
    assert!(said(sync::pull(&beto, &[]).unwrap_err()).contains("main"));
    sync::clean(&beto, &["main".into()], &[]).unwrap();
    assert!(sync::pull(&beto, &[]).unwrap().incoming.is_empty());
    assert_eq!(fs::read_to_string(beto.join(PROMPT)).unwrap(), "más nuevo\n");
    assert_eq!(fs::read_to_string(beto.join(".ai-orchestra/cuaderno/prompts/beto.md")).unwrap(), "mío\n");
    sync::push(&beto, &[], true).unwrap();
    assert!(w.online().contains(&"cuaderno/prompts/beto.md".into()));
}

#[test]
fn what_is_saved_many_times_is_one_commit_until_it_is_uploaded() {
    let w = World::ready();
    let count = || git(&w.ana, &["rev-list", "--count", sync::BRANCH]);
    let before = count();
    for n in 0..4 {
        fs::write(w.ana.join(PROMPT), format!("versión {n}\n")).unwrap();
        sync::status(&w.ana, &[]).unwrap();
    }
    assert_eq!(count().parse::<u32>().unwrap(), before.parse::<u32>().unwrap() + 1);
    // Undone, there is nothing left to upload.
    fs::write(w.ana.join(PROMPT), "uno\ndos\ntres\ncuatro\ncinco\n").unwrap();
    assert!(same(&sync::status(&w.ana, &[]).unwrap()));
    assert_eq!(count(), before);

    fs::write(w.ana.join(PROMPT), "una\n").unwrap();
    sync::push(&w.ana, &[], true).unwrap();
    fs::write(w.ana.join(PROMPT), "otra\n").unwrap();
    sync::push(&w.ana, &[], true).unwrap();
    assert_eq!(count().parse::<u32>().unwrap(), before.parse::<u32>().unwrap() + 2);
}

#[test]
fn a_line_that_looks_like_a_password_stays_here_until_a_person_says_it_is_not() {
    let w = World::ready();
    let text = "La contraseña: Taller2026\n";
    fs::write(w.ana.join(PROMPT), text).unwrap();
    write_files(&w.ana, &[(".ai-orchestra/cuaderno/prompts/otro.md", "bien\n")]);
    let s = sync::push(&w.ana, &[], true).unwrap();
    let [held] = &s.held[..] else { panic!("{:?}", s.held) };
    assert_eq!((held.path.as_str(), held.line), ("cuaderno/prompts/uno.md", Some(1)));
    assert!(!held.why.contains("Taller2026"));
    let online = w.d.path().join("online.git");
    let there = format!("{}:cuaderno/prompts/uno.md", sync::BRANCH);
    assert!(git(&online, &["show", &there]).starts_with("uno"), "sigue la versión de antes");
    assert!(w.online().contains(&"cuaderno/prompts/otro.md".into()));

    let fine = [held.fingerprint.clone().unwrap()];
    assert!(sync::push(&w.ana, &fine, true).unwrap().held.is_empty());
    assert_eq!(git(&online, &["show", &there]), text.trim_end());
}

#[test]
fn a_commit_made_by_hand_does_not_upload_a_secret() {
    let w = World::ready();
    let folder = w.ana.join(".ai-orchestra");
    fs::write(folder.join("nota.md"), "password = abc12345\n").unwrap();
    git(&folder, &["add", "nota.md"]);
    git(&folder, &["commit", "-qm", "a mano"]);
    // Also if a later one takes it out: it would still be in the history.
    fs::remove_file(folder.join("nota.md")).unwrap();
    git(&folder, &["commit", "-qam", "lo quito"]);
    let e = said(sync::push(&w.ana, &[], true).unwrap_err());
    assert!(e.contains("nota.md") && !e.contains("abc12345"), "{e}");
    assert!(!w.online().contains(&"nota.md".into()));
}

#[test]
fn the_other_worktrees_get_the_same_folder() {
    let w = World::ready();
    git(&w.ana, &["worktree", "add", "-q", "../agente", "-b", "agente"]);
    sync::status(&w.ana, &[]).unwrap();
    let agent = w.d.path().join("agente").canonicalize().unwrap();
    #[cfg(unix)]
    {
        assert_eq!(fs::read_to_string(agent.join(PROMPT)).unwrap(), fs::read_to_string(w.ana.join(PROMPT)).unwrap());
        assert_eq!(git(&agent, &["status", "--porcelain"]), "");
    }
    assert_eq!(sync::owner(&agent), w.ana);
    // One that only says to be of that project.
    let fake = w.d.path().join("falsa");
    fs::create_dir(&fake).unwrap();
    fs::copy(agent.join(".git"), fake.join(".git")).unwrap();
    assert_eq!(sync::owner(&fake), fake);
    assert_eq!(sync::owner(&w.ana), w.ana);
    assert!(said(sync::status(&agent, &[]).unwrap_err()).contains("ana"));
    git(&w.ana, &["worktree", "remove", "--force", "../agente"]);
    assert!(w.ana.join(PROMPT).is_file());
}

#[test]
fn a_branch_open_in_another_worktree_is_left_alone() {
    let w = World::new();
    git(&w.ana, &["worktree", "add", "-q", "../otra", "vieja"]);
    sync::turn_on(&w.ana, &[], true).unwrap();
    let done = sync::clean(&w.ana, &["main".into(), "vieja".into()], &[]).unwrap();
    let problem = |b: &str| done.iter().find(|c| c.branch == b).unwrap().problem.is_some();
    assert!(!problem("main") && problem("vieja"));
    assert_eq!(git(&w.d.path().join("otra"), &["status", "--porcelain"]), "");
}

#[test]
fn a_branch_with_that_name_for_another_thing_is_not_touched() {
    let w = World::new();
    git(&w.ana, &["branch", sync::BRANCH]);
    let before = git(&w.ana, &["rev-parse", sync::BRANCH]);
    assert!(said(sync::turn_on(&w.ana, &[], true).unwrap_err()).contains(sync::BRANCH));
    assert_eq!(git(&w.ana, &["rev-parse", sync::BRANCH]), before);
    assert!(!w.ana.join(".ai-orchestra/.git").exists());

    let w = World::new();
    git(&w.ana, &["push", "-q", "origin", &format!("main:{}", sync::BRANCH)]);
    assert!(sync::turn_on(&w.ana, &[], true).is_err());
    assert!(!w.ana.join(".ai-orchestra/.git").exists());
}

#[test]
fn it_stops_if_someone_deleted_the_online_branch() {
    let w = World::ready();
    git(&w.d.path().join("online.git"), &["branch", "-D", sync::BRANCH]);
    fs::write(w.ana.join(PROMPT), "algo\n").unwrap();
    assert!(said(sync::push(&w.ana, &[], true).unwrap_err()).contains("git push origin"));
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "algo\n");
}

#[test]
fn knowing_how_it_is_does_not_need_the_online_repository() {
    let w = World::ready();
    fs::rename(w.d.path().join("online.git"), w.d.path().join("lejos.git")).unwrap();
    fs::write(w.ana.join(PROMPT), "algo\n").unwrap();
    assert_eq!(paths(&sync::status(&w.ana, &[]).unwrap().outgoing), ["cuaderno/prompts/uno.md"]);
    assert!(sync::push(&w.ana, &[], true).is_err());
    assert_eq!(fs::read_to_string(w.ana.join(PROMPT)).unwrap(), "algo\n");
}

#[cfg(unix)]
#[test]
fn it_says_which_specs_are_only_in_this_computer() {
    let w = World::ready();
    let here = || sync::status(&w.ana, &[]).unwrap().specs;
    write_files(&w.ana, &[("specs/001-a/spec.md", "a\n")]);
    assert_eq!(here(), None, "without Spec Kit, that folder is something else");

    write_files(
        &w.ana,
        &[(".specify/memory/constitution.md", "x\n"), (".specify/.gitignore", "feature.json\n"), (".specify/feature.json", "{}")],
    );
    let s = here().unwrap();
    assert_eq!(s.uncommitted, [".specify", "specs/001-a"]);
    assert!(s.unpushed.is_empty() && s.ignored.is_empty(), "{s:?}");

    git(&w.ana, &["add", ".specify", "specs"]);
    git(&w.ana, &["commit", "-qm", "spec"]);
    let s = here().unwrap();
    assert!(s.uncommitted.is_empty() && s.unpushed == [".specify", "specs/001-a"], "{s:?}");
    // Uploading the folder doesn't upload the code.
    write_files(&w.ana, &[(".ai-orchestra/INDICE.md", "# Otro\n")]);
    assert!(sync::push(&w.ana, &[], true).unwrap().specs.is_some());

    git(&w.ana, &["push", "-q", "origin", "main"]);
    assert_eq!(here(), None);
    let beto = w.another("beto");
    assert!(beto.join("specs/001-a/spec.md").is_file());

    // In another branch that is already online, they aren't missing either.
    git(&w.ana, &["switch", "-qc", "otra"]);
    assert_eq!(here(), None);
    write_files(&w.ana, &[("specs/001-a/spec.md", "b\n"), ("specs/002-b/plan.md", "b\n"), (".gitignore", "/specs/002-b\n")]);
    let s = here().unwrap();
    assert!(s.uncommitted == ["specs/001-a"] && s.ignored == ["specs/002-b"], "{s:?}");
}

#[test]
fn the_hooks_of_the_project_do_not_run() {
    use std::os::unix::fs::PermissionsExt;
    let w = World::new();
    for hook in ["pre-commit", "commit-msg", "post-commit", "pre-push", "post-checkout", "post-merge", "reference-transaction"] {
        let path = w.ana.join(".git/hooks").join(hook);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, format!("#!/bin/sh\ntouch '{}/corrio'\nexit 1\n", w.d.path().display())).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    }
    sync::turn_on(&w.ana, &[], true).unwrap();
    sync::push(&w.ana, &[], true).unwrap();
    assert!(!w.d.path().join("corrio").exists());
}

#[test]
fn it_says_why_it_cannot() {
    let d = temp_project(&[(".ai-orchestra/INDICE.md", "x")]);
    // Git looks upwards, and the temporary folder isn't inside a repository.
    assert!(said(sync::plan(d.path(), &[]).unwrap_err()).contains("git init"));
    git(d.path(), &["init", "-q"]);
    assert!(said(sync::plan(d.path(), &[]).unwrap_err()).contains("git remote add"));
    write_files(d.path(), &[("dentro/.ai-orchestra/INDICE.md", "x")]);
    assert!(sync::plan(&d.path().join("dentro"), &[]).is_err());

    // Nothing to keep, here nor online.
    let w = World::new();
    git(&w.ana, &["rm", "-rq", ".ai-orchestra"]);
    git(&w.ana, &["commit", "-qm", "sin carpeta"]);
    let _ = fs::remove_dir_all(w.ana.join(".ai-orchestra"));
    assert!(said(sync::turn_on(&w.ana, &[], true).unwrap_err()).contains("init"));
    assert!(!w.ana.join(".ai-orchestra").exists());
}

#[test]
fn what_came_stays_marked_until_the_person_has_seen_it() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    assert!(sync::status(&beto, &[]).unwrap().arrived.is_empty(), "the first time everything is new");
    fs::write(beto.join(PROMPT), "UNO\ndos\ntres\ncuatro\ncinco\n").unwrap();
    sync::push(&beto, &[], true).unwrap();
    sync::check(&w.ana, &[]).unwrap();

    let uno = "cuaderno/prompts/uno.md";
    let t = sync::text(&w.ana, &[], SyncList::Incoming, uno).unwrap();
    let changed = [t.before, t.after].map(|t| t.unwrap().into_iter().filter(|x| x.change.is_some()).map(|x| x.text).collect::<String>());
    assert_eq!(changed.each_ref().map(|t| t.trim()), ["uno", "UNO"]);
    assert!(sync::text(&w.ana, &[], SyncList::Outgoing, uno).is_err(), "only what is in that list");
    assert!(sync::text(&w.ana, &[], SyncList::Incoming, "../src/a.txt").is_err());

    assert_eq!(paths(&sync::pull(&w.ana, &[]).unwrap().arrived), [uno]);
    assert_eq!(paths(&sync::status(&w.ana, &[]).unwrap().arrived), [uno], "also after closing the app");
    assert!(sync::text(&w.ana, &[], SyncList::Arrived, uno).is_ok());
    assert!(sync::seen(&w.ana, &[]).unwrap().arrived.is_empty());
    assert!(same(&sync::status(&w.ana, &[]).unwrap()), "what was marked isn't uploaded");
}

#[test]
fn what_is_said_of_the_scripts_reaches_the_other_computer() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    write_files(&w.ana, &[("run.sh", "echo\n")]);
    git(&w.ana, &["add", "run.sh"]);
    git(&w.ana, &["commit", "-qm", "run"]);
    git(&w.ana, &["push", "-q", "origin", "main"]);
    git(&beto, &["pull", "-q"]);
    let (hers, his) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let project = |root: &Path| app_core::Project::open(root).unwrap();
    let said = ScriptNote { title: "Abrir el taller".into(), ..ScriptNote::default() };
    scripts::note(&project(&w.ana), hers.path(), "run.sh", said.clone()).unwrap();
    assert!(same(&sync::push(&w.ana, &[], true).unwrap()));
    sync::check(&beto, &[]).unwrap();
    sync::pull(&beto, &[]).unwrap();
    assert_eq!(scripts::view(&project(&beto), his.path()).unwrap().scripts[0].note, said);
    // The Git of the code doesn't see it.
    assert_eq!(git(&beto, &["status", "--porcelain"]), "");
}

#[test]
fn two_computers_change_different_cards_and_nothing_clashes() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    let me = tempfile::tempdir().unwrap();
    let project = |root: &Path| app_core::Project::open(root).unwrap();
    let add = |root: &Path, title: &str| {
        let new = NewCard { kind: WorkKind::Story, title: title.into(), state: None, epic: None };
        work::add_card(&project(root), me.path(), &new).unwrap().0
    };
    let see = |root: &Path| work::view(&project(root), me.path()).unwrap().cards;
    let trade = |from: &Path, to: &Path| {
        assert!(same(&sync::push(from, &[], true).unwrap()));
        sync::check(to, &[]).unwrap();
        sync::pull(to, &[]).unwrap()
    };
    let (one, two) = (add(&w.ana, "Uno"), add(&w.ana, "Dos"));
    trade(&w.ana, &beto);
    assert_eq!(see(&beto).len(), 2);
    // Ana writes in one and Beto moves it. Beto also moves the other, and both add one without knowing of each other.
    let before = see(&w.ana)[0].text.clone();
    let after = WorkText { about: "Con su texto.".into(), tags: vec!["mensajes".into()], ..before.clone() };
    assert_eq!(work::edit_card(&project(&w.ana), me.path(), &one, &before, &after).unwrap().0, WorkEdit::Saved);
    for id in [&one, &two] {
        let to = WorkMove { to: Some(WorkTo::State("en-curso".into())), epic: None, spot: WorkSpot::Usual };
        work::move_card(&project(&beto), me.path(), id, &to).unwrap();
    }
    add(&w.ana, "Tres de Ana");
    add(&beto, "Tres de Beto");
    trade(&w.ana, &beto);
    trade(&beto, &w.ana);
    let (hers, his) = (see(&w.ana), see(&beto));
    assert_eq!(hers, his);
    let first = hers.iter().find(|c| c.id == one).unwrap();
    assert_eq!((first.state.as_deref(), &first.text), (Some("en-curso"), &after));
    // Nobody lost theirs: they have the same number, and it says so.
    let third: Vec<_> = hers.iter().filter(|c| c.number == 3).collect();
    assert!(third.len() == 2 && third.iter().all(|c| c.repeated), "{third:?}");
    assert_eq!(git(&beto, &["status", "--porcelain"]), "");
}

#[test]
fn never_pulling_brings_nothing_not_even_to_upload() {
    let w = World::ready();
    let beto = w.another("Beto");
    sync::turn_on(&beto, &[], true).unwrap();
    fs::write(beto.join(PROMPT), "UNO\ndos\ntres\ncuatro\ncinco\n").unwrap();
    sync::push(&beto, &[], true).unwrap();

    let before = w.online();
    write_files(&w.ana, &[(".ai-orchestra/cuaderno/piezas/mia.md", "mía\n")]);
    let e = said(sync::push(&w.ana, &[], false).unwrap_err());
    assert!(e.contains("elegiste no traer nunca"), "{e}");
    assert!(fs::read_to_string(w.ana.join(PROMPT)).unwrap().starts_with("uno") && w.online() == before);
    assert!(same(&sync::push(&w.ana, &[], true).unwrap()));
}

#[test]
fn without_connecting_it_is_turned_on_only_here() {
    let w = World::new();
    git(&w.ana, &["remote", "set-url", "origin", "https://example.invalid/a.git"]);
    assert!(sync::turn_on(&w.ana, &[], true).is_err());
    sync::turn_on(&w.ana, &[], false).unwrap();
    assert!(git(&w.ana, &["branch", "--list", sync::BRANCH]).contains(sync::BRANCH));
}
