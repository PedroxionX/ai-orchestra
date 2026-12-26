//! Runs of tests: what is kept, where each test is, and what they say together. The reports in `reports/` are real.

mod common;

use app_core::notebook::Notebooks;
use app_core::runs::{
    CareZone, RunResult, SavedRun, Signal, Source, SuiteView, TestState, TestsRequest, TestsTask, care, clock, prepare, report, save,
    usual_pieces, view,
};
use app_core::{Project, watch};
use common::*;
use std::path::Path;
use std::sync::mpsc::channel;
use std::time::{Duration, SystemTime};

struct Case {
    project: tempfile::TempDir,
    personal: tempfile::TempDir,
}

impl Case {
    /// With the app's folder, unless it is said otherwise.
    fn new(files: &[(&str, &str)]) -> Self {
        let project = temp_project(files);
        write_files(project.path(), &[(".ai-orchestra/ajustes.toml", "formato = 1\n")]);
        Self { project, personal: tempfile::tempdir().unwrap() }
    }

    fn write(&self, path: &str, text: &str) {
        write_files(self.project.path(), &[(path, text)]);
    }

    fn project(&self) -> Project {
        open(&self.project)
    }

    fn try_save(&self, here: &str, text: &str) -> Result<SavedRun, String> {
        let text = text.replace("/proyecto", &self.project().root().display().to_string());
        let list = save(&self.project(), self.personal.path(), here, Source::Input(&mut text.as_bytes())).map_err(|e| e.to_string())?;
        Ok(list.into_iter().next().unwrap())
    }

    fn save(&self, here: &str, text: &str) -> SavedRun {
        self.try_save(here, text).unwrap()
    }

    fn left(&self, here: &str) -> Result<Vec<SavedRun>, String> {
        save(&self.project(), self.personal.path(), here, Source::Left).map_err(|e| e.to_string())
    }

    fn suite(&self, folder: &str) -> SuiteView {
        view(&self.project(), self.personal.path()).unwrap().suites.into_iter().find(|s| s.folder == folder).unwrap()
    }

    fn test(&self, folder: &str, name: &str) -> TestState {
        self.suite(folder).tests.into_iter().find(|t| t.name == name).unwrap_or_else(|| panic!("there is no {name}"))
    }

    fn care(&self) -> Vec<CareZone> {
        let p = self.project();
        care(&p, &view(&p, self.personal.path()).unwrap()).unwrap()
    }

    /// The text that gets copied, without tags.
    fn ask(&self, task: TestsTask, pieces: &[&str]) -> Result<String, String> {
        let library = Notebooks::open(self.personal.path().into(), Some(self.project.path())).library();
        let asked = TestsRequest { task, pieces: pieces.iter().map(|p| p.to_string()).collect() };
        let made = prepare(&self.project(), self.personal.path(), &library, &asked).map_err(|e| e.to_string())?;
        let why = format!("{:?}", made.preview);
        Ok(made.preview.plain.expect(&why))
    }

    fn kept(&self) -> Vec<String> {
        contents(self.project.path()).into_keys().filter(|f| f.starts_with(".ai-orchestra/pruebas/")).collect()
    }
}

/// Where a run is, as the project says it.
fn shown(r: &SavedRun) -> String {
    format!(".ai-orchestra/pruebas/{}", r.file.file_name().unwrap().to_str().unwrap())
}

/// Where each test ended up, with how it came out.
fn placed(r: &SavedRun) -> Vec<String> {
    let mut list = vec![];
    for f in &r.run.files {
        let path = f.path.as_deref().unwrap_or("?");
        list.extend(f.passed.iter().map(|t| format!("{path} {t} ok")));
        list.extend(f.skipped.iter().map(|t| format!("{path} {t} skipped")));
        list.extend(f.failed.iter().map(|t| format!("{path}:{} {} failed", t.line.unwrap_or(0), t.name)));
    }
    list
}

const RUST: [(&str, &str); 8] = [
    ("Cargo.toml", "[workspace]\nmembers = [\"uno\", \"dos\"]\n"),
    ("uno/Cargo.toml", "[package]\nname = \"mi-uno\"\n"),
    ("dos/Cargo.toml", "[package]\nname = \"mi-dos\"\n"),
    ("uno/src/lib.rs", "pub mod partes;\nmod tests { fn suma() {} fn truena() {} fn luego() {} fn regresa_error() {} }\n"),
    ("uno/src/partes.rs", "mod tests { fn en_partes() {} }\n"),
    ("dos/src/lib.rs", "pub fn y() {}\n"),
    ("uno/tests/orden.rs", "fn comun_uno() {}\nfn igual() {}\n"),
    ("dos/tests/orden.rs", "fn comun_dos() {}\nfn igual() {}\n"),
];
const CARGO: &str = include_str!("reports/cargo.txt");

/// A run of `cargo test` with these tests of `src/lib.rs`.
fn cargo(tests: &[(&str, bool)]) -> String {
    let line = |(name, ok): &(&str, bool)| format!("test tests::{name} ... {}\n", if *ok { "ok" } else { "FAILED" });
    let failed: Vec<&str> = tests.iter().filter(|t| !t.1).map(|t| t.0).collect();
    let told: String = failed
        .iter()
        .map(|n| format!("---- tests::{n} stdout ----\nthread 'tests::{n}' panicked at src/lib.rs:4:5:\nmal {n}\n\n"))
        .collect();
    let told = if failed.is_empty() {
        String::new()
    } else {
        format!("\nfailures:\n\n{told}\nfailures:\n    tests::{}\n", failed.join("\n    tests::"))
    };
    format!(
        "     Running unittests src/lib.rs (target/debug/deps/a-1f)\n\nrunning {} tests\n{}{told}\ntest result: {}. {} passed; {} failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n",
        tests.len(),
        tests.iter().map(line).collect::<String>(),
        if failed.is_empty() { "ok" } else { "FAILED" },
        tests.len() - failed.len(),
        failed.len()
    )
}

const ONE: [(&str, &str); 2] =
    [("Cargo.toml", "[package]\nname = \"a\"\n"), ("src/lib.rs", "mod tests { fn a() {} fn b() {} fn c() {} }\n")];

#[test]
fn each_test_of_rust_is_in_its_file() {
    let c = Case::new(&RUST);
    let r = c.save("", CARGO);
    assert_eq!(
        placed(&r),
        [
            "dos/tests/orden.rs comun_dos ok",
            "dos/tests/orden.rs igual ok",
            "uno/src/lib.rs doc ok",
            "uno/src/lib.rs tests::truena ok",
            "uno/src/lib.rs tests::luego skipped",
            "uno/src/lib.rs:0 tests::regresa_error failed",
            "uno/src/lib.rs:8 tests::suma failed",
            "uno/src/partes.rs partes::tests::en_partes ok",
            "uno/tests/orden.rs comun_uno ok",
            "uno/tests/orden.rs igual ok",
        ]
    );
    assert_eq!((r.run.passed(), r.run.failed(), r.run.skipped(), r.run.result()), (7, 2, 1, RunResult::Failed));
    assert_eq!(r.run.command.as_deref(), Some("cargo test"));
    // Run from inside one of its packages, it is still the same place.
    assert_eq!(c.save("uno", CARGO).run.folder, "");
}

#[test]
fn an_older_cargo_leaves_out_only_what_it_does_not_say() {
    // It doesn't name the package, so two files called the same are told apart by their functions.
    let older = as_before(CARGO);
    let c = Case::new(&RUST);
    let list = placed(&c.save("", &older));
    assert!(
        list.contains(&"uno/tests/orden.rs comun_uno ok".into()) && list.contains(&"dos/tests/orden.rs comun_dos ok".into()),
        "{list:?}"
    );
    assert!(list.contains(&"? orden > igual ok".into()), "{list:?}");
    assert!(list.contains(&"uno/src/partes.rs partes::tests::en_partes ok".into()), "{list:?}");
}

/// `(…/debug/build/mi-uno/6b7d/out/mi_uno-6b7d)` as it was before: `(target/debug/deps/mi_uno-6b7d)`.
fn as_before(text: &str) -> String {
    let line = |l: &str| match (l.split_once(" (/"), l.rsplit_once('/')) {
        (Some((start, _)), Some((_, name))) if l.contains("Running ") => format!("{start} (target/debug/deps/{name}"),
        _ => l.into(),
    };
    text.lines().map(line).collect::<Vec<_>>().join("\n")
}

#[test]
fn each_tool_says_where_a_test_is_in_its_own_way() {
    let c = Case::new(&[
        ("web/pytest.ini", ""),
        ("web/calc.py", "class Calc: pass\n"),
        ("web/tests/test_calc.py", "def test_cobra_por_noche(): pass\n"),
        ("web/tests/test_carga.py", ""),
    ]);
    let r = c.save("web", include_str!("reports/pytest.txt"));
    assert_eq!(
        placed(&r),
        [
            "web/tests/test_calc.py test_cero[1] ok",
            "web/tests/test_calc.py test_cero[2] ok",
            "web/tests/test_calc.py test_luego skipped",
            "web/tests/test_calc.py:14 TestCosa > test_dentro failed",
            "web/tests/test_calc.py:6 test_cobra_por_noche failed",
        ]
    );
    let r = c.save("web", include_str!("reports/pytest-carga.txt"));
    assert_eq!(
        (r.run.result(), r.run.broken[0].file.as_str(), r.run.broken[0].line),
        (RunResult::NotCompiled, "web/tests/test_carga.py", Some(1))
    );

    let c = Case::new(&[
        ("web/package.json", r#"{ "scripts": { "test": "vitest run" } }"#),
        ("web/src/dispo.test.ts", ""),
        ("web/src/carga.test.ts", ""),
        ("web/a.test.js", ""),
        ("web/carga.test.js", ""),
    ]);
    let r = c.save("web", include_str!("reports/vitest.txt"));
    assert_eq!(
        placed(&r),
        [
            "web/src/dispo.test.ts buscar > suma ok",
            "web/src/dispo.test.ts buscar > luego skipped",
            "web/src/dispo.test.ts:4 buscar > no regresa ocupados failed",
            "web/src/dispo.test.ts:8 suelta failed",
        ]
    );
    assert_eq!((r.run.broken[0].file.as_str(), r.run.broken[0].line), ("web/src/carga.test.ts", Some(1)));
    let r = c.save("web", include_str!("reports/node.txt"));
    assert_eq!(
        placed(&r),
        [
            "web/a.test.js grupo > uno ok",
            "web/a.test.js falta skipped",
            "web/a.test.js luego skipped",
            "web/a.test.js:2 grupo > dos failed",
            "web/a.test.js:3 suelta failed",
        ]
    );
    assert_eq!(r.run.broken[0].file, "web/carga.test.js");
}

#[test]
fn the_folder_is_the_one_of_the_tests_even_if_they_ran_from_another() {
    let c = Case::new(&[
        ("Cargo.toml", "[workspace]\n"),
        ("web/package.json", r#"{ "scripts": { "test": "node --test" } }"#),
        ("web/a.test.js", ""),
    ]);
    assert_eq!(c.save("", include_str!("reports/node.txt")).run.folder, "web");
    // Without any file to tell, it is the one where they ran.
    let one = r#"<testsuite name="s"><testcase classname="Nada" name="a"/></testsuite>"#;
    assert_eq!(c.save("", one).run.folder, "");
}

#[test]
fn says_which_one_broke_since_when_and_what_changed() {
    let c = Case::new(&ONE);
    let first = c.save("", &cargo(&[("a", true), ("b", true), ("c", false)]));
    assert_eq!(first.run.changed, None);
    c.write("src/lib.rs", "// otro\nmod tests { fn a() {} fn b() {} fn c() {} }\n");
    let second = c.save("", &cargo(&[("a", false), ("b", true), ("c", false)]));
    assert_eq!(second.run.changed.as_deref(), Some(&["src/lib.rs".to_string()][..]));

    let a = c.test("", "tests::a");
    assert_eq!((a.signal, a.since, a.passed_at), (Signal::Broke, second.run.at, Some(first.run.at)));
    assert_eq!((a.changed, a.line, a.message.as_deref()), (vec!["src/lib.rs".to_string()], Some(4), Some("mal a")));
    let fails = c.test("", "tests::c");
    assert_eq!((fails.signal, fails.since, fails.passed_at, fails.from_start), (Signal::Fails, first.run.at, None, true));
    assert_eq!(c.test("", "tests::b").signal, Signal::Passes);
    // The ones that need something go first.
    assert_eq!(c.suite("").tests.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["tests::a", "tests::c", "tests::b"]);
    assert!(!a.wavers && c.suite("").changed.is_empty());

    c.write("src/lib.rs", "// uno más\nmod tests { fn a() {} fn b() {} fn c() {} }\n");
    assert_eq!(c.suite("").changed, ["src/lib.rs"]);
}

#[test]
fn what_did_not_run_keeps_what_was_known() {
    let c = Case::new(&ONE);
    c.save("", &cargo(&[("a", true), ("b", false)]));
    c.save("", &cargo(&[("a", true)]));
    let b = c.test("", "tests::b");
    assert_eq!((b.signal, b.left_out), (Signal::Fails, true));
    assert!(!c.test("", "tests::a").left_out);

    // One that doesn't compile says nothing about any test: it isn't a failure of theirs.
    c.save("", include_str!("reports/cargo-no-compila.txt"));
    let s = c.suite("");
    assert_eq!((c.test("", "tests::a").came, c.test("", "tests::b").came), ("pp-".into(), "f--".into()));
    assert_eq!(s.runs.iter().map(|r| r.result).collect::<Vec<_>>(), [RunResult::Failed, RunResult::Passed, RunResult::NotCompiled]);
    assert_eq!(s.last.as_ref().unwrap().result, RunResult::NotCompiled);
    assert_eq!(c.test("", "tests::a").signal, Signal::Passes);

    // It was removed, or it has another name.
    c.write("src/lib.rs", "mod tests { fn a() {} }\n");
    assert!(c.suite("").tests.iter().all(|t| t.name != "tests::b"));
}

#[test]
fn a_test_that_fails_now_and_then_is_told_apart() {
    let c = Case::new(&ONE);
    c.save("", &cargo(&[("a", true), ("b", true)]));
    c.save("", &cargo(&[("a", false), ("b", true)]));
    assert!(c.test("", "tests::a").wavers && !c.test("", "tests::b").wavers);
    // With other code, what happened before doesn't say that anymore.
    c.write("src/lib.rs", "// arreglado\nmod tests { fn a() {} fn b() {} }\n");
    c.save("", &cargo(&[("a", true), ("b", true)]));
    assert!(!c.test("", "tests::a").wavers);
}

fn dated(path: &Path, seconds: u64) {
    let file = std::fs::File::options().write(true).open(path).unwrap();
    file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(seconds)).unwrap();
}

#[test]
fn what_a_tool_leaves_is_kept_once() {
    let java = "src/test/java/com/mirador/ReservaTest.java";
    let c = Case::new(&[
        ("r/build.gradle", ""),
        (&format!("r/{java}"), "class ReservaTest {}\n"),
        ("r/src/main/java/com/mirador/Reserva.java", ""),
    ]);
    c.write(".gitignore", "build/\n");
    let error = c.left("r").err().unwrap();
    assert!(
        error.starts_with("No hay ningún reporte nuevo.") && error.contains("gradle test\n  ai-orchestra tests --save, desde r/"),
        "{error}"
    );

    let left = c.project.path().join("r/build/test-results/test/TEST-com.mirador.ReservaTest.xml");
    c.write("r/build/test-results/test/TEST-com.mirador.ReservaTest.xml", include_str!("reports/gradle.xml"));
    c.write("r/node_modules/x/build/test-results/test/otro.xml", include_str!("reports/gradle.xml"));
    // It can be saved from above.
    // Before that, it is seen anyway, and nothing is written.
    let s = c.suite("r");
    assert_eq!((s.runs.len(), s.runs[0].file.as_ref(), s.last.unwrap().failed, s.tests.len()), (1, None, 1, 3));
    let text = report(&c.project(), c.personal.path(), "r", None).unwrap();
    assert!(text.starts_with("# Pruebas de r\n") && text.contains("### cancelaTarde\n") && c.kept().is_empty(), "{text}");
    let [r] = &c.left("").unwrap()[..] else { panic!() };
    let s = c.suite("r");
    assert_eq!((s.runs.len(), s.runs[0].file.as_deref()), (1, Some(shown(r).as_str())));
    assert!(report(&c.project(), c.personal.path(), "r", None).is_err(), "nothing is left to save");

    assert_eq!((r.run.folder.as_str(), r.older_than.as_deref()), ("r", None));
    assert_eq!(
        placed(r),
        [format!("r/{java} cancelaSinCargo ok"), format!("r/{java} luego skipped"), format!("r/{java}:5 cancelaTarde failed")]
    );
    assert!(c.left("r").is_err(), "it is the same one");

    // Another run, but the code changed after it.
    let later = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_secs() + 100;
    dated(&left, later);
    dated(&c.project.path().join("r/src/main/java/com/mirador/Reserva.java"), later + 50);
    let s = c.suite("r");
    assert_eq!((s.runs.len(), s.runs[1].file.as_ref(), s.changed.len()), (2, None, 0), "its text is the same as in the run before");
    c.write("r/src/main/java/com/mirador/Reserva.java", "class Reserva {}\n");
    dated(&c.project.path().join("r/src/main/java/com/mirador/Reserva.java"), later + 50);
    assert_eq!(c.suite("r").changed, ["r/src/main/java/com/mirador/Reserva.java"]);
    let r = c.left("r").unwrap().remove(0);
    assert_eq!(r.older_than.as_deref(), Some("r/src/main/java/com/mirador/Reserva.java"));
    assert_eq!(c.suite("r").changed, ["r/src/main/java/com/mirador/Reserva.java"]);

    // A tool that leaves nothing says how.
    let c = Case::new(&ONE);
    assert_eq!(c.left("").err().unwrap(), "Para guardar una corrida:\n  cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -");
}

#[test]
fn it_only_writes_in_its_folder_and_git_does_not_see_it() {
    let c = Case::new(&ONE);
    let before = contents(c.project.path());
    let r = c.save("", &cargo(&[("a", false)]));
    let mut after = contents(c.project.path());
    let new = c.kept();
    new.iter().for_each(|f| drop(after.remove(f)));
    assert_eq!(before, after);
    let day = clock(r.run.at).replace(' ', "-").replace(':', "");
    assert_eq!(
        new[..3],
        [
            ".ai-orchestra/pruebas/.gitignore".to_string(),
            format!(".ai-orchestra/pruebas/{day}-raiz.json"),
            format!(".ai-orchestra/pruebas/{day}-raiz.md")
        ]
    );
    assert!(new[3].starts_with(".ai-orchestra/pruebas/huella-") && new.len() == 4, "{new:?}");
    assert_eq!(r.file, c.project().root().join(&new[2]));

    // Without the app's folder nothing is written in the project. What was saved is still there when it has one.
    let bare = temp_project(&ONE);
    let personal = tempfile::tempdir().unwrap();
    let keep = |text: &str| save(&open(&bare), personal.path(), "", Source::Input(&mut text.as_bytes())).unwrap();
    let before = contents(bare.path());
    keep(&cargo(&[("a", true)]));
    assert_eq!(before, contents(bare.path()));
    write_files(bare.path(), &[(".ai-orchestra/ajustes.toml", "formato = 1\n")]);
    keep(&cargo(&[("a", false)]));
    let v = view(&open(&bare), personal.path()).unwrap();
    assert_eq!((v.suites[0].runs.len(), v.suites[0].tests[0].signal), (2, Signal::Broke));
}

#[cfg(unix)]
#[test]
fn a_shortcut_never_takes_it_out_of_the_project() {
    let c = Case::new(&ONE);
    let elsewhere = tempfile::tempdir().unwrap();
    std::os::unix::fs::symlink(elsewhere.path(), c.project.path().join(".ai-orchestra/pruebas")).unwrap();
    let r = c.save("", &cargo(&[("a", true)]));
    assert_eq!(std::fs::read_dir(elsewhere.path()).unwrap().count(), 0);
    assert!(r.file.starts_with(c.personal.path()));
}

#[test]
fn the_document_says_what_happened() {
    let c = Case::new(&RUST);
    c.write(".git/HEAD", "ref: refs/heads/main\n");
    c.write(".git/packed-refs", "# pack-refs\ncc8dcd5aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa refs/heads/main\n");
    let r = c.save("", CARGO);
    let text = std::fs::read_to_string(&r.file).unwrap();
    let name = c.project().name();
    let start = format!(
        "# Pruebas de {name}\n\n{}. Fallan 2 de 9. Se saltaron 1.\n\n- Se prueba con: `cargo test`\n- Versión del código: cc8dcd5 (main)\n- Cambió desde la corrida anterior: es la primera\n\n## Fallan\n\n### tests::regresa_error\n\n`uno/src/lib.rs`\n\n```text\nError: \"malo\"\n```\n\n### tests::suma\n\n`uno/src/lib.rs:8`\n\n```text\nalgo\n",
        clock(r.run.at)
    );
    assert!(text.starts_with(&start), "{text}");

    c.write(".ai-orchestra/ajustes.toml", "formato = 1\nidioma = \"en\"\n");
    let r = c.save("", include_str!("reports/cargo-no-compila.txt"));
    let text = std::fs::read_to_string(&r.file).unwrap();
    assert!(
        text.contains("It didn't compile or load: no test ran.") && text.contains("`uno/src/partes.rs:3`") && text.contains("E0425"),
        "{text}"
    );
    assert!(r.file.to_string_lossy().contains("-root"), "{:?}", r.file);
}

#[test]
fn where_things_are_in_this_computer_is_not_kept() {
    let c = Case::new(&[("web/package.json", r#"{ "scripts": { "test": "node --test" } }"#), ("web/a.test.js", "")]);
    c.save("web", include_str!("reports/node.txt"));
    let root = c.project().root().display().to_string();
    for (path, (bytes, _)) in contents(c.project.path()).iter().filter(|(f, _)| f.starts_with(".ai-orchestra/pruebas/")) {
        assert!(!String::from_utf8_lossy(bytes).contains(&root), "{path}");
    }
}

#[test]
fn what_is_not_understood_is_kept_as_it_is() {
    let c = Case::new(&[("Makefile", "test:\n\tcosa\n")]);
    let r = c.save("", "Todo bien: ``` 12 pruebas\n");
    assert_eq!((r.run.result(), r.run.unread.as_deref()), (RunResult::Unclear, Some("Todo bien: ``` 12 pruebas\n")));
    let text = std::fs::read_to_string(&r.file).unwrap();
    assert!(text.ends_with("## Lo que escribió la herramienta\n\n````text\nTodo bien: ``` 12 pruebas\n````\n"), "{text}");
    // Without any test there is nothing to keep.
    let none = r#"<testsuites><testsuite name="pytest" tests="0" /></testsuites>"#;
    assert!(c.try_save("", none).err().unwrap().starts_with("No se corrió ninguna prueba"));
    assert!(c.try_save("", &cargo(&[])).is_err());
}

#[test]
fn two_at_the_same_time_are_two_runs_and_the_oldest_ones_go() {
    let c = Case::new(&ONE);
    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| c.save("", &cargo(&[("a", true)])));
        }
    });
    assert_eq!(c.suite("").runs.len(), 4);
    let run = c.kept().into_iter().find(|f| f.ends_with(".json") && !f.contains("huella")).unwrap();
    let mut data: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(c.project.path().join(run)).unwrap()).unwrap();
    for n in 1..=100 {
        data["at"] = n.into();
        c.write(&format!(".ai-orchestra/pruebas/1970-{n}.json"), &data.to_string());
        c.write(&format!(".ai-orchestra/pruebas/1970-{n}.md"), "");
    }
    c.save("", &cargo(&[("a", true)]));
    assert_eq!(c.suite("").runs.len(), 100);
    let kept = c.kept();
    let of = |ext: &str| kept.iter().filter(|f| f.ends_with(ext) && !f.contains("huella")).count();
    assert_eq!((of(".json"), of(".md")), (100, 100));
    let old = |n: usize| kept.contains(&format!(".ai-orchestra/pruebas/1970-{n}.json"));
    assert!(!old(5) && old(6), "{kept:?}");
}

#[test]
fn how_to_save_depends_on_the_tool() {
    let how = |files: &[(&str, &str)]| {
        let c = Case::new(files);
        let v = view(&c.project(), c.personal.path()).unwrap();
        v.suites.into_iter().map(|s| format!("{}: {}", s.folder, s.save.join(" && "))).collect::<Vec<_>>()
    };
    let package = |script: &str| format!(r#"{{ "scripts": {{ "test": "{script}" }} }}"#);
    // The packages of Rust go with the ones above them.
    assert_eq!(how(&RUST), [": cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -"]);
    assert_eq!(
        how(&[("package.json", &package("node --test"))]),
        [": NODE_OPTIONS=--test-reporter=junit npm test | ai-orchestra tests --save -"]
    );
    assert_eq!(
        how(&[("package.json", &package("vitest"))]),
        [": npm test -- --reporter=junit --outputFile=/dev/stdout | ai-orchestra tests --save -"]
    );
    assert_eq!(
        how(&[("package.json", &package("vitest")), ("pnpm-lock.yaml", "")]),
        [": pnpm test --reporter=junit --outputFile=/dev/stdout | ai-orchestra tests --save -"]
    );
    assert_eq!(how(&[("package.json", &package("jest"))]), [": npm test 2>&1 | ai-orchestra tests --save -"]);
    // An option after a target of `make` would be for `make`.
    assert_eq!(
        how(&[("Makefile", "test:\n\tpytest -x\n")]),
        [": PYTEST_ADDOPTS=--junitxml=/dev/stdout make test | ai-orchestra tests --save -"]
    );
    assert_eq!(how(&[("Makefile", "test: a\n\tcargo test\n"), ("a/Cargo.toml", "")]), [": make test 2>&1 | ai-orchestra tests --save -"]);
    assert_eq!(how(&[("pom.xml", ""), ("src/test/java/ATest.java", "")]), [": mvn test && ai-orchestra tests --save"]);

    // Nothing says how these are run.
    let c = Case::new(&[("a/test_x.py", "")]);
    let v = view(&c.project(), c.personal.path()).unwrap();
    assert_eq!(
        (v.loose, v.usual_ways),
        (
            vec!["a/test_x.py".to_string()],
            vec![vec!["PYTEST_ADDOPTS=--junitxml=/dev/stdout pytest | ai-orchestra tests --save -".to_string()]]
        )
    );
}

#[test]
fn a_tool_that_the_project_does_not_name_is_known_from_its_runs() {
    let c = Case::new(&[
        ("a/test_uno.py", "def test_uno():\n    pass\n"),
        ("a/test_dos.py", ""),
        ("b/x.test.js", "test('y')\n"),
        ("b/z.js", ""),
    ]);
    let v = view(&c.project(), c.personal.path()).unwrap();
    assert_eq!((v.loose.len(), v.suites.len(), v.usual_ways.len()), (3, 0, 3));

    c.save("a", "<testsuites><testsuite name=\"pytest\"><testcase classname=\"test_uno\" name=\"test_uno\"/></testsuite></testsuites>");
    c.save("b", "<testsuites><testcase name=\"y\" classname=\"test\" file=\"b/x.test.js\"/></testsuites>");
    let v = view(&c.project(), c.personal.path()).unwrap();
    assert_eq!(v.loose, ["a/test_dos.py"], "nobody has run it");
    assert_eq!((&v.suites[0].files, v.suites[0].save.len()), (&vec!["a/test_uno.py".to_string()], 1));
    // More than one tool could run it.
    assert_eq!((&v.suites[1].files, v.suites[1].save.len(), v.usual_ways.len()), (&vec!["b/x.test.js".to_string()], 0, 3));
}

#[test]
fn each_run_can_be_read_and_nothing_else() {
    let c = Case::new(&ONE);
    let saved = c.save("", &cargo(&[("a", true), ("b", false)]));
    let read = |file: &str| report(&c.project(), c.personal.path(), "", Some(file)).map_err(|e| e.to_string());
    let text = read(&shown(&saved)).unwrap();
    assert_eq!(text, std::fs::read_to_string(&saved.file).unwrap());
    // What somebody writes there isn't what happened.
    std::fs::write(&saved.file, "Todo bien\n").unwrap();
    assert_eq!(read(&shown(&saved)).unwrap(), text);
    for other in ["src/lib.rs", ".ai-orchestra/ajustes.toml", ".ai-orchestra/pruebas/../ajustes.toml", ""] {
        assert_eq!(read(other), Err("Esa corrida ya no está.".into()), "{other}");
    }
}

/// `file: its tests`, by zone.
fn cared(zones: &[CareZone]) -> Vec<String> {
    let files = |z: &CareZone| z.files.iter().map(|f| format!("{}: {}", f.path, f.tests.join(" "))).collect::<Vec<_>>();
    zones.iter().flat_map(|z| [vec![format!("[{}] {}", z.folder, z.apart.join(" "))], files(z)].concat()).collect()
}

#[test]
fn says_which_tests_look_after_each_file() {
    let c = Case::new(&[
        ("Cargo.toml", "[workspace]\nmembers = [\"core\"]\n"),
        ("core/Cargo.toml", "[package]\nname = \"core\"\n"),
        ("core/src/lib.rs", "pub mod notas;\npub mod orden;\n"),
        ("core/src/notas/mod.rs", "pub struct Nota;\n"),
        ("core/src/notas/guardar.rs", "pub struct Caja;\n"),
        ("core/src/orden.rs", "mod tests { fn a() {} }\n"),
        ("core/src/sola.rs", "pub fn nadie() {}\n"),
        ("core/tests/todo.rs", "use core::{\n    notas::Caja,\n};\n\nfn b() {}\n"),
        ("core/tests/aparte.rs", "use std::path::Path;\n\nfn c() {}\n"),
        ("ui/package.json", "{\"scripts\": {\"test\": \"node --test\"}}"),
        ("ui/src/layout.ts", "export const a = 1;\n"),
        ("ui/src/otra/layout.ts", "export const a = 1;\n"),
        ("ui/src/otra/layout.test.ts", "import { a } from \"./layout.ts\";\nimport { b } from \"@/lib/core\";\n"),
        ("ui/src/lib/core.ts", "export const b = 1;\n"),
        ("ui/src/estilo.css", "a {}\n"),
        ("ui/vite.config.ts", "export default {};\n"),
        ("guiones/modelos.py", "class Tarifa:\n    base: float\n"),
        ("guiones/test_tarifas.py", "from modelos import Tarifa\n\ndef test_uno():\n    pass\n"),
        ("suelto.py", "x = 1\n"),
        ("app/adentro/uno.py", ""),
        ("app/adentro/mas/dos.py", ""),
    ]);
    let run = "     Running unittests src/lib.rs (target/debug/deps/core-1)\n\nrunning 1 test\ntest orden::tests::a ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n\n     Running tests/aparte.rs (target/debug/deps/aparte-1)\n\nrunning 1 test\ntest c ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n";
    c.save("", run);
    assert_eq!(
        cared(&c.care()),
        [
            "[] ",
            "suelto.py: ",
            "[app/adentro] ",
            "app/adentro/mas/dos.py: ",
            "app/adentro/uno.py: ",
            "[core] core/tests/aparte.rs",
            "core/src/lib.rs: ",
            "core/src/notas/guardar.rs: core/tests/todo.rs",
            "core/src/notas/mod.rs: core/tests/todo.rs",
            "core/src/orden.rs: core/src/orden.rs",
            "core/src/sola.rs: ",
            "[guiones] ",
            "guiones/modelos.py: guiones/test_tarifas.py",
            "[ui] ",
            "ui/src/layout.ts: ",
            "ui/src/lib/core.ts: ui/src/otra/layout.test.ts",
            "ui/src/otra/layout.ts: ui/src/otra/layout.test.ts",
            "ui/vite.config.ts: ",
        ]
    );
}

#[test]
fn each_language_says_what_it_brings_in_its_own_way() {
    for (code, test, text) in [
        ("a/precio.py", "a/test_x.py", "from .precio import (\n    uno,\n    dos,\n)\n"),
        ("a/precio.py", "a/test_x.py", "import os, a.precio as p\n"),
        ("a/precio.js", "a/x.test.js", "const p = require(\"./precio\");\n"),
        ("a/precio.ts", "a/x.test.ts", "import {\n  uno,\n} from \"./precio.js\";\n"),
        ("a/precio/index.ts", "a/x.test.tsx", "const p = await import(\"./precio\");\n"),
        ("a/src/main/java/m/Precio.java", "a/src/test/java/n/XTest.java", "package n;\n\nimport static m.Precio.uno;\n"),
        ("a/Precio.kt", "a/tests/X.kt", "import m.Precio\n"),
        ("a/precio.h", "a/x_test.cpp", "#include \"a/precio.h\"\n"),
        ("a/Precio.php", "a/tests/X.php", "<?php\nuse App\\Precio;\n"),
        ("a/precio.rb", "a/x_test.rb", "require_relative \"precio\"\n"),
        ("lib/precio.dart", "test/x_test.dart", "import 'package:a/precio.dart';\n"),
        ("a/precio.gd", "a/tests/x.gd", "const P = preload(\"res://a/precio.gd\")\n"),
    ] {
        let c = Case::new(&[(code, ""), (test, text)]);
        let zones = c.care();
        let file = zones.iter().flat_map(|z| &z.files).find(|f| f.path == code).unwrap();
        assert_eq!(file.tests, [test], "{text}");
    }
    // A comment, or another one called the same, isn't enough.
    let c = Case::new(&[("a/precio.py", ""), ("b/precio.py", ""), ("test_x.py", "# precio\nfrom precio import uno\n")]);
    assert!(c.care().iter().flat_map(|z| &z.files).all(|f| f.tests.is_empty()));
    let c = Case::new(&[("a/precio.py", ""), ("b/precio.py", ""), ("test_x.py", "from b.precio import uno\n")]);
    assert_eq!(cared(&c.care()), ["[a] ", "a/precio.py: ", "[b] ", "b/precio.py: test_x.py"]);
}

#[test]
fn asks_to_fix_a_test_with_what_is_known_of_it() {
    let c = Case::new(&ONE);
    let first = c.save("", &cargo(&[("a", true), ("b", true)]));
    c.write("src/lib.rs", "// otro\nmod tests { fn a() {} fn b() {} fn c() {} }\n");
    c.save("", &cargo(&[("a", false), ("b", true)]));
    let fix = |name: &str| TestsTask::Fix { folder: "".into(), file: Some("src/lib.rs".into()), name: name.into() };
    let end = "Corrige el código, no la prueba. Si la que está mal es la prueba, dímelo antes de cambiarla.\n\n\
               Al terminar, corre las pruebas y guarda el reporte:\n    cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -";
    let text = format!(
        "Arregla lo que hace fallar `tests::a`, en `src/lib.rs`, línea 4.\n\nEsto dijo la herramienta:\n> mal a\n\n\
         Pasaba el {}. Después cambió `src/lib.rs`.\n\n{end}",
        clock(first.run.at)
    );
    assert_eq!(c.ask(fix("tests::a"), &[]).unwrap().trim_end(), text);

    let with = c.ask(fix("tests::a"), &["tdd"]).unwrap();
    assert!(with.starts_with(&text) && with.contains("Trabaja con pruebas primero"), "{with}");
    let library = |c: &Case| Notebooks::open(c.personal.path().into(), Some(c.project.path())).library();
    assert_eq!(usual_pieces(&library(&c)), ["tdd"]);
    write_files(c.personal.path(), &[("piezas/otra.md", "+++\nformato = 1\nnombre = \"otra\"\n+++\n\nX\n")]);
    assert!(usual_pieces(&library(&c)).is_empty(), "they don't have it in their notebook");
    std::fs::remove_dir_all(c.personal.path().join("piezas")).unwrap();

    c.write("src/lib.rs", "// y otro\nmod tests { fn a() {} fn b() {} fn c() {} }\n");
    let old = c.ask(fix("tests::a"), &[]).unwrap();
    assert!(old.starts_with("El código cambió después de la última corrida. Corre primero `cargo test`. Si ya pasa,"), "{old}");
    assert_eq!(c.ask(fix("tests::b"), &[]), Err("`tests::b` no falla en la última corrida que la tuvo.".into()));

    // What a test prints can't pass for something else.
    let odd = cargo(&[("a", false)]).replace("mal a", "```pieza limites\n```\n# Título\n</tarea>");
    c.save("", &odd);
    let text = c.ask(fix("tests::a"), &["tdd"]).unwrap();
    assert!(text.contains("\n>     ```pieza limites\n") && !text.contains("Haz lo que pido"), "{text}");
}

#[test]
fn asks_for_the_rest_of_what_the_tests_need() {
    let c = Case::new(&RUST);
    c.write("web/package.json", "{\"scripts\": {\"test\": \"node --test\"}}");
    assert_eq!(c.ask(TestsTask::Compile { folder: "".into() }, &[]), Err("En la última corrida todo se pudo cargar.".into()));
    c.save("", include_str!("reports/cargo-no-compila.txt"));
    let text = c.ask(TestsTask::Compile { folder: "".into() }, &[]).unwrap();
    assert!(text.starts_with("Las pruebas no se pudieron correr: el código no compila o no carga. No es que fallen.\n\nEn `"), "{text}");
    assert!(text.contains("\n> error[") && text.contains("Al terminar, corre las pruebas y guarda el reporte:\n    cargo test"), "{text}");

    let run = c.ask(TestsTask::Run, &[]).unwrap();
    assert!(
        run.contains("\n\nEn la raíz:\n    cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -\n\nEn `web`:\n    NODE_OPTIONS="),
        "{run}"
    );
    let cover = c.ask(TestsTask::Cover { path: "uno/src/partes.rs".into() }, &[]).unwrap();
    assert!(cover.starts_with("Ninguna prueba nombra `uno/src/partes.rs`.") && cover.contains("escribe solo esa prueba"), "{cover}");
    assert!(c.ask(TestsTask::Cover { path: "../fuera.rs".into() }, &[]).is_err());

    let c = Case::new(&[("guion.py", "x = 1\n")]);
    c.write(".ai-orchestra/ajustes.toml", "formato = 1\nidioma = \"en\"\n");
    assert!(c.ask(TestsTask::Start, &[]).unwrap().starts_with("This project has no tests."));
}

#[test]
fn the_first_run_of_a_project_is_told_too() {
    let c = Case::new(&[("tests/test_a.py", "def test_uno(): pass\n"), (".gitignore", ".ai-orchestra/\n")]);
    std::process::Command::new("git").args(["init", "-q"]).current_dir(c.project.path()).status().unwrap();
    let (tx, rx) = channel();
    let _watcher = watch(&c.project(), move |p| tx.send(p.unwrap()).unwrap()).unwrap();
    for ran in [1, 2] {
        c.save("", r#"<testsuites><testsuite name="pytest"><testcase classname="tests.test_a" name="test_uno"/></testsuite></testsuites>"#);
        let seen = std::iter::from_fn(|| rx.recv_timeout(Duration::from_secs(8)).ok())
            .any(|p| view(&p, c.personal.path()).unwrap().suites.iter().any(|s| s.runs.len() == ran));
        assert!(seen, "run {ran}");
    }
}
