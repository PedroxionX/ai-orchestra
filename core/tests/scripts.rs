//! The scripts that a project has, and what a person says about each one. None of them runs here.
mod common;
use app_core::bring_home;
use app_core::scripts::{Script, ScriptMark, ScriptNote, ScriptsView, choose, forget, note, source, view};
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
