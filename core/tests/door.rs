//! The connection between `ai-orchestra run` and the window, without running anything.
#![cfg(unix)]

use app_core::scripts::door::{Door, ask};
use app_core::scripts::{AgentText, Ask, Outcome, Refusal, Told};
use std::io::{BufRead, BufReader, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};

fn wrote(text: &str) -> Told {
    Told::Wrote { how: Outcome::Good, text: AgentText { text: text.into(), covered: 0, left_out: 0 }, runs: 0 }
}

fn one(id: &str) -> Ask {
    Ask { project: PathBuf::from("/a/project"), id: id.into() }
}

fn there(me: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(me.join("agents")).map_or(vec![], |all| all.map(|e| e.unwrap().path()).collect())
}

#[test]
fn it_is_only_for_this_account_and_leaves_nothing() {
    let me = tempfile::tempdir().unwrap();
    assert_eq!(ask(me.path(), &one("run.sh"), |_| ()), None, "no window");
    // One that ended badly.
    std::fs::create_dir(me.path().join("agents")).unwrap();
    drop(UnixListener::bind(me.path().join("agents/1.sock")).unwrap());
    assert_eq!(ask(me.path(), &one("run.sh"), |_| ()), None);

    let door = Door::open(me.path(), |a, tell| {
        assert_eq!(a.project, Path::new("/a/project"));
        tell(Told::Started);
        tell(Told::Waits);
        tell(wrote(&format!("con \"comillas\"\ny dos renglones de {}", a.id)));
    })
    .unwrap();
    let all = there(me.path());
    assert_eq!(all.len(), 1, "the other one was swept");
    let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!((mode(&all[0]), mode(&me.path().join("agents"))), (0o600, 0o700));

    let mut heard = vec![];
    let last = ask(me.path(), &one("a b.sh"), |t| heard.push(t.clone()));
    assert_eq!(heard, [Told::Started, Told::Waits]);
    assert_eq!(last, Some(wrote("con \"comillas\"\ny dos renglones de a b.sh")));

    // What isn't understood gets no answer, and it goes on listening.
    let mut other = UnixStream::connect(&all[0]).unwrap();
    other.write_all(b"rm -rf /\n").unwrap();
    let mut said = String::new();
    other.read_to_string(&mut said).unwrap();
    assert_eq!(said, "");
    assert!(ask(me.path(), &one("run.sh"), |_| ()).is_some());

    drop(door);
    assert!(there(me.path()).is_empty());
    assert_eq!(ask(me.path(), &one("run.sh"), |_| ()), None, "it closed");
}

#[test]
fn it_looks_for_the_window_that_has_the_project() {
    let me = tempfile::tempdir().unwrap();
    let door = Door::open(me.path(), |_, tell| tell(Told::Refused(Refusal::NotOpen))).unwrap();
    assert_eq!(ask(me.path(), &one("run.sh"), |_| ()), Some(Told::Refused(Refusal::NotOpen)));
    // Another window, that goes later in the order.
    let other = UnixListener::bind(me.path().join("agents/z.sock")).unwrap();
    let answer = std::thread::spawn(move || {
        let (mut one, _) = other.accept().unwrap();
        // As the window does: first it reads what they want.
        BufReader::new(&one).read_line(&mut String::new()).unwrap();
        one.write_all(b"\"started\"\n").unwrap();
        // And it closes.
    });
    let mut heard = 0;
    assert_eq!(ask(me.path(), &one("run.sh"), |_| heard += 1), Some(Told::Closed));
    assert_eq!(heard, 1);
    answer.join().unwrap();
    drop(door);
}
