use super::*;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Instant;

static MADE: AtomicU32 = AtomicU32::new(0);
const SIZE: Size = Size { cols: 80, rows: 24 };

/// A folder of its own, and a shell without the settings of whoever runs the tests.
struct Place(PathBuf);

impl Place {
    fn new() -> Self {
        let folder = std::env::temp_dir().join(format!("terminal-{}-{}", std::process::id(), MADE.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&folder).unwrap();
        Self(folder.canonicalize().unwrap())
    }

    fn open(&self, all: &Terminals) -> Seen {
        let mut c = CommandBuilder::new("/bin/bash");
        // Without the history of `!`: the bash of a Mac looks for it in `$!;`.
        c.args(["--noprofile", "--norc", "+H", "-i"]);
        c.cwd(&self.0);
        c.env("PS1", "$ ");
        c.env("TERM", "xterm-256color");
        let (tell, said) = channel();
        let id = all.open_with(&self.0, c, SIZE, move |s| drop(tell.send(s))).unwrap();
        Seen::of(all, id, said)
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Seen {
    id: u32,
    leader: Pid,
    said: Receiver<Said>,
    text: String,
    asks: bool,
    ended: Option<(u32, Option<String>)>,
    stopped: bool,
}

impl Seen {
    fn of(all: &Terminals, id: u32, said: Receiver<Said>) -> Self {
        let leader = lock(&all.open).all.get(&id).map_or(Pid::from_raw(0), |t| t.leader);
        Seen { id, leader, said, text: String::new(), asks: false, ended: None, stopped: false }
    }

    /// Draws what arrives until `done`.
    fn until(&mut self, all: &Terminals, what: &str, done: impl Fn(&Self) -> bool) {
        let limit = Instant::now() + Duration::from_secs(10);
        while !done(self) {
            assert!(Instant::now() < limit, "never: {what}\n{}", self.text);
            match self.said.recv_timeout(Duration::from_millis(50)) {
                Ok(Said::Wrote(b)) => {
                    self.text += &String::from_utf8_lossy(&b);
                    all.drawn(self.id, b.len());
                }
                Ok(Said::Asks(now)) => self.asks = now,
                Ok(Said::Ended { code, signal, stopped }) => (self.ended, self.stopped) = (Some((code, signal)), stopped),
                Err(_) => {}
            }
        }
    }

    fn says(&mut self, all: &Terminals, text: &str) {
        self.until(all, text, |s| s.text.contains(text));
    }
}

fn running(leader: Pid) -> usize {
    session::members(&[leader]).len()
}

fn wait_until(what: &str, done: impl Fn() -> bool) {
    let limit = Instant::now() + Duration::from_secs(5);
    while !done() {
        assert!(Instant::now() < limit, "never: {what}");
        thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn it_opens_in_the_folder_of_the_project_and_answers() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    all.write(seen.id, "pwd; echo \"ñandú-$((40 + 2))\"\r");
    seen.says(&all, "ñandú-42");
    assert!(seen.text.contains(place.0.to_str().unwrap()), "{}", seen.text);
    all.close_all();
}

#[test]
fn it_knows_its_size_when_it_changes() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    all.resize(seen.id, Size { cols: 101, rows: 33 });
    all.write(seen.id, "stty size\r");
    seen.says(&all, "33 101");
    // A panel that is hidden.
    all.resize(seen.id, Size { cols: 0, rows: 0 });
    all.write(seen.id, "echo wid''e; stty size\r");
    seen.says(&all, "wide");
    all.close_all();
}

#[test]
fn control_c_stops_what_runs_and_not_the_shell() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    all.write(seen.id, "echo read''y; sleep 300\r");
    seen.says(&all, "ready");
    wait_until("sleep", || running(seen.leader) == 2);
    all.write(seen.id, "\x03");
    all.write(seen.id, "echo ali''ve\r");
    seen.says(&all, "alive");
    assert_eq!(running(seen.leader), 1);
    all.close_all();
}

#[test]
fn nothing_is_left_when_it_closes() {
    let (all, place, other) = (Terminals::default(), Place::new(), Place::new());
    let (mut seen, stays) = (place.open(&all), other.open(&all));
    // In front, behind, paused, one that doesn't listen, and one that another started.
    all.write(seen.id, "sleep 301 & sleep 302 & kill -STOP $!; (trap '' HUP; sleep 303; sleep 304) & nohup sleep 305 >/dev/null 2>&1 & echo read''y; bash -c 'sleep 306; :'\r");
    seen.says(&all, "ready");
    wait_until("all of them", || running(seen.leader) >= 8);
    let began = Instant::now();
    all.close_project(&place.0);
    wait_until("nothing left", || running(seen.leader) == 0);
    assert!(began.elapsed() < Duration::from_secs(4));
    seen.until(&all, "the end", |s| s.ended.is_some());
    assert_eq!(running(stays.leader), 1, "the other project goes on");
    all.close_all();
    wait_until("nothing left", || running(stays.leader) == 0);
}

#[test]
fn an_order_half_written_does_not_run_when_it_closes() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    seen.says(&all, "$ ");
    all.write(seen.id, "touch ran");
    seen.says(&all, "touch ran");
    all.close_all();
    wait_until("nothing left", || running(seen.leader) == 0);
    assert!(!place.0.join("ran").exists());
}

#[test]
fn leaving_the_shell_ends_what_it_left_behind() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    all.write(seen.id, "sleep 307 & exit\r");
    seen.until(&all, "the end", |s| s.ended.is_some());
    assert_eq!(running(seen.leader), 0);
    assert!(lock(&all.open).all.is_empty());
    // Nobody hears it, and nothing breaks.
    all.write(seen.id, "x");
    all.resize(seen.id, SIZE);
}

#[test]
fn a_program_waits_for_the_screen_and_can_still_be_stopped() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut seen = place.open(&all);
    all.write(seen.id, "yes\r");
    // Nobody draws.
    thread::sleep(Duration::from_millis(600));
    let sent: usize = seen.said.try_iter().map(|s| if let Said::Wrote(b) = s { b.len() } else { 0 }).sum();
    assert!(sent > 1000 && sent <= AHEAD + PACKET * 2, "{sent}");
    all.drawn(seen.id, sent);
    let began = Instant::now();
    all.write(seen.id, "\x03");
    all.write(seen.id, "echo sto''pped\r");
    seen.says(&all, "stopped");
    assert!(began.elapsed() < Duration::from_secs(1), "{:?}", began.elapsed());
    // And it closes even if the screen never drew the rest.
    all.write(seen.id, "yes\r");
    thread::sleep(Duration::from_millis(200));
    all.close_all();
    wait_until("nothing left", || running(seen.leader) == 0);
}

#[test]
fn a_folder_that_is_gone_says_so() {
    let all = Terminals::default();
    let said = all.open(Path::new("/this/is/not/here"), SIZE, |_| {}).unwrap_err();
    assert!(said.contains("ya no está"), "{said}");
}

impl Place {
    fn run(&self, all: &Terminals, text: &str) -> Seen {
        std::fs::write(self.0.join("a.sh"), text).unwrap();
        let (tell, said) = channel();
        let one = Script {
            id: "a.sh".into(),
            words: vec!["bash".into(), "a.sh".into()],
            folder: self.0.clone(),
            machine: None,
            input: None,
            adds: vec![],
        };
        let id = all.run_with(&self.0, one, None, SIZE, move |s| drop(tell.send(s))).unwrap();
        Seen::of(all, id, said)
    }
}

fn wait_for_end(all: &Terminals, seen: &mut Seen) -> (u32, Option<String>) {
    seen.until(all, "the end", |s| s.ended.is_some());
    seen.ended.clone().unwrap()
}

#[test]
fn a_script_runs_in_its_folder_and_says_how_it_ended() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut good = place.run(&all, "pwd; echo \"$TERM\"; echo last");
    assert_eq!(wait_for_end(&all, &mut good), (0, None));
    assert!(
        good.text.contains(place.0.to_str().unwrap()) && good.text.contains("xterm-256color") && good.text.contains("last"),
        "{}",
        good.text
    );
    let mut bad = place.run(&all, "echo no; exit 7");
    assert_eq!(wait_for_end(&all, &mut bad), (7, None));
    let gone = Script { id: "b".into(), words: vec!["./b.sh".into()], folder: place.0.clone(), machine: None, input: None, adds: vec![] };
    assert!(all.run_with(&place.0, gone, None, SIZE, |_| {}).is_err(), "it isn't there");
    assert!(lock(&all.open).all.is_empty());
}

#[test]
fn the_same_one_does_not_run_twice_and_the_shell_goes_apart() {
    let (all, place) = (Terminals::default(), Place::new());
    let shell = place.open(&all);
    let mut one = place.run(&all, "echo read''y; sleep 308");
    one.says(&all, "ready");
    let again = Script {
        id: "a.sh".into(),
        words: vec!["bash".into(), "a.sh".into()],
        folder: place.0.clone(),
        machine: None,
        input: None,
        adds: vec![],
    };
    assert!(all.run_with(&place.0, again, None, SIZE, |_| {}).unwrap_err().contains("ya está corriendo"));
    assert!(running(shell.leader) >= 1 && running(one.leader) >= 1);
    all.close_project(&place.0);
    assert_eq!((running(one.leader), running(shell.leader)), (0, 0));
}

#[test]
fn it_stops_as_with_control_c_and_what_does_not_listen_is_forced() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut one = place.run(&all, "echo read''y; sleep 309");
    one.says(&all, "ready");
    all.stop(one.id);
    let (code, signal) = wait_for_end(&all, &mut one);
    assert!(signal.is_some() || code == 130, "{code} {signal:?}");
    let mut deaf = place.run(&all, "trap '' INT HUP TERM; echo read''y; while :; do sleep 0.1; done");
    deaf.says(&all, "ready");
    all.stop(deaf.id);
    thread::sleep(Duration::from_millis(400));
    assert!(running(deaf.leader) >= 1);
    all.force(deaf.id);
    assert!(wait_for_end(&all, &mut deaf).1.is_some());
    assert_eq!(running(deaf.leader), 0);
}

#[test]
fn it_says_when_a_password_is_asked_for() {
    let (all, place) = (Terminals::default(), Place::new());
    let mut one = place.run(&all, "read -rp 'Seguro? ' a; read -rsp 'Clave: ' b; echo; echo \"len ${#b}\"; sleep 0.5");
    one.says(&all, "Seguro? ");
    thread::sleep(LOOK * 2);
    one.until(&all, "nothing pending", |_| true);
    assert!(!one.asks, "a question that is seen isn't a password");
    all.write(one.id, "s\r");
    one.until(&all, "it asks", |s| s.asks);
    all.write(one.id, "hunter2\r");
    one.says(&all, "len 7");
    one.until(&all, "not anymore", |s| !s.asks);
    assert!(!one.text.contains("hunter2"));
    assert_eq!(wait_for_end(&all, &mut one).0, 0);
}

#[test]
fn a_script_gets_what_the_person_has_in_their_shell_but_not_its_aliases() {
    let place = Place::new();
    // As the one of Ubuntu: it leaves if nobody is in front of it.
    let rc = "case $- in *i*) ;; *) return;; esac\nexport PATH=\"$HOME/nvm:$PATH\" LINES_TOO=$'one\\ntwo=2'\nalias bash='echo another'\necho hello\n";
    std::fs::write(place.0.join(".bashrc"), rc).unwrap();
    std::fs::write(place.0.join(".bash_profile"), ". ~/.bashrc\n").unwrap();
    let mut shell = CommandBuilder::new("/bin/bash");
    shell.env("HOME", &place.0);
    let environment = environment::ask(shell).unwrap();
    let get = |name: &str| environment.iter().find(|(n, _)| n == name).map(|(_, v)| v.to_str().unwrap().to_string());
    assert!(get("PATH").unwrap().starts_with(&format!("{}/nvm:", place.0.display())));
    assert_eq!(get("LINES_TOO").as_deref(), Some("one\ntwo=2"));
    assert_eq!(get("SHLVL"), None);

    let all = Terminals::default();
    std::fs::write(place.0.join("a.sh"), "echo \"it is $LINES_TOO\"").unwrap();
    let (tell, said) = channel();
    let one = Script {
        id: "a".into(),
        words: vec!["bash".into(), "a.sh".into()],
        folder: place.0.clone(),
        machine: None,
        input: None,
        adds: vec![],
    };
    let id = all.run_with(&place.0, one, Some(&environment), SIZE, move |s| drop(tell.send(s))).unwrap();
    let mut seen = Seen::of(&all, id, said);
    wait_for_end(&all, &mut seen);
    assert!(seen.text.contains("it is one\r\ntwo=2") && !seen.text.contains("another"), "{}", seen.text);
}

#[test]
fn a_shell_that_does_not_answer_is_left() {
    assert_eq!(environment::ask(CommandBuilder::new("/bin/true")), None);
}

#[test]
fn it_says_what_closing_would_stop() {
    let (all, place, other) = (Terminals::default(), Place::new(), Place::new());
    let shell = place.open(&all);
    shell_is_ready(&all, shell.id);
    assert_eq!(all.running(None), [], "a shell that waits isn't doing anything");
    all.write(shell.id, "sleep 314\r");
    let order = Running { id: shell.id, project: place.0.clone(), machine: None, what: What::Order("sleep".into()) };
    wait_until("the shell is busy", || all.running(None) == [order.clone()]);
    let mut one = other.run(&all, "echo read''y; sleep 315");
    one.says(&all, "ready");
    let script = Running { id: one.id, project: other.0.clone(), machine: None, what: What::Script("a.sh".into()) };
    assert_eq!(all.running(None), [order, script.clone()]);
    assert_eq!(all.running(Some(&other.0)), [script]);
    all.stop(one.id);
    wait_for_end(&all, &mut one);
    assert_eq!(all.running(Some(&other.0)), []);
}

/// While it starts, it may have something of its own in front.
fn shell_is_ready(all: &Terminals, id: u32) {
    wait_until("the shell waits", || {
        let open = lock(&all.open);
        let t = &open.all[&id];
        t.master.process_group_leader() == Some(t.leader.as_raw())
    });
}

#[test]
fn what_is_added_goes_after_what_the_person_has() {
    let (all, place) = (Terminals::default(), Place::new());
    let run = |id: &str, line: &str| {
        let words = ["bash", "-c", line].map(String::from).to_vec();
        let one = Script {
            id: id.into(),
            words,
            folder: place.0.clone(),
            machine: None,
            input: None,
            adds: vec![("PYTEST_ADDOPTS".into(), "--junitxml=x".into())],
        };
        let mine = vec![("PATH".into(), "/usr/bin:/bin".into()), ("PYTEST_ADDOPTS".into(), "-q".into())];
        let (tell, said) = channel();
        let id = all.run_with(&place.0, one, Some(&mine), SIZE, move |s| drop(tell.send(s))).unwrap();
        Seen::of(&all, id, said)
    };
    let mut seen = run("a", "echo \"<$PYTEST_ADDOPTS>\"");
    seen.until(&all, "the end", |s| s.ended.is_some());
    assert!(seen.text.contains("<-q --junitxml=x>") && !seen.stopped, "{}", seen.text);
    // One that listens to Control C and says that all went well still ran only a part.
    let mut seen = run("b", "trap 'exit 0' INT; echo on; while :; do sleep 0.05; done");
    seen.says(&all, "on");
    all.stop(seen.id);
    seen.until(&all, "the end", |s| s.ended.is_some());
    assert!(seen.ended == Some((0, None)) && seen.stopped);
}

#[test]
fn it_knows_where_the_person_is() {
    let (all, place) = (Terminals::default(), Place::new());
    std::fs::create_dir(place.0.join("sub")).unwrap();
    let shell = place.open(&all);
    shell_is_ready(&all, shell.id);
    all.write(shell.id, "cd sub\r");
    wait_until("it moves", || all.folder(shell.id) == Some(place.0.canonicalize().unwrap().join("sub")));
    assert_eq!(all.folder(9999), None);
}

#[test]
fn it_opens_the_one_of_the_person_and_forgets_it() {
    use std::os::unix::fs::PermissionsExt;
    let place = Place::new();
    let write = |name: &str, text: &str, mode| {
        let file = place.0.join(name);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, text).unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(mode)).unwrap();
        file
    };
    let names = ["kitty".to_string()];
    let bin = place.0.join("bin");
    let find = |path: &Path| outside::find_in(&names, Some(path.as_os_str()), Some(&place.0));
    write("bin/kitty", "", 0o644);
    assert_eq!(find(&bin), None, "it can't run");
    let own = write(".local/bin/kitty", "#!/bin/sh\npwd > \"$1\"\n", 0o755);
    assert_eq!(find(&bin), Some(own.clone()), "where the menu doesn't look");
    assert_eq!(outside::find_in(&names, Some("bin:.".as_ref()), None), None, "never one of where this was opened");
    assert_eq!(outside::find_in(&["~/.local/bin/kitty".into()], None, Some(&place.0)), Some(own.clone()));

    let there = place.0.join("where").display().to_string();
    outside::open(&own, std::slice::from_ref(&there), &bin).unwrap();
    assert_eq!(std::fs::read_to_string(there).unwrap().trim(), bin.canonicalize().unwrap().display().to_string());
    assert!(outside::open(&write("bin/bad", "#!/bin/sh\nexit 3\n", 0o755), &[], &bin).is_err());
}

#[test]
fn several_shells_live_at_once_and_each_one_closes_alone() {
    let (all, place, other) = (Terminals::default(), Place::new(), Place::new());
    let (mut one, mut two) = (place.open(&all), place.open(&all));
    std::fs::create_dir(place.0.join("inside")).unwrap();
    shell_is_ready(&all, one.id);
    shell_is_ready(&all, two.id);
    all.write(one.id, "cd inside && sleep 60\r");
    all.write(two.id, "echo still-$((40 + 2))\r");
    two.says(&all, "still-42");
    let busy = Shell { id: one.id, folder: Some(place.0.join("inside")), order: Some("sleep".into()) };
    let free = Shell { id: two.id, folder: Some(place.0.clone()), order: None };
    wait_until("each one says where it is", || all.shells(&place.0) == [busy.clone(), free.clone()]);
    assert_eq!(all.shells(&other.0), []);

    all.close_one(one.id);
    one.until(&all, "it ends", |s| s.ended.is_some());
    assert_eq!(running(one.leader), 0, "nothing of it is left");
    assert_eq!(all.shells(&place.0), [free]);
    all.write(two.id, "echo and-$((40 + 3))\r");
    two.says(&all, "and-43");
    all.close_all();
}

#[test]
fn what_runs_away_gets_its_file_and_ends_when_it_is_not_allowed_anymore() {
    let (all, place) = (Terminals::default(), Place::new());
    let file = place.0.join("it's $(a) file.sh");
    std::fs::write(&file, "echo from-the-file\nlast line\n").unwrap();
    let there = |id: &str, words: &[&str], input| Script {
        id: id.into(),
        words: words.iter().map(|w| w.to_string()).collect(),
        folder: place.0.clone(),
        machine: Some("frambuesa".into()),
        input,
        adds: vec![],
    };
    let run = |one: Script| {
        let (tell, said) = channel();
        let id = all.run_with(&place.0, one, None, SIZE, move |s| drop(tell.send(s))).unwrap();
        Seen::of(&all, id, said)
    };
    // It gets the file as if somebody wrote it, and nothing of its name runs.
    let mut given = run(there("a", &["cat"], Some(file)));
    assert_eq!(wait_for_end(&all, &mut given), (0, None));
    assert!(given.text.contains("echo from-the-file") && given.text.contains("last line"), "{}", given.text);

    let mut script = run(there("b", &["sh", "-c", "echo read''y; sleep 316"], None));
    script.says(&all, "ready");
    let shell = all.open_away(&place.0, "frambuesa", vec!["sleep".into(), "317".into()], SIZE, |_| {}).unwrap();
    let mine = place.open(&all);
    let away = || all.running(Some(&place.0)).into_iter().filter(|r| r.machine.is_some()).collect::<Vec<_>>();
    assert!(away().iter().any(|r| r.id == shell && r.what == What::Away && r.machine.as_deref() == Some("frambuesa")));
    assert_eq!(all.shells(&place.0).len(), 1, "only the ones of this computer say where they are");
    all.close_machine(&place.0, Some("other"), true, true);
    assert_eq!(away().len(), 2);
    all.close_machine(&place.0, Some("frambuesa"), true, false);
    assert_eq!(away().len(), 1);
    all.close_machine(&place.0, None, true, true);
    script.until(&all, "it ends", |s| s.ended.is_some());
    assert_eq!(running(script.leader), 0);
    assert!(running(mine.leader) >= 1, "the one of this computer goes on");
    all.close_all();
}
