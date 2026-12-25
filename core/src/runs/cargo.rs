//! What `cargo test` writes in the terminal. It leaves no report, so this is all there is.

use super::report::{Binary, From, Outcome, Report, Reported, Unloaded};

pub(super) fn starts(text: &str) -> Option<usize> {
    let mut at = 0;
    text.split_inclusive('\n').find_map(|line| {
        let start = at;
        at += line.len();
        let l = line.trim();
        (announced(l).is_some() || binary(l).is_some() || l.starts_with("error: could not compile ") || l.starts_with("test result: "))
            .then_some(start)
    })
}

/// `running 5 tests`
fn announced(line: &str) -> Option<usize> {
    let (n, rest) = line.strip_prefix("running ")?.split_once(' ')?;
    matches!(rest, "test" | "tests").then(|| n.parse().ok())?
}

/// `Running unittests src/lib.rs (target/debug/deps/app_core-ff2e55b6c1a3ba8c)` or `Doc-tests app_core`
fn binary(line: &str) -> Option<From> {
    if line.strip_prefix("Doc-tests ").is_some_and(|n| !n.contains(' ')) {
        return Some(From::Docs);
    }
    let (source, program) = line.strip_prefix("Running ")?.strip_suffix(')')?.rsplit_once(" (")?;
    let (unit, source) = source.strip_prefix("unittests ").map_or((false, source), |s| (true, s));
    if !source.ends_with(".rs") {
        return None;
    }
    let program = program.replace('\\', "/");
    let file = program.rsplit('/').next()?.trim_end_matches(".exe");
    let name = file.rsplit_once('-').map_or(file, |(n, _)| n).to_string();
    // The newer Cargo keeps each package in its own folder: `build/<package>/<hash>/out/`.
    let parts: Vec<&str> = program.rsplit('/').collect();
    let package = (parts.get(1) == Some(&"out") && parts.get(4) == Some(&"build")).then(|| parts[3].to_string());
    Some(From::Binary(Binary { source: source.replace('\\', "/"), name, package, unit }))
}

/// Where the reader is, inside what a program writes.
#[derive(PartialEq)]
enum Part {
    Tests,
    /// What each one that failed wrote.
    Told,
    /// The names of the ones that failed.
    Names,
}

struct Program {
    from: From,
    /// Where its tests start in the report.
    first: usize,
    part: Part,
    /// `test name ... ` and then what it wrote, before the result.
    waiting: Option<String>,
    told: Vec<(String, String)>,
    names: Vec<String>,
}

pub(super) fn read(text: &str) -> Report {
    let mut report = Report::default();
    let mut from = From::Binary(Binary::default());
    let mut program: Option<Program> = None;
    let (mut errors, mut error): (Vec<Unloaded>, Option<Unloaded>) = (vec![], None);
    let mut not_compiled = false;
    for line in text.lines() {
        let l = line.trim();
        let Some(p) = &mut program else {
            if let Some(b) = binary(l) {
                from = b;
            } else if announced(l).is_some() {
                program = Some(Program {
                    from: from.clone(),
                    first: report.tests.len(),
                    part: Part::Tests,
                    waiting: None,
                    told: vec![],
                    names: vec![],
                });
            } else if l.starts_with("error: could not compile ") {
                not_compiled = true;
                errors.extend(error.take());
            } else if l.is_empty() {
                errors.extend(error.take());
            } else if line.starts_with("error") && !about_the_run(line) {
                errors.extend(error.replace(Unloaded { file: String::new(), line: None, message: line.into() }));
            } else if let Some(e) = &mut error {
                if let (true, Some(place)) = (e.file.is_empty(), l.strip_prefix("--> ")) {
                    let mut parts = place.rsplitn(3, ':');
                    (_, e.line) = (parts.next(), parts.next().and_then(|n| n.parse().ok()));
                    e.file = parts.next().unwrap_or(place).replace('\\', "/");
                }
                e.message = format!("{}\n{}", e.message, line.trim_end());
            }
            continue;
        };
        if let Some(sums) = l.strip_prefix("test result: ") {
            finish(program.take().expect("it is open"), Some(sums), &mut report);
        } else if p.part != Part::Told && (binary(l).is_some() || announced(l).is_some()) {
            // It never said how it ended: it was stopped, or a test took the whole program down.
            finish(program.take().expect("it is open"), None, &mut report);
            from = binary(l).unwrap_or(from);
        } else {
            follow(p, line, &mut report.tests);
        }
    }
    if let Some(p) = program {
        finish(p, None, &mut report);
    }
    errors.extend(error);
    if not_compiled && report.tests.is_empty() {
        report.broken = errors;
        if report.broken.is_empty() {
            report.broken.push(Unloaded { file: String::new(), line: None, message: "could not compile".into() });
        }
    }
    report
}

/// Cargo says it after the tests, or when it gives up. It isn't about the code.
fn about_the_run(line: &str) -> bool {
    let what = line.strip_prefix("error: ").unwrap_or_default();
    what.starts_with("test failed, to rerun") || what.starts_with("aborting due to") || what.contains(" failed:")
}

fn follow(p: &mut Program, line: &str, tests: &mut Vec<Reported>) {
    let l = line.trim();
    match p.part {
        Part::Tests if l == "failures:" && p.waiting.is_none() => p.part = Part::Told,
        Part::Tests => {
            let whole = line.strip_prefix("test ").and_then(|t| t.rsplit_once(" ... "));
            match (whole, outcome(l)) {
                (Some((name, result)), _) => match outcome(result) {
                    Some(o) => tests.push(reported(&p.from, name, o)),
                    None => p.waiting = Some(name.split(" ... ").next().unwrap_or(name).into()),
                },
                // What it wrote may not end its line.
                (None, Some(o)) => tests.extend(p.waiting.take().map(|name| reported(&p.from, &name, o))),
                (None, None) => {}
            }
        }
        Part::Told => {
            if let Some(name) = l.strip_prefix("---- ").and_then(|t| t.strip_suffix(" stdout ----")) {
                p.told.push((plain(name), String::new()));
            } else if line == "failures:" {
                p.part = Part::Names;
            } else if let Some((_, text)) = p.told.last_mut() {
                *text += line;
                text.push('\n');
            } else if line.starts_with("    ") {
                // Nobody wrote anything: these are the names already.
                p.names.push(plain(l));
            }
        }
        Part::Names if !l.is_empty() => p.names.push(plain(l)),
        Part::Names => {}
    }
}

fn outcome(result: &str) -> Option<Outcome> {
    match result {
        "ok" => Some(Outcome::Passed),
        "FAILED" => Some(Outcome::Failed),
        r if r == "ignored" || r.starts_with("ignored, ") => Some(Outcome::Skipped),
        _ => None,
    }
}

fn plain(name: &str) -> String {
    name.trim().trim_end_matches(" - should panic").into()
}

fn reported(from: &From, name: &str, outcome: Outcome) -> Reported {
    Reported { from: from.clone(), name: plain(name), outcome, message: String::new(), detail: String::new() }
}

fn finish(mut p: Program, sums: Option<&str>, report: &mut Report) {
    p.names.extend(p.told.iter().map(|(n, _)| n.clone()));
    for name in p.names {
        // With `-q` only the ones that failed say their name.
        if !report.tests[p.first..].iter().any(|t| t.name == name) {
            report.tests.push(reported(&p.from, &name, Outcome::Failed));
        }
    }
    for t in &mut report.tests[p.first..] {
        if let Some((_, text)) = p.told.iter().find(|(n, _)| *n == t.name) {
            (t.message, t.detail) = (reason(text), text.trim().into());
        }
    }
    let Some(sums) = sums else {
        report.cut = true;
        return;
    };
    let sum = |what: &str| {
        let said = sums.split(['.', ';']).find_map(|s| s.trim().strip_suffix(what)?.trim().parse::<usize>().ok());
        said.unwrap_or(0)
    };
    let named = report.tests[p.first..].iter().filter(|t| t.outcome == Outcome::Passed).count();
    report.unnamed += sum("passed").saturating_sub(named);
    report.left_out += sum("filtered out");
}

/// What the panic says, without where it was nor how to see more.
fn reason(text: &str) -> String {
    let mut lines = text.lines().skip_while(|l| !l.contains(" panicked at "));
    let panic = lines.next().unwrap_or_default();
    let said: Vec<&str> = lines.take_while(|l| !l.starts_with("note: run with ") && !l.starts_with("stack backtrace:")).collect();
    let said = said.join("\n").trim().to_string();
    match (panic, said.is_empty()) {
        (_, false) => said,
        ("", true) => text.trim().into(),
        // Before Rust 1.73 it was all in one line.
        (one, true) => one.split_once(" panicked at ").map_or(one, |(_, t)| t).into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn short(r: &Report) -> Vec<(&str, Outcome)> {
        r.tests.iter().map(|t| (t.name.as_str(), t.outcome)).collect()
    }

    #[test]
    fn reads_every_program() {
        use Outcome::*;
        let r = read(include_str!("../../tests/reports/cargo.txt"));
        assert_eq!(
            short(&r),
            [
                ("igual", Passed),
                ("comun_dos", Passed),
                ("tests::luego", Skipped),
                ("partes::tests::en_partes", Passed),
                ("tests::regresa_error", Failed),
                ("tests::truena", Passed),
                ("tests::suma", Failed),
                ("igual", Passed),
                ("comun_uno", Passed),
                ("uno/src/lib.rs - (line 1)", Passed),
            ]
        );
        assert_eq!((r.unnamed, r.left_out, r.cut), (0, 0, false));
        assert_eq!(r.tests[4].message, "Error: \"malo\"");
        assert_eq!(r.tests[6].message, "assertion `left == right` failed: no suma\n  left: 2\n right: 3");
        assert!(r.tests[6].detail.starts_with("algo\n") && r.tests[6].detail.contains("uno/src/lib.rs:8:43"));
        let unit = Binary { source: "src/lib.rs".into(), name: "mi_uno".into(), package: Some("mi-uno".into()), unit: true };
        assert_eq!(r.tests[6].from, From::Binary(unit));
        assert_eq!(r.tests[9].from, From::Docs);
    }

    #[test]
    fn an_older_cargo_does_not_say_the_package() {
        let older = binary("Running tests/orden.rs (target/debug/deps/orden-290b03abf801d970)");
        let b = Binary { source: "tests/orden.rs".into(), name: "orden".into(), package: None, unit: false };
        assert_eq!(older, Some(From::Binary(b)));
    }

    #[test]
    fn without_names_it_only_counts_them() {
        let r = read(include_str!("../../tests/reports/cargo-q.txt"));
        assert_eq!(short(&r), [("tests::regresa_error", Outcome::Failed), ("tests::suma", Outcome::Failed)]);
        assert_eq!(r.unnamed, 7);
        assert!(r.tests[1].message.starts_with("assertion"));
    }

    #[test]
    fn what_a_test_writes_can_go_before_its_result() {
        let r = read(include_str!("../../tests/reports/cargo-nocapture.txt"));
        let failed: Vec<_> = r.tests.iter().filter(|t| t.outcome == Outcome::Failed).map(|t| t.name.as_str()).collect();
        assert_eq!((r.tests.len(), failed), (10, vec!["tests::regresa_error", "tests::suma"]));
        assert_eq!(r.unnamed, 0);
    }

    #[test]
    fn what_does_not_compile_says_where() {
        let r = read(include_str!("../../tests/reports/cargo-no-compila.txt"));
        assert!(r.tests.is_empty());
        let [b] = &r.broken[..] else { panic!("{:?}", r.broken) };
        assert_eq!((b.file.as_str(), b.line), ("uno/src/partes.rs", Some(3)));
        assert!(b.message.starts_with("error[E0425]: cannot find function `falta`") && b.message.contains("super::falta()"));
    }

    #[test]
    fn if_it_never_said_how_it_ended_it_is_cut() {
        let whole = include_str!("../../tests/reports/cargo.txt");
        let half = &whole[..whole.find("test tests::truena").unwrap()];
        let r = read(half);
        assert!(r.cut);
        assert_eq!(r.tests.len(), 5);
        // One took the program down, and the next ones did run.
        let down = "     Running unittests src/lib.rs (target/debug/deps/a-1)\n\nrunning 2 tests\ntest x ... ok\nerror: test failed, to rerun pass `-p a --lib`\n\nCaused by:\n  process didn't exit successfully (signal: 6, SIGABRT)\n     Running tests/b.rs (target/debug/deps/b-1)\n\nrunning 1 test\ntest y ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 3 filtered out; finished in 0.00s\n";
        let r = read(down);
        assert_eq!((short(&r), r.cut, r.left_out), (vec![("x", Outcome::Passed), ("y", Outcome::Passed)], true, 3));
        assert!(matches!(&r.tests[1].from, From::Binary(b) if b.source == "tests/b.rs"));
    }
}
