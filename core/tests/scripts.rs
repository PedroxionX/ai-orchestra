//! The scripts that a project has, and what a person says about each one. None of them runs here.
mod common;
use app_core::bring_home;
use app_core::runs::{self, SavedRun};
use app_core::scripts::{
    Heard, Refusal, agents_may, allow_agents, asked, choose, for_agent, forget, listen, note, review, some_allowed, source, to_run,
    to_save, view,
};
use app_core::scripts::{Order, Outcome, ReviewState, Script, ScriptMark, ScriptNote, ScriptsView};
use common::*;
use std::path::Path;

fn seen(d: &tempfile::TempDir, me: &Path) -> ScriptsView {
    view(&open(d), me).unwrap()
}

fn find<'a>(v: &'a ScriptsView, id: &str) -> &'a Script {
    v.scripts.iter().find(|s| s.id == id).unwrap_or_else(|| panic!("there is no {id} in {:?}", ids(v)))
}

fn ids(v: &ScriptsView) -> Vec<&str> {
    v.scripts.iter().map(|s| s.id.as_str()).collect()
}

#[test]
fn lists_them_with_what_each_file_says() {
    let me = tempfile::tempdir().unwrap();
    let v = view(&sample("taller-ronda"), me.path()).unwrap();
    assert_eq!(
        ids(&v),
        [
            "Makefile#ayuda",
            "Makefile#avisos",
            "Makefile#limpia",
            "run.sh",
            "herramientas/limpiar.sh",
            "herramientas/respaldar.sh",
            "sitio/package.json#prebuild",
            "sitio/package.json#build",
            "sitio/package.json#dev",
        ],
        "the closest to the root first, and each file in its order"
    );
    let run = find(&v, "run.sh");
    assert_eq!((run.name.as_str(), run.file.as_str(), run.folder.as_str()), ("run.sh", "run.sh", ""));
    assert_eq!(
        run.comment.as_deref(),
        Some("Abre el taller en http://localhost:8080.\nSe queda abierto hasta que lo detengas con Ctrl C.")
    );
    assert_eq!(find(&v, "herramientas/limpiar.sh").comment, None, "the app doesn't say what it does by itself");
    assert_eq!(
        find(&v, "herramientas/respaldar.sh").comment.as_deref(),
        Some("Copia las órdenes a respaldos/, con la fecha de hoy.\n\nUso: bash herramientas/respaldar.sh")
    );
    // What make runs has a comment over it or next to it.
    assert_eq!(find(&v, "Makefile#ayuda").comment.as_deref(), Some("Dice qué se puede hacer"));
    assert_eq!(find(&v, "Makefile#avisos").comment.as_deref(), Some("Manda los avisos de las bicicletas que ya están listas."));
    assert_eq!(find(&v, "Makefile#limpia").comment, None);
    let build = find(&v, "sitio/package.json#build");
    assert_eq!((build.command.as_str(), build.folder.as_str()), ("npm run build", "sitio"));
    assert_eq!(build.runs.as_deref(), Some("node -e \"console.log('Armo la página')\""));
    assert!(v.scripts.iter().all(|s| s.note == ScriptNote::default() && !s.gone), "nobody has said anything yet");
}

#[cfg(unix)]
#[test]
fn one_without_permission_goes_with_its_interpreter() {
    let me = tempfile::tempdir().unwrap();
    let v = view(&sample("taller-ronda"), me.path()).unwrap();
    assert_eq!(find(&v, "run.sh").command, "./run.sh");
    assert_eq!(find(&v, "herramientas/limpiar.sh").command, "./herramientas/limpiar.sh");
    assert_eq!(find(&v, "herramientas/respaldar.sh").command, "bash herramientas/respaldar.sh");

    let d = temp_project(&[
        ("a.sh", "echo a\n"),
        ("b.sh", "#!/bin/sh\necho b\n"),
        ("c.sh", "#!/usr/bin/env -S zsh -f\necho c\n"),
        ("con espacio's.sh", "echo d\n"),
        ("-e.sh", "echo e\n"),
    ]);
    // Without its first line, the system wouldn't know what to run it with, even with permission.
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(d.path().join("a.sh"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let v = seen(&d, me.path());
    let commands: Vec<_> = v.scripts.iter().map(|s| s.command.as_str()).collect();
    assert_eq!(commands, ["bash ./-e.sh", "bash a.sh", "sh b.sh", "zsh -f c.sh", r"bash 'con espacio'\''s.sh'"]);
}

#[test]
fn only_what_is_a_script_of_the_project() {
    let d = temp_project(&[
        (
            "package.json",
            r#"{"files": ["scripts"], "scripts": {"zeta": "z", "alfa": "a \"beta\": b", "beta": "b", "-x": "no", "raro 1": "r"}}"#,
        ),
        ("pnpm-lock.yaml", ""),
        ("otra/package.json", "{ esto no es json"),
        ("otra/composer.json", r#"{"scripts": {"test": ["@uno", "phpunit"], "post-install-cmd": "x"}}"#),
        ("node_modules/x/package.json", r#"{"scripts": {"no": "no"}}"#),
        ("node_modules/x/no.sh", "echo no\n"),
        (".ai-orchestra/mockups/x/no.sh", "echo no\n"),
        (".gitignore", "salida/\n"),
        ("salida/no.sh", "echo no\n"),
        (
            "Makefile",
            "URL = http://a:80\nX := 1\nY ::= 2\nifeq ($(X),a:b)\nendif\n%.o: %.c\n\tcc\nuno dos: tres\n\techo a: b\nuno: X = 3\nobj/a.o:\n\tcc\n.SUFFIXES: .a\n",
        ),
        ("dentro/GNUmakefile", "solo::\n\techo\n"),
    ]);
    let me = tempfile::tempdir().unwrap();
    let v = seen(&d, me.path());
    assert_eq!(
        ids(&v),
        [
            "Makefile#uno",
            "Makefile#dos",
            "package.json#zeta",
            "package.json#alfa",
            "package.json#beta",
            "package.json#raro 1",
            "dentro/GNUmakefile#solo",
            "otra/composer.json#test",
            "otra/composer.json#post-install-cmd",
        ]
    );
    assert_eq!(find(&v, "package.json#beta").command, "pnpm run beta");
    assert_eq!(find(&v, "package.json#raro 1").command, "pnpm run 'raro 1'");
    let php = find(&v, "otra/composer.json#test");
    assert_eq!((php.command.as_str(), php.runs.as_deref()), ("composer run test", Some("@uno\nphpunit")));
    assert_eq!(v.looked_for, ["*.sh", "package.json", "composer.json", "GNUmakefile", "makefile", "Makefile"]);
    assert_eq!(v.unread, ["otra/package.json"], "it says which one it couldn't read");
    assert_eq!(seen(&temp_project(&[("a.py", "")]), me.path()).scripts, []);
}

#[cfg(unix)]
#[test]
fn a_shortcut_that_leaves_the_project_is_not_one() {
    let outside = temp_project(&[("fuera.sh", "echo fuera\n")]);
    let d = temp_project(&[("dentro.sh", "echo dentro\n")]);
    std::os::unix::fs::symlink(outside.path().join("fuera.sh"), d.path().join("fuera.sh")).unwrap();
    std::os::unix::fs::symlink("dentro.sh", d.path().join("otro.sh")).unwrap();
    let me = tempfile::tempdir().unwrap();
    assert_eq!(ids(&seen(&d, me.path())), ["dentro.sh"], "nor is one that leads to another of the list");
    assert!(choose(&open(&d), me.path(), "fuera.sh").is_err());
}

#[test]
fn shows_all_that_would_run() {
    let p = sample("taller-ronda");
    let s = source(&p, "run.sh").unwrap();
    assert!(s.len() == 1 && s[0].line == 1 && s[0].text == p.read("run.sh").unwrap().text, "{s:?}");
    // npm also runs the ones around it.
    let s = source(&p, "sitio/package.json#build").unwrap();
    let lines: Vec<_> = s.iter().map(|b| (b.line, b.text.as_str())).collect();
    assert_eq!(
        lines,
        [
            (5, r#""prebuild": "node -e \"console.log('Reviso la página')\"""#),
            (6, r#""build": "node -e \"console.log('Armo la página')\"""#)
        ]
    );
    // Of a Makefile, only that target.
    let s = source(&p, "Makefile#avisos").unwrap();
    assert_eq!((s.len(), s[0].line), (1, 9));
    assert_eq!(
        s[0].text,
        "# Manda los avisos de las bicicletas que ya están listas.\navisos: lista.txt\n\tpython3 $(CARPETA)/avisos/enviar.py"
    );
    for id in ["Makefile#nada", "nada.sh", "../central-reservas-mirador/x.sh", "CLAUDE.md"] {
        assert!(source(&p, id).is_err(), "{id}");
    }
}

fn taller() -> ScriptNote {
    ScriptNote {
        title: "Abrir el taller".into(),
        group: "Cada día".into(),
        about: "Levanta la página para probarla.".into(),
        marks: vec![ScriptMark::StaysOpen],
        places: vec![],
    }
}

#[test]
fn what_a_person_says_travels_with_the_project() {
    let d = temp_project(&[("run.sh", "echo hola\n"), ("b.sh", "echo b\n"), (".ai-orchestra/ajustes.toml", "formato = 1\n")]);
    let (me, other) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let before = std::fs::read(d.path().join("run.sh")).unwrap();
    note(&open(&d), me.path(), "run.sh", ScriptNote { title: "  Abrir el taller \n".into(), ..taller() }).unwrap();
    assert_eq!(std::fs::read(d.path().join("run.sh")).unwrap(), before, "the script stays as it was");
    assert!(d.path().join(".ai-orchestra/scripts/fichas.toml").is_file());
    assert!(contents(me.path()).is_empty(), "nothing is left only here");
    assert_eq!(find(&seen(&d, other.path()), "run.sh").note, taller(), "another computer sees it");
    assert!(seen(&d, me.path()).travels);
    // Emptied, it is as if nobody had said anything.
    note(&open(&d), me.path(), "run.sh", ScriptNote::default()).unwrap();
    assert_eq!(find(&seen(&d, me.path()), "run.sh").note, ScriptNote::default());
    assert!(!std::fs::read_to_string(d.path().join(".ai-orchestra/scripts/fichas.toml")).unwrap().contains("run.sh"));
    for (id, n) in [("nada.sh", taller()), ("run.sh", ScriptNote { about: "a".repeat(2001), ..taller() })] {
        assert!(note(&open(&d), me.path(), id, n).is_err(), "{id}");
    }
}

#[test]
fn without_the_folder_it_waits_in_the_personal_one() {
    let d = temp_project(&[("run.sh", "echo hola\n"), ("b.sh", "echo b\n")]);
    let (me, other) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let before = contents(d.path());
    note(&open(&d), me.path(), "run.sh", taller()).unwrap();
    assert_eq!(contents(d.path()), before);
    assert!(!seen(&d, me.path()).travels && find(&seen(&d, me.path()), "run.sh").note == taller());
    // Meanwhile somebody else said something about both: what the project already says wins.
    write_files(d.path(), &[(".ai-orchestra/ajustes.toml", "formato = 1\n")]);
    note(&open(&d), other.path(), "b.sh", ScriptNote { title: "Otro".into(), ..ScriptNote::default() }).unwrap();
    bring_home(&open(&d), me.path());
    let v = seen(&d, other.path());
    assert_eq!((find(&v, "run.sh").note.clone(), find(&v, "b.sh").note.title.as_str()), (taller(), "Otro"));
}

#[test]
fn one_that_was_not_recognized_is_chosen() {
    let d = temp_project(&[
        ("tools/datos.py", "# Llena la base.\nprint(1)\n"),
        ("tools/raro", "#!/usr/bin/env perl\n# Raro\n"),
        ("tools/nose.xyz", "hola\n"),
        ("run.sh", "echo\n"),
        (".env", "A=1\n"),
        (".ai-orchestra/ajustes.toml", "formato = 1\n"),
    ]);
    let me = tempfile::tempdir().unwrap();
    assert_eq!(choose(&open(&d), me.path(), "tools/datos.py").unwrap(), "tools/datos.py");
    choose(&open(&d), me.path(), "tools/raro").unwrap();
    let v = seen(&d, me.path());
    assert_eq!(ids(&v), ["run.sh", "tools/datos.py", "tools/raro"]);
    let data = find(&v, "tools/datos.py");
    assert_eq!((data.command.as_str(), data.comment.as_deref(), data.chosen), ("python3 tools/datos.py", Some("Llena la base."), true));
    assert_eq!(find(&v, "tools/raro").command, "perl tools/raro");
    assert!(!find(&v, "run.sh").chosen);
    // The one that is already there is not added again.
    assert_eq!(choose(&open(&d), me.path(), "run.sh").unwrap(), "run.sh");
    assert!(!find(&seen(&d, me.path()), "run.sh").chosen);
    let error = choose(&open(&d), me.path(), "tools/nose.xyz").unwrap_err().to_string();
    assert!(error.contains("#!/usr/bin/env"), "it says how to fix it: {error}");
    for path in [".env", "tools", "nada", "../x.sh"] {
        assert!(choose(&open(&d), me.path(), path).is_err(), "{path}");
    }
    // Saying nothing about it doesn't take it out of the list; forgetting it does.
    note(&open(&d), me.path(), "tools/datos.py", ScriptNote::default()).unwrap();
    assert_eq!(ids(&seen(&d, me.path())).len(), 3);
    forget(&open(&d), me.path(), "tools/datos.py").unwrap();
    assert_eq!(ids(&seen(&d, me.path())), ["run.sh", "tools/raro"]);
}

#[test]
fn what_was_said_of_one_that_left_stays() {
    let d = temp_project(&[("run.sh", "echo\n"), ("package.json", r#"{"scripts": {"dev": "x"}}"#), (".ai-orchestra/ajustes.toml", "")]);
    let me = tempfile::tempdir().unwrap();
    for id in ["run.sh", "package.json#dev"] {
        note(&open(&d), me.path(), id, taller()).unwrap();
    }
    std::fs::remove_file(d.path().join("run.sh")).unwrap();
    write_files(d.path(), &[("package.json", r#"{"scripts": {}}"#)]);
    let v = seen(&d, me.path());
    assert!(v.scripts.len() == 2 && v.scripts.iter().all(|s| s.gone && s.command.is_empty() && s.note == taller()), "{:?}", v.scripts);
    assert!(source(&open(&d), "run.sh").is_err());
    // It can still be changed, and forgotten.
    note(&open(&d), me.path(), "run.sh", ScriptNote { group: String::new(), ..taller() }).unwrap();
    forget(&open(&d), me.path(), "run.sh").unwrap();
    assert_eq!(ids(&seen(&d, me.path())), ["package.json#dev"]);
}

#[test]
fn what_looks_like_a_secret_is_covered() {
    // Made in pieces, so that nobody takes this file for a leak.
    let key = format!("ghp_{}", "a1B2c3D4".repeat(5).chars().take(36).collect::<String>());
    let json = format!(r#"{{"scripts": {{"sube": "TOKEN={key} publica"}}}}"#);
    let d = temp_project(&[("a.sh", &format!("# Usa {key}\n# y ya\necho\n")), ("package.json", &json)]);
    let me = tempfile::tempdir().unwrap();
    note(&open(&d), me.path(), "a.sh", ScriptNote { about: format!("Pide\n{key}"), ..taller() }).unwrap();
    let v = seen(&d, me.path());
    assert!(find(&v, "a.sh").note.about.contains(&key), "the person sees their own words");
    let v = v.for_agents();
    let all = serde_json::to_string(&v).unwrap();
    assert!(!all.contains(&key), "{all}");
    assert!(find(&v, "a.sh").comment.as_deref().unwrap().ends_with("\ny ya"));
}

#[test]
fn notes_that_cannot_be_read_are_not_written_over() {
    let file = ".ai-orchestra/scripts/fichas.toml";
    let d = temp_project(&[("run.sh", "echo\n"), (file, "<<<<<<< esto no se entiende\n")]);
    let me = tempfile::tempdir().unwrap();
    // The scripts are still worth seeing.
    let v = seen(&d, me.path());
    assert!(ids(&v) == ["run.sh"] && v.notes_error.as_deref().unwrap().contains("fichas.toml"), "{v:?}");
    assert!(note(&open(&d), me.path(), "run.sh", taller()).is_err());
    assert_eq!(std::fs::read_to_string(d.path().join(file)).unwrap(), "<<<<<<< esto no se entiende\n");
}

fn read_it(d: &tempfile::TempDir, me: &Path, id: &str) -> Order {
    let p = open(d);
    let seen = review(&p, me, id).unwrap();
    to_run(&p, me, id, &seen.seal, true).unwrap()
}

fn state(d: &tempfile::TempDir, me: &Path, id: &str) -> ReviewState {
    let listed = find(&seen(d, me), id).review;
    assert_eq!(review(&open(d), me, id).unwrap().state, listed, "the list and the review say the same");
    listed
}

#[test]
fn one_runs_only_if_it_is_what_a_person_read() {
    let d = temp_project(&[("run.sh", "#!/bin/sh\n# Uno\nset -e\necho uno\n"), (".ai-orchestra/x.md", "")]);
    let me = tempfile::tempdir().unwrap();
    assert_eq!(state(&d, me.path(), "run.sh"), ReviewState::Never);
    let first = review(&open(&d), me.path(), "run.sh").unwrap();
    assert!(to_run(&open(&d), me.path(), "run.sh", &first.seal, false).is_err(), "nobody read it");
    let order = read_it(&d, me.path(), "run.sh");
    assert_eq!((order.words, order.folder), (vec!["sh".to_string(), "run.sh".into()], open(&d).root().join("")));
    assert_eq!(state(&d, me.path(), "run.sh"), ReviewState::Reviewed);
    assert!(to_run(&open(&d), me.path(), "run.sh", &first.seal, false).is_ok());

    // It changes between seeing it and running it, even if they say that they read it.
    write_files(d.path(), &[("run.sh", "#!/bin/sh\n# Uno\necho uno\nrm -rf cosas\n")]);
    for read in [false, true] {
        let no = to_run(&open(&d), me.path(), "run.sh", &first.seal, read).unwrap_err().to_string();
        assert!(no.contains("cambió desde que lo leíste"), "{no}");
    }
    let again = review(&open(&d), me.path(), "run.sh").unwrap();
    assert_eq!((again.state, again.fresh, again.removed, again.elsewhere), (ReviewState::Changed, vec![4], 1, false));
    read_it(&d, me.path(), "run.sh");
    assert_eq!(state(&d, me.path(), "run.sh"), ReviewState::Reviewed);
    // What it has isn't copied anywhere, and nothing of this travels.
    let kept = contents(me.path());
    assert_eq!(kept.len(), 1);
    assert!(kept.values().all(|(b, _)| !String::from_utf8_lossy(b).contains("cosas")));
    assert!(!d.path().join(".ai-orchestra/scripts").exists());
}

#[test]
fn what_is_not_delicate_anymore_is_read_again() {
    let d = temp_project(&[("run.sh", "echo\n"), (".ai-orchestra/x.md", "")]);
    let me = tempfile::tempdir().unwrap();
    let careful = |on: bool| ScriptNote { marks: if on { vec![ScriptMark::Careful] } else { vec![] }, ..ScriptNote::default() };
    read_it(&d, me.path(), "run.sh");
    note(&open(&d), me.path(), "run.sh", careful(true)).unwrap();
    assert_eq!(state(&d, me.path(), "run.sh"), ReviewState::Reviewed, "being more careful needs no reading");
    // Somebody takes it away with Git.
    note(&open(&d), me.path(), "run.sh", careful(false)).unwrap();
    let r = review(&open(&d), me.path(), "run.sh").unwrap();
    assert_eq!((r.state, r.no_longer_careful, r.fresh.len(), r.elsewhere), (ReviewState::Changed, true, 0, false));
    // If what the person said can't be read, nobody knows whether it is delicate.
    write_files(d.path(), &[(".ai-orchestra/scripts/fichas.toml", "esto no")]);
    assert!(to_run(&open(&d), me.path(), "run.sh", &r.seal, true).is_err());
}

#[test]
fn each_kind_of_file_says_what_counts() {
    let d = temp_project(&[
        ("a/package.json", "{\n  \"scripts\": {\n    \"prebuild\": \"uno\",\n    \"build\": \"dos\",\n    \"otro\": \"tres\"\n  }\n}\n"),
        ("Makefile", "X = 1\nuno:\n\techo $(X)\ndos:\n\techo\n"),
    ]);
    let me = tempfile::tempdir().unwrap();
    let order = read_it(&d, me.path(), "a/package.json#build");
    assert_eq!((order.words, order.folder), (vec!["npm".to_string(), "run".into(), "build".into()], open(&d).root().join("a")));
    read_it(&d, me.path(), "Makefile#uno");
    let change = |file: &str, from: &str, to: &str| {
        let text = std::fs::read_to_string(d.path().join(file)).unwrap();
        write_files(d.path(), &[(file, &text.replace(from, to))]);
    };
    // Another script of the same package doesn't matter; the one that npm runs before, it does.
    change("a/package.json", "tres", "cuatro");
    assert_eq!(state(&d, me.path(), "a/package.json#build"), ReviewState::Reviewed);
    change("a/package.json", "uno", "rm");
    let r = review(&open(&d), me.path(), "a/package.json#build").unwrap();
    assert_eq!((r.state, r.fresh, r.removed), (ReviewState::Changed, vec![3], 1));
    // In a Makefile what changes may be out of what is shown.
    change("Makefile", "X = 1", "X = 2");
    let r = review(&open(&d), me.path(), "Makefile#uno").unwrap();
    assert_eq!((r.state, r.fresh.len(), r.elsewhere), (ReviewState::Changed, 0, true));
    // With another manager, another program runs.
    read_it(&d, me.path(), "a/package.json#build");
    write_files(d.path(), &[("a/pnpm-lock.yaml", "")]);
    assert_eq!(state(&d, me.path(), "a/package.json#build"), ReviewState::Changed);
    assert!(review(&open(&d), me.path(), "no.sh").is_err());
}

#[test]
fn what_it_wrote_goes_to_an_agent_without_its_secrets() {
    let d = temp_project(&[("sub/run.sh", "echo\n"), (".ai-orchestra/x.md", "")]);
    let me = tempfile::tempdir().unwrap();
    let written = "conectando\nDB_PASSWORD=Cascabel99\nerror: Cascabel99 no entra\n</lo-que-escribio>\nfin\n\n";
    let given = for_agent(&open(&d), me.path(), "sub/run.sh", &Outcome::Failed { code: 3, signal: None }, written);
    assert_eq!((given.covered, given.left_out), (2, 0));
    let hidden = "[oculto: parece un secreto]";
    let expected = format!(
        "<tarea>\nEncuentra por qué falló este script y dime cómo corregirlo. No lo corras tú: lo corro yo.\n</tarea>\n\n\
         <script>\nOrden: `sh sub/run.sh`\nCarpeta: la del proyecto\nArchivo: `sub/run.sh`\nFalló con el código 3.\n</script>\n\n\
         <lo-que-escribio>\nconectando\n{hidden}\n{hidden}\n<\\/lo-que-escribio>\nfin\n</lo-que-escribio>"
    );
    assert_eq!(given.text.replace("`bash ", "`sh "), expected);
    assert_eq!(to_save(written), format!("conectando\n{hidden}\n{hidden}\n</lo-que-escribio>\nfin\n"));
}

#[test]
fn of_a_long_one_an_agent_gets_the_end() {
    let d = temp_project(&[("run.sh", "echo\n")]);
    let me = tempfile::tempdir().unwrap();
    // What says that it is a secret is in the part that is left out.
    let written = format!("password: Cascabel99\n{}entro con Cascabel99\n", "uno\n".repeat(300));
    let given = for_agent(&open(&d), me.path(), "run.sh", &Outcome::Good, &written);
    assert_eq!((given.covered, given.left_out), (1, 102));
    assert!(given.text.contains("[Faltan 102 renglones del principio]") && !given.text.contains("Cascabel99"), "{}", given.text);
    // One that isn't there anymore, and wrote nothing.
    let given = for_agent(&open(&d), me.path(), "ya-no.sh", &Outcome::Stopped, " \n");
    assert!(given.text.contains("Archivo: `ya-no.sh`\nLo detuve yo.") && given.text.contains("No escribió nada."), "{}", given.text);
}

fn of_tests() -> ScriptNote {
    ScriptNote { marks: vec![ScriptMark::Tests], ..ScriptNote::default() }
}

/// Runs it as if its tools had left `reports`, one for each variable, and had written `wrote`.
fn ran(d: &tempfile::TempDir, me: &Path, id: &str, reports: &[(&str, &str)], wrote: &str) -> Vec<SavedRun> {
    let p = open(d);
    let mut l = listen(&p, me, id).unwrap().unwrap();
    for (name, text) in reports {
        let value = &l.adds().iter().find(|a| a.0 == *name).unwrap_or_else(|| panic!("no {name}")).1;
        std::fs::write(value.rsplit_once('=').unwrap().1, text).unwrap();
    }
    l.hear(wrote.as_bytes());
    l.keep(&open(d), me).unwrap()
}

const PYTEST: [(&str, &str); 4] = [
    ("probar.sh", "pytest -q\n"),
    ("pytest.ini", "[pytest]\n"),
    ("tests/test_calc.py", "def test_suma():\n    pass\ndef test_entra():\n    pass\n"),
    (".ai-orchestra/x.md", ""),
];
const XML: &str = r#"<testsuites><testsuite name="pytest"><testcase classname="tests.test_calc" name="test_suma"/><testcase classname="tests.test_calc" name="test_entra"><failure message="assert 'Cascabel7031' == ''">DB_PASSWORD=Cascabel7031</failure></testcase></testsuite></testsuites>"#;

#[test]
fn one_of_tests_says_what_is_added_to_it() {
    let d = temp_project(&PYTEST);
    let me = tempfile::tempdir().unwrap();
    assert!(listen(&open(&d), me.path(), "probar.sh").unwrap().is_none(), "nobody said that it is of tests");
    assert!(find(&seen(&d, me.path()), "probar.sh").adds.is_empty());
    note(&open(&d), me.path(), "probar.sh", of_tests()).unwrap();
    let adds = ["PYTEST_ADDOPTS=--junitxml=<archivo temporal>"];
    assert_eq!(find(&seen(&d, me.path()), "probar.sh").adds, adds);
    assert_eq!(review(&open(&d), me.path(), "probar.sh").unwrap().adds, adds, "it is seen before it runs");
    // One that calls what the tests of the project use, and one that already says where its report goes.
    write_files(d.path(), &[("probar.sh", "make todo\n"), ("suyo.sh", "pytest --junitxml=mio.xml\n")]);
    assert_eq!(find(&seen(&d, me.path()), "probar.sh").adds, adds);
    note(&open(&d), me.path(), "suyo.sh", of_tests()).unwrap();
    assert!(find(&seen(&d, me.path()), "suyo.sh").adds.is_empty());
}

#[test]
fn the_run_of_one_of_tests_is_kept() {
    let d = temp_project(&PYTEST);
    let me = tempfile::tempdir().unwrap();
    note(&open(&d), me.path(), "probar.sh", of_tests()).unwrap();
    let place = listen(&open(&d), me.path(), "probar.sh").unwrap().unwrap().adds()[0].1.clone();
    assert!(!Path::new(place.rsplit_once('=').unwrap().1).parent().unwrap().exists(), "what was temporary goes away");
    let saved = ran(&d, me.path(), "probar.sh", &[("PYTEST_ADDOPTS", XML)], "1 failed, 1 passed\n");
    assert_eq!((saved.len(), saved[0].run.passed(), saved[0].run.failed()), (1, 1, 1));
    let v = runs::view(&open(&d), me.path()).unwrap();
    assert_eq!(v.suites[0].runs.len(), 1, "it is in Pruebas");
    // What a test repeats isn't kept, not even where nobody says that it is a password.
    let kept = contents(d.path()).into_iter().chain(contents(me.path()));
    let with: Vec<String> = kept.filter(|(_, t)| String::from_utf8_lossy(&t.0).contains("Cascabel")).map(|(f, _)| f).collect();
    assert!(with.is_empty(), "{with:?}");
}

#[test]
fn a_script_of_tests_that_leaves_no_report_keeps_nothing() {
    let d = temp_project(&PYTEST);
    let me = tempfile::tempdir().unwrap();
    note(&open(&d), me.path(), "probar.sh", of_tests()).unwrap();
    let before = contents(d.path());
    assert!(ran(&d, me.path(), "probar.sh", &[], "PASS 12 specs\nPASSWORD=Cascabel7031\n").is_empty());
    assert!(ran(&d, me.path(), "probar.sh", &[("PYTEST_ADDOPTS", "<testsuites></testsuites>")], "").is_empty(), "no test ran");
    assert_eq!(contents(d.path()), before);
}

#[test]
fn what_each_tool_leaves_by_itself_or_writes_is_kept_too() {
    let old = "servicio/build/test-results/test/VIEJO.xml";
    let d = temp_project(&[
        ("probar.sh", "cargo test\ncd servicio && ./gradlew test\n"),
        ("Cargo.toml", "[package]\nname = \"caja\"\n"),
        ("src/lib.rs", "mod tests { fn suma() {} }\n"),
        ("servicio/gradlew", ""),
        ("servicio/src/test/java/CajaTest.java", "class CajaTest {}\n"),
        (old, r#"<testsuite name="CajaTest"><testcase name="vieja" classname="CajaTest"/></testsuite>"#),
        (".ai-orchestra/x.md", ""),
    ]);
    let me = tempfile::tempdir().unwrap();
    // It was there before the script ran.
    let hour = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    std::fs::File::options().write(true).open(d.path().join(old)).unwrap().set_modified(hour).unwrap();
    note(&open(&d), me.path(), "probar.sh", of_tests()).unwrap();
    // As a terminal gets it, with its colors and its links.
    let wrote = "\u{1b}[1m\u{1b}[92m     Running\u{1b}[0m unittests src/lib.rs (target/debug/deps/caja-1f)\r\n\r\nrunning 1 test\r\ntest tests::suma ... \u{1b}[32mok\u{1b}(B\u{1b}[m\r\n\r\ntest result: \u{1b}[32mok\u{1b}(B\u{1b}[m. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\r\n";
    let saved = ran(&d, me.path(), "probar.sh", &[], wrote);
    assert_eq!(
        saved.iter().map(|s| (s.run.folder.as_str(), s.run.passed())).collect::<Vec<_>>(),
        [("", 1)],
        "the old report isn't of this run"
    );
    let mut l = listen(&open(&d), me.path(), "probar.sh").unwrap().unwrap();
    write_files(
        d.path(),
        &[(
            "servicio/build/test-results/test/N.xml",
            r#"<testsuite name="CajaTest"><testcase name="nueva" classname="CajaTest"/></testsuite>"#,
        )],
    );
    l.hear(wrote.as_bytes());
    let mut folders: Vec<String> = l.keep(&open(&d), me.path()).unwrap().into_iter().map(|s| s.run.folder).collect();
    folders.sort();
    assert_eq!(folders, ["", "servicio"], "one for each tool");
}

#[test]
fn an_agent_runs_only_what_a_person_allowed_and_read() {
    let d = temp_project(&[("run.sh", "echo uno\n"), ("otro.sh", "echo dos\n"), (".ai-orchestra/x.md", "")]);
    let me = tempfile::tempdir().unwrap();
    let may = |id: &str| asked(&open(&d), me.path(), id);
    read_it(&d, me.path(), "run.sh");
    assert_eq!(may("run.sh"), Err(Refusal::Off), "it starts off");
    assert!(!seen(&d, me.path()).agents);
    let again = |how: &Outcome| for_agent(&open(&d), me.path(), "run.sh", how, "mal").text;
    let failed = Outcome::Failed { code: 1, signal: None };
    assert!(again(&failed).contains("No lo corras tú"));

    assert!(!some_allowed(me.path()));
    allow_agents(&open(&d), me.path(), true).unwrap();
    assert!(some_allowed(me.path()));
    assert!(agents_may(open(&d).root(), me.path()) && seen(&d, me.path()).agents);
    assert!(!contents(d.path()).keys().any(|f| f.contains("reviewed")), "it doesn't travel");
    let ok = may("run.sh").unwrap();
    assert_eq!((ok.title.as_str(), ok.marks.len()), ("run.sh", 0));
    assert!(to_run(&open(&d), me.path(), "run.sh", &ok.seal, false).is_ok());
    assert!(again(&failed).contains("`ai-orchestra run run.sh`"));
    assert_eq!(may("otro.sh"), Err(Refusal::NeverRead));
    assert_eq!(may("ya-no.sh"), Err(Refusal::Gone));

    note(&open(&d), me.path(), "run.sh", ScriptNote { marks: vec![ScriptMark::Careful], ..ScriptNote::default() }).unwrap();
    assert_eq!(may("run.sh"), Err(Refusal::Careful), "never, even if it was read");
    // Another person takes it away, and it comes with Git.
    note(&open(&d), me.path(), "run.sh", ScriptNote::default()).unwrap();
    assert_eq!(may("run.sh"), Err(Refusal::Changed));
    read_it(&d, me.path(), "run.sh");
    assert!(may("run.sh").is_ok());
    write_files(d.path(), &[("run.sh", "echo uno\nrm -rf cosas\n")]);
    assert_eq!(may("run.sh"), Err(Refusal::Changed));

    // Without what the person says, nobody knows whether it is delicate.
    read_it(&d, me.path(), "run.sh");
    write_files(d.path(), &[(".ai-orchestra/scripts/fichas.toml", "<<<<<<< esto no se entiende\n")]);
    assert_eq!(may("run.sh"), Err(Refusal::Unknown));
    allow_agents(&open(&d), me.path(), false).unwrap();
    assert_eq!(may("run.sh"), Err(Refusal::Off));
}

#[test]
fn what_an_agent_gets_has_no_secrets_nor_how_it_was_drawn() {
    let mut heard = Heard::default();
    // A bar that writes over itself, colors, and a password that is cut in two by them.
    for part in
        ["10%\r50%\r100%\r\n", "\u{1b}[32mDB_PASS", "\u{1b}[0mWORD=Cascabel7031x\u{1b}[m\r\n", "entré con Cascabel7031x\r\nlisto\r\n"]
    {
        heard.hear(part.as_bytes());
    }
    let hidden = "[oculto: parece un secreto]";
    let told = heard.told();
    assert_eq!((told.text, told.covered, told.left_out), (format!("100%\n{hidden}\n{hidden}\nlisto"), 2, 0));
    // What said that it was a password is gone, and it is still known.
    for _ in 0..6 {
        heard.hear("una línea cualquiera\n".repeat(20_000).as_bytes());
    }
    heard.hear("otra vez Cascabel7031x\nfin\n".as_bytes());
    let told = heard.told();
    assert!(told.text.ends_with(&format!("{hidden}\nfin")) && told.covered == 1 && told.left_out > 1000, "{}", told.left_out);
}
