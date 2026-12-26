//! The Git of this computer: it already knows who the person is, so no key goes through here. It never asks for anything,
//! never waits forever and never runs the hooks of the project, which are made for its code.

use crate::language::say;
use crate::model::Error;
use std::ffi::OsString;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};

/// The first one that can join two versions without touching any file.
const OLDEST: (u32, u32) = (2, 38);
const PATIENCE: Duration = Duration::from_secs(90);

pub struct Git {
    dir: PathBuf,
    env: Vec<(&'static str, OsString)>,
}

pub struct Said {
    pub code: Option<i32>,
    pub out: Vec<u8>,
    pub err: String,
}

pub enum Pushed {
    Done,
    /// Someone else uploaded first.
    Late,
}

impl Said {
    /// What it answered or, if it failed, why.
    pub fn ok(self) -> Result<String, String> {
        if self.code == Some(0) { Ok(text(&self.out)) } else { Err(self.err) }
    }
}

fn text(out: &[u8]) -> String {
    String::from_utf8_lossy(out).trim_end_matches(['\n', '\r']).to_string()
}

pub fn check_version() -> Result<(), Error> {
    let said = Command::new("git").arg("--version").output().ok().filter(|o| o.status.success());
    let Some(said) = said.map(|o| text(&o.stdout)) else {
        return Err(Error::Sync(say!("Para esto hace falta Git, y no está instalado.", "This needs Git, and it isn't installed.")));
    };
    let numbers: Vec<u32> = said.split(|c: char| !c.is_ascii_digit()).filter_map(|n| n.parse().ok()).collect();
    if let [a, b, ..] = numbers[..]
        && (a, b) < OLDEST
    {
        let (x, y) = OLDEST;
        return Err(Error::Sync(say!(
            "Tienes Git {a}.{b}, y para esto hace falta la {x}.{y} o una más nueva.",
            "You have Git {a}.{b}, and this needs {x}.{y} or a newer one."
        )));
    }
    Ok(())
}

/// Something that shouldn't happen. Its last line says the most, without any password that an address could have.
pub fn strange(said: &str) -> Error {
    let last = said.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("?");
    let last = last.split(' ').map(without_password).collect::<Vec<_>>().join(" ");
    Error::Sync(say!("Git no pudo hacerlo: {last}", "Git couldn't do it: {last}"))
}

fn without_password(address: &str) -> String {
    let Some((start, rest)) = address.split_once("://") else { return address.into() };
    let host = rest.find('/').unwrap_or(rest.len());
    match rest[..host].rfind('@') {
        Some(at) => format!("{start}://{}", &rest[at + 1..]),
        None => address.into(),
    }
}

/// `github.com/ana/taller`, however it was written.
pub fn plain_address(address: &str) -> String {
    let clean = without_password(address.trim());
    let clean = clean.strip_suffix(".git").unwrap_or(&clean);
    let clean = clean.split_once("://").map_or(clean, |(_, rest)| rest);
    match clean.split_once('@') {
        Some((_, rest)) => rest.replacen(':', "/", 1),
        None => clean.into(),
    }
}

impl Git {
    pub fn at(dir: &Path) -> Self {
        Self { dir: dir.into(), env: vec![] }
    }

    /// Over a folder that isn't of the repository, with an index of its own.
    pub fn over(repository: &Path, folder: &Path, index: &Path) -> Self {
        let env = vec![("GIT_DIR", repository.into()), ("GIT_WORK_TREE", folder.into()), ("GIT_INDEX_FILE", index.into())];
        Self { dir: folder.into(), env }
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut c = Command::new("git");
        // Whoever opened the app could be a hook of Git, with its own ideas of where everything is.
        for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_PREFIX", "GIT_NAMESPACE", "GIT_OBJECT_DIRECTORY"]
        {
            c.env_remove(name);
        }
        c.args(["-c", "core.hooksPath=/dev/null", "-c", "core.quotePath=false", "-c", "merge.directoryRenames=false"]);
        c.args(["-c", "core.fsmonitor=false", "-c", "gc.auto=0", "-c", "advice.detachedHead=false"]);
        // Its messages are read below.
        c.args(args).current_dir(&self.dir).env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0").env("GIT_OPTIONAL_LOCKS", "0");
        c.envs(self.env.iter().map(|(k, v)| (*k, v)));
        c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        c
    }

    pub fn feed(&self, args: &[&str], input: &[u8]) -> Result<Said, Error> {
        let mut child = self.command(args).stdin(Stdio::piped()).spawn().map_err(super::failed)?;
        let mut stdin = child.stdin.take();
        let out = std::thread::scope(|s| {
            // At the same time: with a lot of text, each one could be waiting for the other.
            s.spawn(move || stdin.take().map(|mut i| i.write_all(input)));
            child.wait_with_output()
        });
        let o = out.map_err(super::failed)?;
        Ok(Said { code: o.status.code(), out: o.stdout, err: String::from_utf8_lossy(&o.stderr).into_owned() })
    }

    pub fn bytes(&self, args: &[&str]) -> Result<Vec<u8>, Error> {
        let said = self.feed(args, b"")?;
        if said.code == Some(0) { Ok(said.out) } else { Err(strange(&said.err)) }
    }

    pub fn run(&self, args: &[&str]) -> Result<String, Error> {
        self.bytes(args).map(|b| text(&b))
    }

    /// `None` if it says no, which is an answer.
    pub fn try_run(&self, args: &[&str]) -> Result<Option<String>, Error> {
        Ok(self.feed(args, b"")?.ok().ok())
    }

    /// The id of each object, one per line. `None` for the ones that don't exist.
    pub fn ids(&self, names: &str) -> Result<Vec<Option<String>>, Error> {
        if names.is_empty() {
            return Ok(vec![]);
        }
        let out = self.feed(&["cat-file", "--batch-check=%(objectname)"], names.as_bytes())?.ok().map_err(|e| strange(&e))?;
        Ok(out.lines().map(|l| (!l.contains(' ')).then(|| l.to_string())).collect())
    }

    /// The content of each one, or `None` if it isn't a file.
    pub fn blobs(&self, ids: &[&str]) -> Result<Vec<Option<Vec<u8>>>, Error> {
        let asked: String = ids.iter().map(|i| format!("{i}\n")).collect();
        let said = self.feed(&["cat-file", "--batch"], asked.as_bytes())?;
        if said.code != Some(0) {
            return Err(strange(&said.err));
        }
        let (mut rest, mut all) = (&said.out[..], vec![]);
        // `id type size`, and then that many bytes.
        while let Some(end) = rest.iter().position(|b| *b == b'\n') {
            let head = String::from_utf8_lossy(&rest[..end]).into_owned();
            let mut head = head.split(' ').skip(1);
            let is_file = head.next() == Some("blob");
            let size: usize = head.next().and_then(|n| n.parse().ok()).ok_or_else(|| strange("cat-file"))?;
            let body = rest.get(end + 1..end + 1 + size).ok_or_else(|| strange("cat-file"))?;
            all.push(is_file.then(|| body.to_vec()));
            rest = rest.get(end + size + 2..).unwrap_or_default();
        }
        if all.len() == ids.len() { Ok(all) } else { Err(strange("cat-file")) }
    }

    /// Joins two versions without touching any file. The tree, and which files clash.
    pub fn merge(&self, a: &str, b: &str) -> Result<(String, Vec<String>), Error> {
        let said = self.feed(&["merge-tree", "--write-tree", "-z", "--name-only", "--no-messages", a, b], b"")?;
        if !matches!(said.code, Some(0 | 1)) {
            return Err(strange(&said.err));
        }
        let mut parts = super::pieces(&said.out).into_iter();
        let tree = parts.next().ok_or_else(|| strange("merge-tree"))?;
        let conflicts: Vec<String> = parts.collect();
        // It says 1 with a clash, and then it names at least one.
        if (said.code == Some(1)) == conflicts.is_empty() { Err(strange(&said.err)) } else { Ok((tree, conflicts)) }
    }

    /* ===== The network ===== */

    /// Whether what was asked for exists there.
    pub fn fetch(&self, remote: &str, what: &str) -> Result<bool, Error> {
        let mut last = Error::Offline;
        // On some networks one of the two kinds of address never answers.
        for kind in ["-4", "-6"] {
            let args = ["fetch", kind, "-q", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--no-auto-maintenance"];
            let said = self.far(&[&args[..], &[remote, what]].concat())?;
            if said.code == Some(0) {
                return Ok(true);
            }
            if said.err.contains("couldn't find remote ref") {
                return Ok(false);
            }
            last = why_not(&said.err, false);
            if !matches!(last, Error::Offline) {
                break;
            }
        }
        Err(last)
    }

    /// Never by force. It is called after a fetch, so the online repository can be read.
    pub fn push(&self, remote: &str, branch: &str) -> Result<Pushed, Error> {
        let mut last = Error::Offline;
        for kind in ["-4", "-6"] {
            let args = ["push", kind, "--porcelain", "--no-verify", "--no-signed", "--no-follow-tags", "--recurse-submodules=no"];
            let said = self.far(&[&args[..], &[remote, &format!("{branch}:{branch}")]].concat())?;
            if said.code == Some(0) {
                return Ok(Pushed::Done);
            }
            let out = text(&said.out);
            if out.contains("[rejected]") {
                return Ok(Pushed::Late);
            }
            last = if out.contains("[remote rejected]") { Error::NoAccess { push: true } } else { why_not(&said.err, true) };
            if !matches!(last, Error::Offline) {
                break;
            }
        }
        Err(last)
    }

    fn far(&self, args: &[&str]) -> Result<Said, Error> {
        let slow = ["-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=20", "-c", "credential.interactive=false"];
        let mut c = self.command(&[&slow[..], args].concat());
        // Nobody is there to answer: without a session, it fails.
        c.env("GIT_ASKPASS", "false").env("SSH_ASKPASS", "false").env("SSH_ASKPASS_REQUIRE", "force").env("GCM_INTERACTIVE", "never");
        let own_ssh = std::env::var_os("GIT_SSH_COMMAND").is_some()
            || std::env::var_os("GIT_SSH").is_some()
            || self.try_run(&["config", "core.sshCommand"])?.is_some();
        if !own_ssh {
            c.env("GIT_SSH_COMMAND", "ssh -oBatchMode=yes -oConnectTimeout=15");
        }
        let mut child = c.spawn().map_err(super::failed)?;
        let (done, wait) = channel();
        let read = |mut from: Box<dyn Read + Send>, is_out: bool| {
            let done = done.clone();
            std::thread::spawn(move || {
                let mut all = vec![];
                let _ = from.read_to_end(&mut all);
                let _ = done.send((is_out, all));
            });
        };
        if let (Some(out), Some(err)) = (child.stdout.take(), child.stderr.take()) {
            read(Box::new(out), true);
            read(Box::new(err), false);
        }
        let start = Instant::now();
        let (mut out, mut err) = (vec![], vec![]);
        for _ in 0..2 {
            match wait.recv_timeout(PATIENCE.saturating_sub(start.elapsed())) {
                Ok((true, all)) => out = all,
                Ok((false, all)) => err = all,
                Err(_) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(Error::Offline);
                }
            }
        }
        let code = child.wait().map_err(super::failed)?.code();
        Ok(Said { code, out, err: String::from_utf8_lossy(&err).into_owned() })
    }
}

/// Git has no codes for this, so it is taken from what it says, always in English.
fn why_not(said: &str, push: bool) -> Error {
    const NO: [&str; 14] = [
        "unable to get password",
        "Authentication failed",
        "could not read Username",
        "could not read Password",
        "Permission denied",
        "Permission to ",
        "Host key verification failed",
        "Repository not found",
        "repository not found",
        "not found",
        "access rights",
        "does not appear to be a git repository",
        "error: 401",
        "error: 403",
    ];
    const FAR: [&str; 9] = [
        "Could not resolve",
        "Couldn't connect",
        "Failed to connect",
        "timed out",
        "Connection refused",
        "Connection reset",
        "Network is unreachable",
        "No route to host",
        "Operation too slow",
    ];
    // Without a connection, SSH also says that about the access rights.
    let far = FAR.iter().any(|x| said.contains(x));
    match NO.iter().any(|x| said.contains(x)) {
        true if !far => Error::NoAccess { push },
        false if !far => strange(said),
        _ => Error::Offline,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_never_shows_a_password() {
        for a in ["https://ana:clave@github.com/ana/taller.git", "git@github.com:ana/taller.git", "ssh://git@github.com/ana/taller"] {
            assert_eq!(plain_address(a), "github.com/ana/taller", "{a}");
        }
        assert_eq!(plain_address("/tmp/uno.git"), "/tmp/uno");
        let e = strange("algo\nfatal: unable to access 'https://ana:clave@x.org/a.git/': raro\n").to_string();
        assert!(e.contains("raro") && !e.contains("clave"), "{e}");
    }

    #[test]
    fn tells_a_bad_connection_from_a_closed_door() {
        let far = "fatal: unable to access 'https://github.com/a/b/': Could not resolve host: github.com";
        let ssh = "ssh: connect to host github.com port 22: Network is unreachable\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights";
        for x in [far, ssh] {
            assert!(matches!(why_not(x, true), Error::Offline), "{x}");
        }
        let door = "fatal: could not read Username for 'https://github.com': terminal prompts disabled";
        let no = "remote: Permission to a/b.git denied to ana.\nfatal: unable to access 'https://github.com/a/b/': The requested URL returned error: 403";
        let nobody = "error: unable to read askpass response from 'false'\nfatal: unable to get password from user";
        for x in [door, no, nobody] {
            assert!(matches!(why_not(x, true), Error::NoAccess { push: true }), "{x}");
        }
        assert!(matches!(why_not("fatal: raro", false), Error::Sync(_)));
    }
}
