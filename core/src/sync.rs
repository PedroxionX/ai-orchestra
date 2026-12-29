//! Keeps `.ai-orchestra/` the same in every branch and computer. It lives in a branch of its own, `ai-orchestra`, and in
//! the project it is a worktree of that branch. Only here is Git run, and only in projects where a person turned it on.
//!
//! What it never does: touch another file, change the branch the person is on, force a push, or write over something
//! that isn't kept yet. When in doubt it stops and says so.

mod git;

use crate::compare::{self, Stretch};
use crate::files;
use crate::language::{say, write_in};
use crate::model::Error;
use crate::notebook::showcase;
use crate::places::{self, FOLDER};
use crate::project::{Project, with_slashes};
use crate::runs;
use crate::secrets;
use crate::specs;
use git::{Git, Pushed};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use ts_rs::TS;

pub const BRANCH: &str = "ai-orchestra";
const REF: &str = "refs/heads/ai-orchestra";
/// The commit that is redone until it is pushed. Only this one: those that a person makes by hand stay as they are.
const PENDING: &str = "refs/ai-orchestra/pending";
/// What the branch had before joining it with the folder, in case someone needs it.
const BEFORE: &str = "refs/ai-orchestra/before";
/// In the first commit of the branch, to tell it from another one with the same name.
const MARK: &str = "AI-Orchestra: folder";
/// Their `.gitignore` keeps them out of the branches with the code, not out of this one.
const ALSO: [&str; 10] = [
    "comentarios/",
    "cambios/",
    "scripts/",
    "trabajo/",
    "cuaderno/propuestas/",
    "cuaderno/usados/",
    "cuaderno/vitrina/",
    "pruebas/",
    "borradores/",
    "correr/",
];
/// Online repositories refuse big files, and here everything is text.
const MAX_SIZE: u64 = 10_000_000;
/// What came and nobody has said that they saw.
const ARRIVED: &str = "arrived.json";
const CHECKED: &str = "checked";

/// Whether something happens by itself while the app is open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SyncMode {
    Auto,
    Button,
    Never,
}

/// What the user chose for one project, in this computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SyncSettings {
    pub on: bool,
    pub pull: SyncMode,
    pub push: SyncMode,
}

impl Default for SyncSettings {
    fn default() -> Self {
        Self { on: false, pull: SyncMode::Auto, push: SyncMode::Button }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SyncAction {
    Added,
    Changed,
    Removed,
}

/// One file that is on one side and not on the other. `path` starts inside `.ai-orchestra/`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SyncChange {
    pub path: String,
    pub action: SyncAction,
    /// Who changed it last, if it comes from the online repository.
    pub author: Option<String>,
    /// Milliseconds since 1970.
    pub at: Option<u64>,
    /// How Git calls each version of its text.
    pub before: Option<String>,
    pub after: Option<String>,
}

/// Which of the lists of `SyncStatus` a change is in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SyncList {
    Incoming,
    Outgoing,
    Arrived,
}

/// What changes in one file. Without `before` it is new, and without `after` it is deleted.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SyncText {
    pub before: Option<Vec<Stretch>>,
    pub after: Option<Vec<Stretch>>,
}

/// A file that isn't uploaded, and why.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Held {
    pub path: String,
    pub why: String,
    /// The line that looks like a secret, from 1.
    pub line: Option<usize>,
    /// To say that this line isn't one. Without it, it can't be uploaded in any way.
    pub fingerprint: Option<String>,
}

/// What would happen when turning it on. Making it doesn't change anything nor connect.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SyncPlan {
    pub address: String,
    pub files: Vec<String>,
    pub held: Vec<Held>,
    /// The branches of this computer that have a copy of their own.
    pub carried: Vec<String>,
    /// It is already in its own branch: it only has to be turned on again.
    pub ready: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SyncStatus {
    pub address: String,
    /// How Git calls that repository here.
    pub remote: String,
    /// The one the person is on. `None` in the middle of something.
    pub branch: Option<String>,
    /// The branch the person is on, if it still has its own copy: until it is taken out, nothing comes in nor goes out.
    pub paused: Option<String>,
    pub carried: Vec<String>,
    /// As of the last time that it connected.
    pub incoming: Vec<SyncChange>,
    pub outgoing: Vec<SyncChange>,
    /// What was brought to the folder, until the person says that they saw it.
    pub arrived: Vec<SyncChange>,
    /// When it last connected. Milliseconds since 1970.
    pub checked: Option<u64>,
    /// Files that changed here and there, in the same place.
    pub conflicts: Vec<String>,
    pub held: Vec<Held>,
    /// The specs don't go in this branch, but with the code. `None` if nothing of them is missing online.
    pub specs: Option<SpecsHere>,
}

/// What of Spec Kit is only in this computer, by folder, and what is missing for it to be online. It is only told: the
/// branch with the code belongs to the person.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SpecsHere {
    /// New, or changed since the last commit.
    pub uncommitted: Vec<String>,
    /// In commits that no branch of the online repository has.
    pub unpushed: Vec<String>,
    /// Git was told not to look at them, so they never go up.
    pub ignored: Vec<String>,
}

/// What happened with each branch when taking the folder out of it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Cleaned {
    pub branch: String,
    /// Why it couldn't be done.
    pub problem: Option<String>,
}

/// Who keeps the folder: in another worktree of a project, it is the project itself. It doesn't use Git.
pub fn owner(root: &Path) -> PathBuf {
    let main = || {
        let mark = root.join(".git");
        let text = fs::read_to_string(&mark).ok()?;
        let place = root.join(text.strip_prefix("gitdir:")?.trim());
        // The project has to know it too: anyone could write that file.
        let back = fs::read_to_string(place.join("gitdir")).ok()?;
        if place.join(back.trim()).canonicalize().ok()? != mark.canonicalize().ok()? {
            return None;
        }
        let common = place.parent().filter(|p| p.ends_with("worktrees"))?.parent()?;
        common.file_name().filter(|n| *n == ".git")?;
        common.parent()?.canonicalize().ok()
    };
    main().unwrap_or_else(|| root.to_path_buf())
}

/// Is its folder a symlink to the one of its owner?
pub fn is_shared(root: &Path) -> bool {
    let (folder, owner) = (root.join(FOLDER), owner(root));
    owner != root && folder.is_symlink() && folder.canonicalize().is_ok_and(|f| f == owner.join(FOLDER))
}

/// What turning it on would do.
pub fn plan(root: &Path, not_secrets: &[String]) -> Result<SyncPlan, Error> {
    let r = Repo::open(root, not_secrets)?;
    let ready = r.ready()?;
    let (files, held) = if ready || !r.has_files() { (vec![], vec![]) } else { r.choose(&r.aside(&r.scratch()?))? };
    Ok(SyncPlan {
        address: r.address()?,
        files: files.into_iter().filter(|f| r.folder.join(f).is_file()).collect(),
        held,
        carried: r.carried()?,
        ready,
    })
}

/// Puts the folder in its own branch without moving any of its files. If it can't, everything stays as it was.
/// Without `connect` it doesn't look for that branch online.
pub fn turn_on(root: &Path, not_secrets: &[String], connect: bool) -> Result<(), Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    if !r.ready()? {
        if connect {
            r.fetch()?;
        }
        r.set_up()?;
    }
    r.settle()
}

/// How it is, without connecting. What was saved is kept in a commit of this computer.
pub fn status(root: &Path, not_secrets: &[String]) -> Result<SyncStatus, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    r.settle()?;
    r.status()
}

/// Asks the online repository what is new. It changes no file.
pub fn check(root: &Path, not_secrets: &[String]) -> Result<SyncStatus, Error> {
    let r = Repo::open(root, not_secrets)?;
    r.must_be_ready()?;
    // Before asking for its turn: it may take long, and it only writes down what is there.
    r.fetch()?;
    let _lock = r.lock()?;
    r.settle()?;
    r.status()
}

/// Brings what the last `check` found. With a clash, it changes nothing.
pub fn pull(root: &Path, not_secrets: &[String]) -> Result<SyncStatus, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    r.settle()?;
    r.bring()?;
    r.status()
}

/// The person already saw what came.
pub fn seen(root: &Path, not_secrets: &[String]) -> Result<SyncStatus, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    match fs::remove_file(r.own_place()?.join(ARRIVED)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(failed(e)),
        _ => r.status(),
    }
}

/// What changes in one of the files of a list. Only of those: Git also keeps what isn't of the folder.
pub fn text(root: &Path, not_secrets: &[String], list: SyncList, path: &str) -> Result<SyncText, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    let s = r.status()?;
    let list = match list {
        SyncList::Incoming => s.incoming,
        SyncList::Outgoing => s.outgoing,
        SyncList::Arrived => s.arrived,
    };
    let gone = || Error::Sync(say!("Ese cambio ya no está.", "That change is no longer there."));
    let change = list.into_iter().find(|c| c.path == path).ok_or_else(gone)?;
    if r.project.config.is_secret(path) {
        return Err(Error::Secret(path.into()));
    }
    let read = |id: Option<String>| -> Result<Option<String>, Error> {
        let Some(id) = id else { return Ok(None) };
        let bytes = r.git.blobs(&[&id])?.pop().flatten().ok_or_else(gone)?;
        String::from_utf8(bytes).map(Some).map_err(|_| Error::NotText(path.into()))
    };
    let (before, after) = (read(change.before)?, read(change.after)?);
    let c = compare::compare(before.as_deref().unwrap_or_default(), after.as_deref().unwrap_or_default());
    Ok(SyncText { before: before.map(|_| c.before), after: after.map(|_| c.after) })
}

/// Uploads the folder. If someone uploaded before, that comes first; without `may_bring`, it stops there.
pub fn push(root: &Path, not_secrets: &[String], may_bring: bool) -> Result<SyncStatus, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    let remote = r.remote()?;
    // Someone may upload right in between. More than this is another problem.
    for _ in 0..3 {
        r.fetch()?;
        r.settle()?;
        if may_bring {
            r.bring()?;
        } else if let Some(there) = r.there()?
            && !r.contains(&r.head()?, &there)?
        {
            return Err(Error::Sync(say!(
                "En línea hay algo que no tienes, y elegiste no traer nunca. Tráelo antes de subir.",
                "There is something online that you don't have, and you chose never to pull. Pull it before pushing."
            )));
        }
        let (head, there) = (r.head()?, r.there()?);
        if there.as_ref() == Some(&head) {
            // Meanwhile what was saved isn't kept: saying that it is uploaded would be a lie.
            return r.paused()?.map_or_else(|| r.status(), |branch| Err(has_a_copy(&branch)));
        }
        r.nothing_secret(&head, there.as_deref())?;
        match r.git.push(&remote, REF)? {
            Pushed::Done => {
                r.git.run(&["update-ref", &r.tracked()?, &head])?;
                return r.status();
            }
            Pushed::Late => continue,
        }
    }
    Err(Error::Sync(say!(
        "Alguien está subiendo cambios al mismo tiempo. Inténtalo otra vez en un momento.",
        "Someone is uploading changes at the same time. Try again in a moment."
    )))
}

/// Takes the folder out of these branches, with one commit in each. It doesn't enter them nor touch any file.
pub fn clean(root: &Path, branches: &[String], not_secrets: &[String]) -> Result<Vec<Cleaned>, Error> {
    let r = Repo::open(root, not_secrets)?;
    let _lock = r.lock()?;
    r.must_be_ready()?;
    if ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"].iter().any(|f| r.common.join(f).exists()) {
        return Err(Error::Sync(say!(
            "Hay una mezcla de Git a medias en el proyecto. Termínala antes de sacar la carpeta de las ramas.",
            "There is an unfinished Git merge in the project. Finish it before taking the folder out of the branches."
        )));
    }
    let (now, elsewhere) = (r.current()?, r.worktrees()?);
    let mut done = vec![];
    for branch in r.carried()?.into_iter().filter(|b| branches.contains(b)) {
        let open = elsewhere.iter().find(|(path, b)| b.as_ref() == Some(&branch) && *path != r.root);
        let result = match open {
            Some((path, _)) => Err(Error::Sync(say!(
                "Está abierta en {}. Ahí, quita la carpeta y haz el commit.",
                "It is open in {}. There, take the folder out and commit it.",
                path.display()
            ))),
            None => r.take_out(&branch, now.as_ref() == Some(&branch)),
        };
        done.push(Cleaned { branch, problem: result.err().map(|e| e.to_string()) });
    }
    r.settle()?;
    Ok(done)
}

/// How two versions of the folder meet.
enum Join {
    /// Nothing new comes from there.
    Nothing,
    /// There, everything from here is already known.
    Forward,
    Merged(String),
    Conflicts(Vec<String>),
}

struct Repo {
    root: PathBuf,
    /// `.ai-orchestra/`, inside.
    folder: PathBuf,
    /// The project's `.git`.
    common: PathBuf,
    /// In the project.
    git: Git,
    /// In the folder. Only works once it is a worktree.
    inner: Git,
    project: Project,
    not_secrets: BTreeSet<String>,
}

impl Repo {
    fn open(root: &Path, not_secrets: &[String]) -> Result<Self, Error> {
        let project = Project::to_read(root)?;
        let root = project.root().to_path_buf();
        git::check_version()?;
        let git = Git::at(&root);
        let asked = git.try_run(&["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--absolute-git-dir"])?;
        let Some(answer) = asked else {
            return Err(Error::Sync(say!(
                "Este proyecto no usa Git. AI Orchestra no crea el repositorio: hazlo tú con `git init`.",
                "This project doesn't use Git. AI Orchestra doesn't create the repository: do it yourself with `git init`."
            )));
        };
        let real = |n: usize| answer.lines().nth(n).and_then(|l| Path::new(l).canonicalize().ok());
        let (Some(top), Some(common), Some(own)) = (real(0), real(1), real(2)) else {
            return Err(Error::Sync(say!(
                "No entiendo cómo está armado este repositorio.",
                "Can't understand how this repository is set up."
            )));
        };
        if top != root {
            return Err(Error::Sync(say!(
                "El proyecto está dentro de un repositorio más grande, {}. Ahí todavía no se puede.",
                "The project is inside a bigger repository, {}. That isn't supported yet.",
                top.display()
            )));
        }
        if common != own {
            return Err(Error::Sync(say!(
                "Esta es otra copia de trabajo del proyecto. La carpeta se maneja desde {}.",
                "This is another worktree of the project. The folder is handled from {}.",
                owner(&root).display()
            )));
        }
        if let Some(why) = places::must_move_first(&root) {
            return Err(Error::Sync(why));
        }
        let folder = root.join(FOLDER);
        if folder.is_symlink() {
            return Err(Error::Sync(say!(
                "«{FOLDER}» es un acceso directo. Para esto tiene que ser una carpeta.",
                "`{FOLDER}` is a symlink. This needs it to be a folder."
            )));
        }
        Ok(Self { inner: Git::at(&folder), not_secrets: not_secrets.iter().cloned().collect(), root, folder, common, git, project })
    }

    /// Where this keeps its own things. Git doesn't look there.
    fn own_place(&self) -> Result<PathBuf, Error> {
        let place = self.common.join("ai-orchestra");
        fs::create_dir_all(&place).map_err(failed)?;
        Ok(place)
    }

    /// The window, the browser and the terminal may be open at once. The system lets go of it if the program dies.
    fn lock(&self) -> Result<fs::File, Error> {
        let file = fs::File::create(self.own_place()?.join("lock")).map_err(failed)?;
        let start = Instant::now();
        while file.try_lock().is_err() {
            if start.elapsed() > Duration::from_secs(10) {
                return Err(Error::Sync(say!(
                    "AI Orchestra ya está trayendo o subiendo en otra ventana. Inténtalo en un momento.",
                    "AI Orchestra is already pulling or pushing in another window. Try again in a moment."
                )));
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        Ok(file)
    }

    /// Is the folder a worktree of its branch? An error if it is one, but someone is doing something with it.
    fn ready(&self) -> Result<bool, Error> {
        if !self.folder.join(".git").is_file() {
            return Ok(false);
        }
        let on = self.inner.try_run(&["symbolic-ref", "-q", "HEAD"])?;
        let busy = self.inner.try_run(&["rev-parse", "-q", "--verify", "MERGE_HEAD"])?.is_some();
        if on.as_deref() != Some(REF) || busy {
            return Err(Error::Sync(say!(
                "Hay algo de Git a medias dentro de «{FOLDER}», o está en otra rama. Termínalo ahí y vuelve a intentarlo.",
                "Something of Git is unfinished inside `{FOLDER}`, or it is on another branch. Finish it there and try again."
            )));
        }
        Ok(true)
    }

    fn must_be_ready(&self) -> Result<(), Error> {
        if self.ready()? {
            return Ok(());
        }
        Err(Error::Sync(say!(
            "«{FOLDER}» no está en su propia rama. Préndela otra vez: no se pierde nada.",
            "`{FOLDER}` isn't in its own branch. Turn it on again: nothing is lost."
        )))
    }

    fn has_files(&self) -> bool {
        fs::read_dir(&self.folder).is_ok_and(|mut d| d.next().is_some())
    }

    /* ===== The online repository ===== */

    fn remote(&self) -> Result<String, Error> {
        let all = self.git.run(&["remote"])?;
        let all: Vec<&str> = all.lines().collect();
        let of_branch = match self.current()? {
            Some(b) => self.git.try_run(&["config", &format!("branch.{b}.remote")])?,
            None => None,
        };
        let chosen = of_branch.filter(|r| all.contains(&r.as_str()));
        let chosen =
            chosen.or_else(|| all.iter().find(|r| **r == "origin").or(all.first().filter(|_| all.len() == 1)).map(|r| r.to_string()));
        chosen.ok_or_else(|| {
            Error::Sync(say!(
                "El proyecto no tiene un repositorio en línea. Crea uno y dile a Git cuál es: `git remote add origin dirección`.",
                "The project has no online repository. Create one and tell Git which one it is: `git remote add origin address`."
            ))
        })
    }

    fn address(&self) -> Result<String, Error> {
        Ok(git::plain_address(&self.git.run(&["remote", "get-url", &self.remote()?])?))
    }

    fn tracked(&self) -> Result<String, Error> {
        Ok(format!("refs/remotes/{}/{BRANCH}", self.remote()?))
    }

    /// The online version, as of the last time that it connected.
    fn there(&self) -> Result<Option<String>, Error> {
        self.commit(&self.tracked()?)
    }

    fn fetch(&self) -> Result<(), Error> {
        let (remote, tracked) = (self.remote()?, self.tracked()?);
        if !self.git.fetch(&remote, &format!("+{REF}:{tracked}"))? {
            // It isn't there. That is only strange if it was.
            return match self.commit(&tracked)? {
                None => self.note_check(),
                Some(_) => Err(Error::Sync(say!(
                    "Alguien borró la rama «{BRANCH}» en línea. Lo tuyo sigue aquí. Para volver a subirla: `git push {remote} {BRANCH}`.",
                    "Someone deleted the online branch `{BRANCH}`. Yours is still here. To upload it again: `git push {remote} {BRANCH}`."
                ))),
            };
        }
        self.must_be_ours(&tracked)?;
        self.note_check()
    }

    fn note_check(&self) -> Result<(), Error> {
        fs::write(self.own_place()?.join(CHECKED), "").map_err(failed)
    }

    /// Another thing could have a branch with this name.
    fn must_be_ours(&self, branch: &str) -> Result<(), Error> {
        let starts = self.git.run(&["log", "--max-parents=0", "--format=%B%x00", branch])?;
        if starts.split('\0').filter(|b| !b.trim().is_empty()).all(|b| b.contains(MARK)) {
            return Ok(());
        }
        Err(Error::Sync(say!(
            "Ya hay una rama «{BRANCH}» que se usa para otra cosa. No la toqué.",
            "There is already a branch `{BRANCH}` used for something else. It wasn't touched."
        )))
    }

    /* ===== Commits ===== */

    fn commit(&self, name: &str) -> Result<Option<String>, Error> {
        self.git.try_run(&["rev-parse", "-q", "--verify", &format!("{name}^{{commit}}")])
    }

    fn head(&self) -> Result<String, Error> {
        self.git.run(&["rev-parse", "--verify", REF])
    }

    fn tree(&self, commit: &str) -> Result<String, Error> {
        self.git.run(&["rev-parse", "--verify", &format!("{commit}^{{tree}}")])
    }

    fn parents(&self, commit: &str) -> Result<Vec<String>, Error> {
        Ok(self.git.run(&["rev-list", "--no-walk", "--parents", commit])?.split(' ').skip(1).map(String::from).collect())
    }

    fn contains(&self, new: &str, old: &str) -> Result<bool, Error> {
        Ok(self.git.try_run(&["merge-base", "--is-ancestor", old, new])?.is_some())
    }

    fn new_commit(&self, tree: &str, parents: &[&str], message: &str) -> Result<String, Error> {
        let mut args = vec!["commit-tree", tree];
        parents.iter().for_each(|p| args.extend(["-p", p]));
        args.extend(["-F", "-"]);
        let made = self.git.feed(&args, message.as_bytes())?;
        made.ok().map_err(|said| {
            if said.contains("tell me who you are") || said.contains("ident") {
                return Error::Sync(say!(
                    "Git no sabe quién eres. Díselo con `git config --global user.name` y `user.email`.",
                    "Git doesn't know who you are. Tell it with `git config --global user.name` and `user.email`."
                ));
            }
            git::strange(&said)
        })
    }

    fn message(&self, before: Option<&str>, tree: &str) -> Result<String, Error> {
        let changes = self.changes(before, tree)?;
        let list = changes.iter().map(|c| c.path.as_str()).collect::<Vec<_>>();
        let l = self.project.language();
        Ok(match list[..] {
            [one] => write_in!(l, "Cambia {one}\n", "Change {one}\n"),
            _ => {
                let n = list.len();
                write_in!(l, "Cambia {n} archivos\n\n{}\n", "Change {n} files\n\n{}\n", list.join("\n"))
            }
        })
    }

    /// From one version to another. Without the first one, all of it is new.
    fn changes(&self, from: Option<&str>, to: &str) -> Result<Vec<SyncChange>, Error> {
        let nothing = self.git.feed(&["mktree"], b"")?.ok().map_err(|e| git::strange(&e))?;
        let out = self.git.bytes(&["diff-tree", "-r", "-z", "--no-renames", "--raw", "--no-abbrev", from.unwrap_or(&nothing), to])?;
        let parts = pieces(&out);
        // `:mode mode id id what`, and then the path. An id of only zeros is of nothing.
        let change = |[about, path]: &[String; 2]| {
            let mut about = about.split(' ').skip(2);
            let mut id = || about.next().filter(|id| id.bytes().any(|b| b != b'0')).map(String::from);
            let (before, after) = (id(), id());
            let action = match (&before, &after) {
                (None, _) => SyncAction::Added,
                (_, None) => SyncAction::Removed,
                _ => SyncAction::Changed,
            };
            SyncChange { path: path.clone(), action, author: None, at: None, before, after }
        };
        Ok(parts.as_chunks().0.iter().map(change).collect())
    }

    /* ===== What can be uploaded ===== */

    /// A place for an index that nobody else sees.
    fn scratch(&self) -> Result<tempfile::TempDir, Error> {
        tempfile::tempdir_in(self.own_place()?).map_err(failed)
    }

    /// Git in the folder, before it is a worktree.
    fn aside(&self, scratch: &tempfile::TempDir) -> Git {
        Git::over(&self.common, &self.folder, &scratch.path().join("index"))
    }

    /// The files to keep, also the ones that are gone, and those that stay out.
    fn choose(&self, g: &Git) -> Result<(Vec<String>, Vec<Held>), Error> {
        let mut listed: BTreeSet<String> = pieces(&g.bytes(&["ls-files", "-z", "-c", "-o", "--exclude-standard"])?).into_iter().collect();
        listed.extend(pieces(&g.bytes(&[&["ls-files", "-z", "-o", "--"], &ALSO[..]].concat())?));
        let (mut kept, mut held) = (vec![], vec![]);
        for path in listed {
            if path == ".git" || is_of_this_computer(&path) {
                continue;
            }
            let full = self.folder.join(&path);
            let hold = |why: String| Held { path: path.clone(), why, line: None, fingerprint: None };
            let Ok(meta) = full.symlink_metadata() else {
                kept.push(path);
                continue;
            };
            if self.project.config.is_secret(&path) {
                held.push(hold(say!("por su nombre, puede tener secretos", "by its name, it may hold secrets")));
            } else if meta.is_symlink() {
                held.push(hold(say!("es un acceso directo", "it is a symlink")));
            } else if meta.is_dir() {
                held.push(hold(say!("es otro repositorio", "it is another repository")));
            } else if meta.len() > MAX_SIZE {
                held.push(hold(say!("pesa más de 10 MB", "it is over 10 MB")));
            } else {
                let found = self.suspicious(&path, &fs::read(&full).map_err(failed)?);
                if found.is_empty() { kept.push(path) } else { held.extend(found) }
            }
        }
        Ok((kept, held))
    }

    fn suspicious(&self, path: &str, bytes: &[u8]) -> Vec<Held> {
        let text = String::from_utf8_lossy(bytes);
        let lines: Vec<&str> = text.lines().collect();
        let hold = |(n, looks): (usize, String)| {
            let fingerprint = files::fingerprint(format!("{path}\n{}", lines.get(n - 1)?.trim()).as_bytes());
            let why = say!("la línea {n} parece tener una {looks}", "line {n} looks like it has a {looks}");
            (!self.not_secrets.contains(&fingerprint)).then(|| Held {
                path: path.into(),
                why,
                line: Some(n),
                fingerprint: Some(fingerprint),
            })
        };
        secrets::find(&text).into_iter().filter_map(hold).collect()
    }

    /// The last look, at exactly what would be uploaded: a person may have made commits by hand.
    fn nothing_secret(&self, head: &str, there: Option<&str>) -> Result<(), Error> {
        let mut args = vec!["rev-list", "--objects", head];
        args.extend(there.map(|t| ["--not", t]).into_iter().flatten());
        let list = self.git.run(&args)?;
        let named: Vec<(&str, &str)> = list.lines().filter_map(|l| l.split_once(' ')).filter(|(_, path)| !path.is_empty()).collect();
        let contents = self.git.blobs(&named.iter().map(|(id, _)| *id).collect::<Vec<_>>())?;
        let bad: BTreeSet<&str> = named
            .iter()
            .zip(&contents)
            .filter_map(|((_, path), blob)| {
                let blob = blob.as_ref()?;
                (self.project.config.is_secret(path) || !self.suspicious(path, blob).is_empty()).then_some(*path)
            })
            .collect();
        if bad.is_empty() {
            return Ok(());
        }
        Err(Error::Sync(say!(
            "No subí nada: un commit hecho a mano en la rama «{BRANCH}» puede tener secretos, en {}.",
            "Nothing was uploaded: a commit made by hand in the branch `{BRANCH}` may hold secrets, in {}.",
            bad.into_iter().collect::<Vec<_>>().join(", ")
        )))
    }

    /* ===== What was saved ===== */

    /// Leaves everything in order: what was saved in a commit, the folder ignored, and the other worktrees with it.
    fn settle(&self) -> Result<(), Error> {
        if self.paused()?.is_none() {
            self.put_back()?;
            self.keep()?;
            self.mark_seen()?;
        }
        if self.carried()?.is_empty() {
            self.ignore()?;
            self.link()?;
        }
        Ok(())
    }

    /// One commit that is redone until it is uploaded, so saving a hundred times doesn't leave a hundred.
    fn keep(&self) -> Result<(), Error> {
        let (files, _) = self.choose(&self.inner)?;
        self.record(&self.inner, &files)?;
        let (tree, head) = (self.inner.run(&["write-tree"])?, self.head()?);
        if tree == self.tree(&head)? {
            return Ok(());
        }
        let uploaded = self.there()?.map(|t| self.contains(&t, &head)).transpose()?.unwrap_or(false);
        let redo = !uploaded && self.commit(PENDING)?.as_ref() == Some(&head);
        let parents = if redo { self.parents(&head)? } else { vec![head.clone()] };
        let new = match &parents[..] {
            // What changed was undone.
            [only] if self.tree(only)? == tree => only.clone(),
            _ => {
                let mut message = self.message(parents.first().map(String::as_str), &tree)?;
                if parents.is_empty() {
                    message = self.first_message();
                }
                self.new_commit(&tree, &parents.iter().map(String::as_str).collect::<Vec<_>>(), &message)?
            }
        };
        self.git.run(&["update-ref", "-m", "ai-orchestra: keep", REF, &new, &head])?;
        self.git.run(&["update-ref", PENDING, &new])?;
        Ok(())
    }

    fn first_message(&self) -> String {
        let l = self.project.language();
        write_in!(l, "Lo que usa AI Orchestra en este proyecto\n\n{MARK}\n", "What AI Orchestra uses in this project\n\n{MARK}\n")
    }

    /// Notes these files down in the index, also that some are gone.
    fn record(&self, g: &Git, files: &[String]) -> Result<(), Error> {
        let list: String = files.iter().map(|f| format!("{f}\0")).collect();
        let done = g.feed(&["update-index", "-z", "--add", "--remove", "--replace", "--stdin"], list.as_bytes())?;
        done.ok().map(drop).map_err(|e| git::strange(&e))
    }

    /// Going through a branch that has its own copy, Git may leave that copy here, or take the files away when leaving.
    /// Those files are exactly the ones of that branch: they are not something that a person wrote.
    fn put_back(&self) -> Result<(), Error> {
        let copies = self.passed_by()?;
        if copies.is_empty() {
            return Ok(());
        }
        let _ = self.inner.try_run(&["update-index", "-q", "--refresh"])?;
        let changed = pieces(&self.inner.bytes(&["diff-files", "-z", "--no-renames", "--name-only"])?);
        let mut lost = vec![];
        for path in changed {
            let now = if self.folder.join(&path).symlink_metadata().is_ok() {
                Some(self.inner.run(&["hash-object", "--", &path])?)
            } else {
                None
            };
            let asked: String = copies.iter().map(|c| format!("{c}:{FOLDER}/{path}\n")).collect();
            let theirs = self.git.ids(&asked)?;
            if theirs.iter().flatten().any(|id| now.as_ref().is_none_or(|n| n == id)) {
                lost.push(path);
            }
        }
        if lost.is_empty() {
            return Ok(());
        }
        let list: String = lost.iter().map(|f| format!("{f}\0")).collect();
        let done = self.inner.feed(&["checkout-index", "-f", "-z", "--stdin"], list.as_bytes())?;
        done.ok().map(drop).map_err(|e| git::strange(&e))
    }

    /// The commits with their own copy where the project has been since the last time.
    fn passed_by(&self) -> Result<Vec<String>, Error> {
        let (log, seen) = (self.moves(), fs::read_to_string(self.own_place()?.join("seen")).unwrap_or_default());
        let lines: Vec<&str> = log.lines().collect();
        let from = lines.iter().rposition(|l| *l == seen).map_or(lines.len().saturating_sub(200), |n| n + 1);
        let commits: BTreeSet<&str> =
            lines[from..].iter().flat_map(|l| l.split(' ').take(2)).filter(|id| id.bytes().any(|b| b != b'0')).collect();
        let asked: String = commits.iter().map(|c| format!("{c}:{FOLDER}\n")).collect();
        let has = self.git.ids(&asked)?;
        Ok(commits.into_iter().zip(has).filter(|(_, id)| id.is_some()).map(|(c, _)| c.to_string()).collect())
    }

    fn moves(&self) -> String {
        fs::read(self.common.join("logs/HEAD")).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default()
    }

    fn mark_seen(&self) -> Result<(), Error> {
        let log = self.moves();
        fs::write(self.own_place()?.join("seen"), log.lines().last().unwrap_or_default()).map_err(failed)
    }

    /* ===== Joining ===== */

    fn join(&self, here: &str, there: &str) -> Result<Join, Error> {
        if self.contains(here, there)? {
            return Ok(Join::Nothing);
        }
        if self.contains(there, here)? {
            return Ok(Join::Forward);
        }
        let (a, b) = match self.git.try_run(&["merge-base", here, there])? {
            Some(_) => (here.to_string(), there.to_string()),
            None => self.with_a_past(here, there)?,
        };
        self.git.merge(&a, &b).map(|(tree, conflicts)| if conflicts.is_empty() { Join::Merged(tree) } else { Join::Conflicts(conflicts) })
    }

    /// Two that never met: this computer had the folder from another branch. A file that is the same as an earlier version
    /// from there is only old, not a change. With those as their past, only what is really different can clash.
    fn with_a_past(&self, here: &str, there: &str) -> Result<(String, String), Error> {
        let known = self.git.run(&["rev-list", "--objects", there])?;
        let known: BTreeSet<(&str, &str)> = known.lines().filter_map(|l| l.split_once(' ')).collect();
        let mine = self.git.bytes(&["ls-tree", "-r", "-z", here])?;
        // `mode type id<tab>path`
        let old = pieces(&mine).into_iter().filter(|l| {
            let Some((about, path)) = l.split_once('\t') else { return false };
            about.rsplit(' ').next().is_some_and(|id| known.contains(&(id, path)))
        });
        let list: String = old.map(|l| format!("{l}\0")).collect();
        let scratch = self.scratch()?;
        let g = self.aside(&scratch);
        g.feed(&["update-index", "-z", "--index-info"], list.as_bytes())?.ok().map_err(|e| git::strange(&e))?;
        let past = self.new_commit(&g.run(&["write-tree"])?, &[], MARK)?;
        let over = |c: &str| self.new_commit(&self.tree(c)?, &[&past], MARK);
        Ok((over(here)?, over(there)?))
    }

    /// Brings what is already known from the online repository.
    fn bring(&self) -> Result<(), Error> {
        let Some(there) = self.there()? else { return Ok(()) };
        let here = self.head()?;
        let join = self.join(&here, &there)?;
        if matches!(join, Join::Nothing) {
            return Ok(());
        }
        if let Some(branch) = self.paused()? {
            return Err(has_a_copy(&branch));
        }
        match join {
            Join::Nothing => Ok(()),
            Join::Forward => self.take(&here, &there, &there),
            Join::Merged(tree) => self.take(&here, &there, &self.merged(&tree, &here, &there)?),
            Join::Conflicts(paths) => Err(Error::Sync(say!(
                "Cambió aquí y en línea, en el mismo lugar: {}. No toqué nada: tu versión sigue en la carpeta.",
                "It changed here and online, in the same place: {}. Nothing was touched: your version is still in the folder.",
                paths.join(", ")
            ))),
        }
    }

    /// Puts it in the folder, and remembers what came.
    fn take(&self, here: &str, there: &str, to: &str) -> Result<(), Error> {
        let came = self.signed(self.changes(Some(here), to)?, here, there)?;
        self.advance(to)?;
        let mut all = self.arrived()?;
        for mut c in came {
            // It came again before anybody saw it: what is new is all of it.
            if let Some(n) = all.iter().position(|x| x.path == c.path) {
                c.before = all.remove(n).before;
            }
            all.insert(0, c);
        }
        let text = serde_json::to_string(&all).unwrap_or_default();
        fs::write(self.own_place()?.join(ARRIVED), text).map_err(failed)
    }

    /// If it can't be read, nothing is lost: it is only a reminder.
    fn arrived(&self) -> Result<Vec<SyncChange>, Error> {
        let text = fs::read_to_string(self.own_place()?.join(ARRIVED)).unwrap_or_default();
        Ok(serde_json::from_str(&text).unwrap_or_default())
    }

    /// When it last connected.
    fn checked(&self) -> Result<Option<u64>, Error> {
        let at = fs::metadata(self.own_place()?.join(CHECKED)).and_then(|m| m.modified()).ok();
        Ok(at.and_then(|t: SystemTime| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64))
    }

    fn merged(&self, tree: &str, here: &str, there: &str) -> Result<String, Error> {
        let l = self.project.language();
        let new =
            self.new_commit(tree, &[here, there], &write_in!(l, "Junta lo de aquí y lo de en línea\n", "Join what is here and online\n"))?;
        self.git.run(&["update-ref", PENDING, &new])?;
        Ok(new)
    }

    /// Git itself refuses if a file changed in this very moment.
    fn advance(&self, to: &str) -> Result<(), Error> {
        let done = self.inner.try_run(&["merge", "--ff-only", "--no-overwrite-ignore", "--no-autostash", "--no-stat", "-q", to])?;
        done.map(drop).ok_or_else(|| {
            Error::Sync(say!(
                "Un archivo de «{FOLDER}» que no se sube estorba lo que llega, o cambió en este momento. No toqué nada.",
                "A file of `{FOLDER}` that isn't uploaded is in the way of what comes, or it changed right now. Nothing was touched."
            ))
        })
    }

    fn status(&self) -> Result<SyncStatus, Error> {
        let (here, there) = (self.head()?, self.there()?);
        let mut s = SyncStatus {
            address: self.address()?,
            remote: self.remote()?,
            branch: self.current()?,
            paused: self.paused()?,
            carried: self.carried()?,
            incoming: vec![],
            outgoing: vec![],
            arrived: self.arrived()?,
            checked: self.checked()?,
            conflicts: vec![],
            held: self.choose(&self.inner)?.1,
            specs: self.specs_here()?,
        };
        let Some(there) = there else {
            s.outgoing = self.changes(None, &here)?;
            return Ok(s);
        };
        match self.join(&here, &there)? {
            Join::Nothing => s.outgoing = self.changes(Some(&there), &here)?,
            Join::Forward => s.incoming = self.changes(Some(&here), &there)?,
            Join::Merged(tree) => {
                s.incoming = self.changes(Some(&here), &tree)?;
                s.outgoing = self.changes(Some(&there), &tree)?;
            }
            Join::Conflicts(paths) => {
                let past = self.git.try_run(&["merge-base", &here, &there])?;
                s.incoming = self.changes(past.as_deref(), &there)?;
                s.outgoing = self.changes(past.as_deref(), &here)?;
                s.conflicts = paths;
            }
        }
        s.incoming = self.signed(s.incoming, &here, &there)?;
        Ok(s)
    }

    /// Only looks: nothing of the code is touched. Only what is in the root of the project.
    fn specs_here(&self) -> Result<Option<SpecsHere>, Error> {
        let Some([own, specs]) = specs::own_folders(&self.root) else { return Ok(None) };
        let short = |path: &str| match path.split('/').collect::<Vec<_>>()[..] {
            [first, second, ..] if first == specs && !second.is_empty() => format!("{first}/{second}"),
            [first, ..] => first.into(),
            [] => String::new(),
        };
        let listed = |all: BTreeSet<String>| all.into_iter().collect::<Vec<_>>();
        let args = ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--ignored=matching", "--", own, specs];
        let (mut changed, mut ignored) = (BTreeSet::new(), BTreeSet::new());
        for line in self.git.bytes(&args)?.split(|b| *b == 0) {
            let line = String::from_utf8_lossy(line);
            let Some((state, path)) = line.split_at_checked(3) else { continue };
            // Spec Kit itself leaves some of its own things out.
            match state {
                "!! " if path.trim_end_matches('/') != specs && !path.starts_with(&format!("{specs}/")) => {}
                "!! " => drop(ignored.insert(short(path))),
                _ => drop(changed.insert(short(path))),
            }
        }
        // Without any commit yet, it says no.
        let online = format!("--remotes={}", self.remote()?);
        let log = ["log", "--format=", "--name-only", "-z", "--no-renames", "HEAD", "--not", &online, "--", own, specs];
        let log = self.git.try_run(&log)?.unwrap_or_default();
        let unpushed = log.split('\0').map(str::trim).filter(|x| !x.is_empty() && self.root.join(x).exists()).map(short).collect();
        let here = SpecsHere { uncommitted: listed(changed), unpushed: listed(unpushed), ignored: listed(ignored) };
        Ok((here != SpecsHere::default()).then_some(here))
    }

    /// With who made each one, and when.
    fn signed(&self, mut list: Vec<SyncChange>, here: &str, there: &str) -> Result<Vec<SyncChange>, Error> {
        if !list.is_empty() {
            let who = self.authors(here, there)?;
            for c in &mut list {
                (c.author, c.at) = who.get(&c.path).cloned().map_or((None, None), |(a, t)| (Some(a), Some(t)));
            }
        }
        Ok(list)
    }

    /// Who changed each file last, among what isn't here.
    fn authors(&self, here: &str, there: &str) -> Result<BTreeMap<String, (String, u64)>, Error> {
        let log = self.git.run(&["log", "--no-merges", "--no-renames", "--name-only", "--format=%x01%at %an", there, "--not", here])?;
        let mut last = BTreeMap::new();
        for commit in log.split('\u{1}').skip(1) {
            let mut lines = commit.lines();
            let Some((at, author)) = lines.next().and_then(|l| l.split_once(' ')) else { continue };
            for path in lines.filter(|l| !l.is_empty()) {
                last.entry(path.into()).or_insert_with(|| (author.into(), at.parse::<u64>().unwrap_or_default() * 1000));
            }
        }
        Ok(last)
    }

    /* ===== The first time ===== */

    /// The files stay where they are the whole time: what is new is what Git knows about them.
    fn set_up(&self) -> Result<(), Error> {
        let before = self.commit(REF)?;
        if before.is_some() {
            self.must_be_ours(REF)?;
        }
        let _ = self.git.try_run(&["worktree", "prune"])?;
        let mine = if self.has_files() {
            let scratch = self.scratch()?;
            let g = self.aside(&scratch);
            self.record(&g, &self.choose(&g)?.0)?;
            Some(self.new_commit(&g.run(&["write-tree"])?, &[], &self.first_message())?)
        } else {
            None
        };
        // Turned on before in this computer: that had its own changes.
        let joined = match (&mine, &before) {
            (Some(m), Some(b)) => match self.join(m, b)? {
                Join::Merged(tree) => Some(self.merged(&tree, m, b)?),
                Join::Conflicts(paths) => {
                    return Err(Error::Sync(say!(
                        "La rama «{BRANCH}» de esta computadora y la carpeta tienen distinto: {}. No toqué nada.",
                        "The branch `{BRANCH}` of this computer and the folder differ in: {}. Nothing was touched.",
                        paths.join(", ")
                    )));
                }
                _ => None,
            },
            _ => None,
        };
        let start = mine.clone().or(before.clone()).map_or_else(|| self.there(), |c| Ok(Some(c)))?;
        let Some(start) = start else {
            return Err(Error::Sync(say!(
                "Este proyecto todavía no tiene «{FOLDER}». Prepáralo primero: `ai-orchestra init`.",
                "This project has no `{FOLDER}` yet. Prepare it first: `ai-orchestra init`."
            )));
        };
        if let Some(b) = &before {
            self.git.run(&["update-ref", BEFORE, b])?;
        }
        self.git.run(&["update-ref", REF, &start])?;
        if let Err(e) = self.attach(mine.is_some()).and_then(|()| joined.as_ref().map_or(Ok(()), |j| self.advance(j))) {
            self.detach(mine.is_some());
            let _ = match &before {
                Some(b) => self.git.try_run(&["update-ref", REF, b]),
                None => self.git.try_run(&["update-ref", "-d", REF]),
            };
            return Err(e);
        }
        if mine.is_some() {
            self.git.run(&["update-ref", PENDING, REF])?;
        }
        self.mark_seen()
    }

    /// Makes the folder a worktree. Git only does it in an empty one, so it is made next to it and only its mark moves.
    fn attach(&self, has_files: bool) -> Result<(), Error> {
        if !has_files {
            return self.git.run(&["worktree", "add", "-q", &self.folder.to_string_lossy(), BRANCH]).map(drop);
        }
        let side = tempfile::Builder::new().prefix(".ai-orchestra.").tempdir_in(&self.root).map_err(failed)?;
        let place = side.path().join(BRANCH);
        self.git.run(&["worktree", "add", "-q", "--no-checkout", &place.to_string_lossy(), BRANCH])?;
        fs::rename(place.join(".git"), self.folder.join(".git")).map_err(failed)?;
        self.git.run(&["worktree", "repair", &self.folder.to_string_lossy()])?;
        self.inner.run(&["read-tree", "HEAD"])?;
        let _ = self.inner.try_run(&["update-index", "-q", "--refresh"])?;
        Ok(())
    }

    fn detach(&self, has_files: bool) {
        if has_files {
            let _ = fs::remove_file(self.folder.join(".git"));
        }
        let _ = self.git.try_run(&["worktree", "prune"]);
    }

    /* ===== The other branches ===== */

    fn current(&self) -> Result<Option<String>, Error> {
        self.git.try_run(&["symbolic-ref", "-q", "--short", "HEAD"])
    }

    /// The branch the person is on, if it has its own copy: then the files of the folder are also of that branch.
    fn paused(&self) -> Result<Option<String>, Error> {
        let has = self.git.try_run(&["rev-parse", "-q", "--verify", &format!("HEAD:{FOLDER}")])?.is_some();
        Ok(if has { Some(self.current()?.unwrap_or_else(|| "HEAD".into())) } else { None })
    }

    fn carried(&self) -> Result<Vec<String>, Error> {
        let all = self.git.run(&["for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads"])?;
        let all: Vec<&str> = all.lines().filter(|b| *b != BRANCH).collect();
        let asked: String = all.iter().map(|b| format!("refs/heads/{b}:{FOLDER}\n")).collect();
        let has = self.git.ids(&asked)?;
        Ok(all.into_iter().zip(has).filter(|(_, id)| id.is_some()).map(|(b, _)| b.to_string()).collect())
    }

    /// The same commit without the folder. What the person had ready to commit stays ready.
    fn take_out(&self, branch: &str, is_current: bool) -> Result<(), Error> {
        let name = format!("refs/heads/{branch}");
        let before = self.git.run(&["rev-parse", "--verify", &name])?;
        // Byte by byte: the name of a file may not be text.
        let listed = self.git.bytes(&["ls-tree", "-z", &before])?;
        let ours = format!("\t{FOLDER}\0");
        let rest: Vec<u8> = listed.split_inclusive(|b| *b == 0).filter(|l| !l.ends_with(ours.as_bytes())).flatten().copied().collect();
        let tree = self.git.feed(&["mktree", "-z"], &rest)?.ok().map_err(|e| git::strange(&e))?;
        let l = self.project.language();
        let message = write_in!(
            l,
            "Saca {FOLDER}/: ahora vive en la rama {BRANCH}\n\nPara verla sin AI Orchestra: git worktree add {FOLDER} {BRANCH}\n",
            "Take {FOLDER}/ out: it now lives in the branch {BRANCH}\n\nTo see it without AI Orchestra: git worktree add {FOLDER} {BRANCH}\n"
        );
        let new = self.new_commit(&tree, &[&before], &message)?;
        self.git.run(&["update-ref", "-m", "ai-orchestra: take the folder out", &name, &new, &before])?;
        if is_current && let Err(e) = self.git.run(&["rm", "-r", "-q", "-f", "--cached", "--ignore-unmatch", "--", FOLDER]) {
            self.git.run(&["update-ref", &name, &before, &new])?;
            return Err(e);
        }
        Ok(())
    }

    /// Only in this computer. While a branch has its own copy it isn't ignored: that way Git refuses to go to that branch
    /// instead of writing over the folder.
    fn ignore(&self) -> Result<(), Error> {
        let file = self.common.join("info/exclude");
        let text = fs::read_to_string(&file).unwrap_or_default();
        // Without a slash at the end, which would leave out the symlinks of the other worktrees.
        let line = format!("/{FOLDER}");
        if text.lines().any(|l| l.trim() == line) {
            return Ok(());
        }
        let break_ = if text.is_empty() || text.ends_with('\n') { "" } else { "\n" };
        files::replace(&file, &format!("{text}{break_}{line}\n")).map_err(failed)
    }

    /// Where each one is, and its branch.
    fn worktrees(&self) -> Result<Vec<(PathBuf, Option<String>)>, Error> {
        let list = self.git.run(&["worktree", "list", "--porcelain"])?;
        let one = |block: &str| {
            let of = |key: &str| block.lines().find_map(|l| l.strip_prefix(key));
            let path = Path::new(of("worktree ")?).canonicalize().ok()?;
            Some((path, of("branch refs/heads/").map(String::from)))
        };
        Ok(list.split("\n\n").filter_map(one).collect())
    }

    /// Some agents work in another worktree of the project. Git doesn't open the same branch twice, so they get a symlink.
    fn link(&self) -> Result<(), Error> {
        #[cfg(unix)]
        for (path, branch) in self.worktrees()? {
            let place = path.join(FOLDER);
            if path != self.root && branch.as_deref() != Some(BRANCH) && place.symlink_metadata().is_err() {
                // Without it nothing breaks, and that folder may be of someone else.
                let _ = std::os::unix::fs::symlink(&self.folder, place);
            }
        }
        Ok(())
    }
}

/// What the app writes for itself: the same name in every computer with something else inside, or a copy that is half done.
fn is_of_this_computer(path: &str) -> bool {
    path.starts_with(&format!("{}/{}", runs::FOLDER, runs::PRINTS))
        || path.starts_with("cuaderno/vitrina/") && path.split('/').any(|part| part.ends_with(showcase::HALF_DONE))
}

fn has_a_copy(branch: &str) -> Error {
    Error::Sync(say!(
        "La rama «{branch}» todavía tiene su propia copia de «{FOLDER}». Sácala primero de ahí.",
        "The branch `{branch}` still has its own copy of `{FOLDER}`. Take it out of there first."
    ))
}

fn failed(e: std::io::Error) -> Error {
    Error::Sync(say!("No pude leer o escribir un archivo: {}", "Couldn't read or write a file: {}", e))
}

/// What Git separates with zeros.
fn pieces(out: &[u8]) -> Vec<String> {
    out.split(|b| *b == 0).filter(|p| !p.is_empty()).map(|p| with_slashes(Path::new(&*String::from_utf8_lossy(p)))).collect()
}
