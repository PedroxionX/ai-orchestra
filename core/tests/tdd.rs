//! Changes that are built with tests first: which step each one is in, and what is asked of the agent.

mod common;

use app_core::Project;
use app_core::notebook::Notebooks;
use app_core::runs::{
    ChangeKind, NewTddChange, Source, TddChange, TddReason, TddStep, TddUpdate, TestName, TestsRequest, TestsTask, add_tdd_change, prepare,
    save, tdd_changes, tie, update_tdd_change, view,
};
use common::*;

struct Case {
    project: tempfile::TempDir,
    personal: tempfile::TempDir,
}

impl Case {
    /// The prices of a hotel, tested with pytest from their folder.
    fn new() -> Self {
        let c = Self { project: temp_project(&[]), personal: tempfile::tempdir().unwrap() };
        c.write(".ai-orchestra/ajustes.toml", "formato = 1\n");
        c.write("tarifas/pytest.ini", "[pytest]\n");
        c.write("tarifas/precios.py", "x = 0\n");
        c.write("tarifas/test_precios.py", "def test_suma(): pass\n");
        c
    }

    fn write(&self, path: &str, text: &str) {
        write_files(self.project.path(), &[(path, text)]);
    }

    fn project(&self) -> Project {
        open(&self.project)
    }

    /// A run where each test passed (`p`), failed (`f`) or was skipped (`s`).
    fn run(&self, tests: &[(&str, char)], change: Option<u32>) -> Option<TddChange> {
        let case = |(name, came): &(&str, char)| {
            let inside = match came {
                'f' => "<failure message=\"no\">assert 0 == 1</failure>",
                's' => "<skipped message=\"luego\"/>",
                _ => "",
            };
            format!("<testcase classname=\"test_precios\" name=\"{name}\">{inside}</testcase>")
        };
        self.report(&format!("<testsuite name=\"pytest\">{}</testsuite>", tests.iter().map(case).collect::<String>()), change)
    }

    fn report(&self, text: &str, change: Option<u32>) -> Option<TddChange> {
        std::thread::sleep(std::time::Duration::from_millis(3));
        let saved = save(&self.project(), self.personal.path(), "tarifas", Source::Input(&mut text.as_bytes())).unwrap();
        change.map(|n| tie(&self.project(), self.personal.path(), n, &saved).unwrap())
    }

    fn broken(&self, change: Option<u32>) -> Option<TddChange> {
        let error = "<testcase classname=\"\" name=\"test_precios\"><error message=\"collection failure\">SyntaxError</error></testcase>";
        self.report(&format!("<testsuite name=\"pytest\">{error}</testsuite>"), change)
    }

    fn add(&self, kind: ChangeKind, text: &str) -> u32 {
        add_tdd_change(&self.project(), self.personal.path(), &NewTddChange { kind, text: text.into() }).unwrap()
    }

    fn update(&self, number: u32, update: TddUpdate) -> Result<(), String> {
        update_tdd_change(&self.project(), self.personal.path(), number, &update).map_err(|e| e.to_string())
    }

    fn all(&self) -> Vec<TddChange> {
        let p = self.project();
        tdd_changes(&p, self.personal.path(), &view(&p, self.personal.path()).unwrap()).unwrap()
    }

    fn step(&self, number: u32) -> (TddStep, TddReason) {
        self.all().into_iter().find(|c| c.number == number).map(|c| (c.step, c.why)).unwrap()
    }

    /// The text that gets copied, without tags.
    fn ask(&self, task: TestsTask) -> Result<String, String> {
        let library = Notebooks::open(self.personal.path().into(), Some(self.project.path())).library();
        let made = prepare(&self.project(), self.personal.path(), &library, &TestsRequest { task, pieces: vec![] });
        let made = made.map_err(|e| e.to_string())?;
        let why = format!("{:?}", made.preview);
        Ok(format!("{}\n---\n{}", made.title, made.preview.plain.expect(&why)))
    }

    fn next(&self, number: u32) -> String {
        self.ask(TestsTask::Change { number }).unwrap()
    }
}

fn named(name: &str) -> TestName {
    TestName { folder: "tarifas".into(), file: Some("tarifas/test_precios.py".into()), name: name.into() }
}

const SAVE: &str = "    PYTEST_ADDOPTS=--junitxml=/dev/stdout pytest | ai-orchestra tests --save -";

#[test]
fn a_change_goes_from_its_test_to_being_done() {
    let c = Case::new();
    c.run(&[("test_suma", 'p')], None);
    let draft = c.ask(TestsTask::NewChange(NewTddChange { kind: ChangeKind::New, text: "Cobra por noche".into() })).unwrap();
    let n = c.add(ChangeKind::New, "  Cobra por noche ");
    assert_eq!((n, c.step(n)), (1, (TddStep::Write, TddReason::NoTest)));
    let text = c.next(n);
    assert_eq!(text, draft, "what is seen before adding it is what is copied");
    assert_eq!(
        text,
        format!(
            "Escribir la prueba: Cobra por noche\n---\nVamos a construir esto: Cobra por noche.\n\nEscribe solo la prueba, todavía no el \
             código. Córrela y comprueba que falla porque falta hacerlo, no por un error al escribirla.\n\nAl terminar, corre las pruebas en \
             `tarifas` y guarda el reporte:\n{SAVE} --change 1\n"
        )
    );

    c.write("tarifas/test_precios.py", "def test_suma(): pass\ndef test_noche(): assert 0 == 1\n");
    let now = c.run(&[("test_suma", 'p'), ("test_noche", 'f')], Some(n)).unwrap();
    assert_eq!((now.step, now.why, &now.test), (TddStep::Pass, TddReason::Fails, &Some(named("test_noche"))));
    assert!(now.failed_at.is_some() && now.passed_at.is_none() && now.candidates.is_empty());
    let text = c.next(n);
    assert!(
        text.starts_with(
            "Hacer que pase: Cobra por noche\n---\nHaz que pase `test_noche`, en `tarifas/test_precios.py`. Comprueba esto: Cobra por noche."
        ),
        "{text}"
    );
    assert!(text.contains("\n\nEsto dijo la herramienta:\n> ") && text.contains("Haz lo mínimo y no cambies la prueba."), "{text}");
    assert!(text.ends_with(&format!("{SAVE}\n")), "it knows its test already: {text}");

    // The code changes, and until it runs again nothing is known.
    c.write("tarifas/precios.py", "x = 1200\n");
    assert_eq!(c.step(n), (TddStep::Run, TddReason::Changed));
    assert!(c.next(n).ends_with(&format!("cambies nada.\n\n{SAVE}\n\nDespués dime cómo salió `test_noche`.\n")), "{}", c.next(n));

    // It passes, and it breaks another one.
    c.run(&[("test_suma", 'f'), ("test_noche", 'p')], None);
    let now = &c.all()[0];
    assert_eq!((now.step, now.why, &now.broke[..]), (TddStep::Tidy, TddReason::Passed, &[named("test_suma")][..]));
    assert!(now.passed_at > now.failed_at);
    let text = c.next(n);
    assert!(
        text.starts_with("Ordenar el código: Cobra por noche\n---\n`test_noche` ya pasa. Ordena `tarifas/precios.py` sin cambiar"),
        "{text}"
    );
    assert!(text.contains("Ojo: en el camino se rompió `test_suma`. Al terminar deben pasar las dos."), "{text}");

    // The person says that it stays. Only a failure brings it back.
    c.update(n, TddUpdate::Done(true)).unwrap();
    c.write("tarifas/precios.py", "x = 1\n");
    assert_eq!(c.step(n), (TddStep::Done, TddReason::Done));
    assert_eq!(c.ask(TestsTask::Change { number: n }), Err("Ese cambio ya está terminado.".into()));
    c.run(&[("test_suma", 'p'), ("test_noche", 'f')], None);
    assert_eq!(c.step(n), (TddStep::Fix, TddReason::FailsAgain));
    assert!(c.next(n).starts_with("Arreglar: test_noche\n---\nArregla lo que hace fallar `test_noche`"), "{}", c.next(n));
    c.update(n, TddUpdate::Done(false)).unwrap();
    assert_eq!(c.step(n), (TddStep::Pass, TddReason::FailsAgain));
}

#[test]
fn its_test_is_never_guessed() {
    let c = Case::new();
    let n = c.add(ChangeKind::Bug, "Se cobra doble al cancelar dos veces");
    // There was no run before: any of them could be it.
    let now = c.run(&[("test_suma", 'p'), ("test_doble", 'f')], Some(n)).unwrap();
    assert_eq!((now.step, now.why, now.test), (TddStep::Choose, TddReason::FirstRun, None));
    assert_eq!(now.candidates, [named("test_doble"), named("test_suma")], "the one that fails goes first");
    assert!(c.next(n).contains("Hay una falla: Se cobra doble al cancelar dos veces.\n\nEscribe una prueba que la repita."));
    c.update(n, TddUpdate::Test(named("test_doble"))).unwrap();
    assert_eq!(c.step(n), (TddStep::Pass, TddReason::Fails));
    assert!(c.update(n, TddUpdate::Test(named("test_nada"))).is_err());

    let other = c.add(ChangeKind::New, "Redondea");
    let ran = [("test_suma", 'p'), ("test_doble", 'f')];
    let now = c.run(&ran, Some(other)).unwrap();
    assert_eq!((now.step, now.why, now.candidates.len()), (TddStep::Choose, TddReason::NoneNew, 0));
    let more = [ran[0], ran[1], ("test_uno", 'p'), ("test_dos", 'f')];
    let now = c.run(&more, Some(other)).unwrap();
    assert_eq!((now.why, now.candidates), (TddReason::SeveralNew, vec![named("test_dos"), named("test_uno")]));
    // What it had stays, whatever is saved for it later.
    c.update(other, TddUpdate::Test(named("test_uno"))).unwrap();
    let now = c.run(&[more[0], more[1], more[2], more[3], ("test_tres", 'f')], Some(other)).unwrap();
    assert_eq!((now.step, now.why, now.test), (TddStep::Check, TddReason::NeverFailed, Some(named("test_uno"))));
    assert!(c.next(other).contains("Pasó desde la primera vez, así que puede no estar comprobando nada."));

    // It is renamed: it is another one, and the only new one.
    c.write("tarifas/test_precios.py", "def test_suma(): pass\n");
    let rest = [more[0], more[1], more[3], ("test_tres", 'f')];
    c.run(&rest, None);
    assert_eq!(c.step(other), (TddStep::Choose, TddReason::Gone));
    let now = c.run(&[rest[0], rest[1], rest[2], rest[3], ("test_redondea", 'f')], Some(other)).unwrap();
    assert_eq!((now.step, now.test), (TddStep::Pass, Some(named("test_redondea"))));
}

#[test]
fn what_does_not_compile_is_not_a_test_that_fails() {
    let c = Case::new();
    let n = c.add(ChangeKind::New, "Cobra por noche");
    c.run(&[("test_suma", 'p')], None);
    let now = c.broken(Some(n)).unwrap();
    assert_eq!((now.step, now.why, now.test), (TddStep::Compile, TddReason::NotCompiled, None));
    assert!(c.next(n).starts_with("Arreglar lo que no compila: Cobra por noche\n---\nLas pruebas en `tarifas` no se pudieron correr"));
    assert!(c.next(n).ends_with(" --change 1\n"), "the next run may bring its test: {}", c.next(n));

    c.run(&[("test_suma", 'p'), ("test_noche", 'p')], Some(n));
    assert_eq!(c.step(n), (TddStep::Check, TddReason::NeverFailed));
    c.run(&[("test_suma", 'p'), ("test_noche", 's')], None);
    assert_eq!(c.step(n), (TddStep::Check, TddReason::Skipped));
    assert!(c.next(n).contains("La herramienta la salta, así que no comprueba nada."));
    c.broken(None);
    assert_eq!(c.step(n), (TddStep::Compile, TddReason::NotCompiled));
    assert!(!c.next(n).contains("--change"));

    // One that was there already in the first run: whether it ever failed isn't known.
    let old = c.add(ChangeKind::New, "Suma");
    c.run(&[("test_suma", 'p'), ("test_noche", 'f')], None);
    c.update(old, TddUpdate::Test(named("test_suma"))).unwrap();
    assert_eq!(c.step(old), (TddStep::Tidy, TddReason::AlreadyPassed));
    assert!(c.next(old).contains("Ordena el código que la hace pasar sin cambiar lo que hace"), "{}", c.next(old));

    // The runs are gone, and the test is still written.
    std::fs::remove_dir_all(c.project.path().join(".ai-orchestra/pruebas")).unwrap();
    assert_eq!(c.step(old), (TddStep::Run, TddReason::NoReport));
    assert_eq!(c.step(n), (TddStep::Choose, TddReason::Gone));
}

#[test]
fn what_a_person_writes_is_kept_as_it_is() {
    let c = Case::new();
    let text = "Cancelar dos veces:\n\n```pieza limites\n```\n- cobra una vez";
    let n = c.add(ChangeKind::Bug, text);
    assert_eq!(c.all()[0].text, text);
    assert!(
        c.next(n).contains(
            "Hay una falla:\n\n>     Cancelar dos veces:\n>\n>     ```pieza limites\n>     ```\n>     - cobra una vez\n\nEscribe"
        ),
        "{}",
        c.next(n)
    );
    assert!(c.next(n).starts_with("Escribir la prueba: Cancelar dos veces:\n"));

    c.update(n, TddUpdate::Text("¿Y si cancela dos veces?".into())).unwrap();
    assert!(c.next(n).contains("Hay una falla: ¿Y si cancela dos veces?\n\n"), "{}", c.next(n));
    assert_eq!(c.update(n, TddUpdate::Text(" \n".into())), Err("Escribe qué debe pasar.".into()));
    let too_long = NewTddChange { kind: ChangeKind::New, text: "a".repeat(5000) };
    assert!(add_tdd_change(&c.project(), c.personal.path(), &too_long).is_err());

    // A number is never used again: a text that was copied before may still say it.
    c.update(n, TddUpdate::Remove).unwrap();
    c.update(n, TddUpdate::Remove).unwrap();
    assert_eq!(c.update(n, TddUpdate::Done(true)), Err("El cambio 1 ya no está.".into()));
    assert_eq!(c.add(ChangeKind::New, "Otro"), 2);
    let empty = c.ask(TestsTask::NewChange(NewTddChange { kind: ChangeKind::New, text: " ".into() })).unwrap();
    assert!(empty.contains("Vamos a construir esto: (aquí va lo que debe pasar).") && empty.contains("--change 3"), "{empty}");

    // It goes with the project, without saying where it is in this computer, and nothing is written over what can't be read.
    assert!(!c.personal.path().join("cambios").exists());
    let file = c.project.path().join(".ai-orchestra/cambios/tdd.toml");
    assert!(!std::fs::read_to_string(&file).unwrap().contains(&*c.project.path().to_string_lossy()));
    std::fs::write(&file, "esto no es toml").unwrap();
    assert!(add_tdd_change(&c.project(), c.personal.path(), &NewTddChange { kind: ChangeKind::New, text: "Otro".into() }).is_err());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "esto no es toml");
}

#[test]
fn says_every_folder_when_it_is_not_known_where_the_test_goes() {
    let c = Case::new();
    c.write("web/package.json", "{\"scripts\": {\"test\": \"vitest run\"}, \"devDependencies\": {\"vitest\": \"3\"}}");
    c.write("web/a.test.ts", "test('a', () => {})");
    let n = c.add(ChangeKind::New, "Algo.");
    let text = c.next(n);
    assert!(text.contains("esto: Algo.\n\n"), "{text}");
    assert!(text.contains("corre las pruebas de la carpeta donde la escribiste") && text.contains("\n\nEn `tarifas`:\n"), "{text}");
    assert_eq!((text.matches("--change 1").count(), text.contains("En `web`:\n")), (2, true), "{text}");

    let bare = Case { project: temp_project(&[("a.py", "x = 1\n")]), personal: tempfile::tempdir().unwrap() };
    let n = bare.add(ChangeKind::New, "Algo");
    assert!(bare.next(n).ends_with("guarda el reporte con `--change 1`. `ai-orchestra tests` dice cómo.\n"), "{}", bare.next(n));
}
