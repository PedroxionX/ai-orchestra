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
        c.args(["--noprofile", "--norc", "-i"]);
        c.cwd(&self.0);
        c.env("PS1", "$ ");
        c.env("TERM", "xterm-256color");
        let (tell, said) = channel();
        let id = all.start(&self.0, c, SIZE, move |s| drop(tell.send(s))).unwrap();
        let leader = lock(&all.0).all[&id].leader;
        Seen { id, leader, said, text: String::new(), ended: false }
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
    ended: bool,
}

impl Seen {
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
                Ok(Said::Ended) => self.ended = true,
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
    seen.until(&all, "the end", |s| s.ended);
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
    seen.until(&all, "the end", |s| s.ended);
    assert_eq!(running(seen.leader), 0);
    assert!(lock(&all.0).all.is_empty());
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
fn each_project_has_one() {
    let (all, place) = (Terminals::default(), Place::new());
    let first = place.open(&all);
    let second = place.open(&all);
    wait_until("the first one ends", || running(first.leader) == 0);
    assert_eq!(running(second.leader), 1);
    assert_eq!(lock(&all.0).all.len(), 1);
    all.close_all();
}

#[test]
fn a_folder_that_is_gone_says_so() {
    let all = Terminals::default();
    let said = all.open(Path::new("/this/is/not/here"), SIZE, |_| {}).unwrap_err();
    assert!(said.contains("ya no está"), "{said}");
}
