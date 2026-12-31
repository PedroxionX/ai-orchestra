//! Runs the real command, as an agent would.

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

/// Output, errors and exit code. The personal folder is an empty one.
fn run(args: &[&str], input: &str) -> (String, String, i32) {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/central-reservas-mirador");
    let home = tempfile::tempdir().unwrap();
    let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
    c.args(args).current_dir(root).env("XDG_DATA_HOME", home.path()).env("HOME", home.path());
    let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
    let o = child.wait_with_output().unwrap();
    assert_eq!(std::fs::read_dir(home.path()).unwrap().count(), 0, "it must not write");
    (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
}

const PROMPT: &str = ".ai-orchestra/cuaderno/prompts/redisenar-disponibilidad.md";
#[test]
fn lists_the_scripts_without_running_them() {
    let on = |args: &[&str]| run(&[&["scripts", "--project", "../taller-ronda"], args].concat(), "");
    let (out, err, code) = on(&[]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(out.starts_with("Makefile\n  make ayuda\n    Its file says: Dice qué se puede hacer\n"), "{out}");
    assert!(out.contains("\nsitio/package.json\n  npm run prebuild, from sitio/\n    It runs: node -e"), "{out}");
    assert!(out.ends_with("They run from the window, when a person asks for it.\n"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&on(&["--json"]).0).unwrap();
    assert_eq!(data["scripts"][3]["id"], "run.sh");
    let (out, _, code) = run(&["scripts", "--project", "docs"], "");
    assert!(code == 0 && out.starts_with("No scripts were found. These were looked for: *.sh, package.json,"), "{out}");
}

#[test]
fn an_agent_reads_the_cards_proposes_one_and_leaves_them_to_be_reviewed() {
    let base = tempfile::tempdir().unwrap();
    let project = base.path().join("p");
    let card = |n: u8, state: &str, title: &str| {
        let text = format!(
            "+++\nformato = 1\nnumero = {n}\n{state}\nlugar = {n}\n\ntitulo = \"{title}\"\n+++\n\nDe qué trata.\n\n## Criterios de aceptación\n\n- [ ] Se nota\n"
        );
        let path = project.join(format!(".ai-orchestra/trabajo/tarjetas/{n}-x.md"));
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    };
    card(1, "estado = \"en-curso\"", "Avisar");
    card(2, "", "Después");
    let work = |args: &[&str], input: &str| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.arg("work").args(args).current_dir(&project).env("XDG_DATA_HOME", base.path().join("data")).env("HOME", base.path());
        let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
        let o = child.wait_with_output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (out, err, code) = work(&[], "");
    assert_eq!((err.as_str(), code), ("", 0));
    assert_eq!(out, "En curso\n  1 HU: Avisar\n\nBacklog\n  2 HU: Después\n\nThe text to work on one: `ai-orchestra work number --next`\n");
    let (out, ..) = work(&["1"], "");
    assert!(out.starts_with("1 HU: Avisar\n  En curso\n\nDe qué trata.\n\nIt is ready when\n  [ ] Se nota\n"), "{out}");
    let (out, ..) = work(&["1", "--next"], "");
    assert!(out.contains("\n    ai-orchestra work 1 --to \"Por revisar\" --author \"tu nombre\"\n"), "{out}");
    assert!(!work(&["1", "--next", "--plain"], "").0.contains('<'));

    // One that stops halfway says how far it got, and the next one gets it.
    let note = ["1", "--to", "En curso", "--author", "Codex", "--note", "Falta el acento."];
    assert_eq!(work(&note, "").2, 0);
    assert!(work(&["1"], "").0.starts_with("1 HU: Avisar\n  En curso, left there by Codex\n  How far it got: Falta el acento.\n"));
    assert!(work(&["1", "--next"], "").0.contains("<contexto titulo=\"En qué quedó\">\nFalta el acento.\n"));

    // The line that the text gives is the one that works.
    let (out, _, code) = work(&["1", "--to", "Por revisar", "--author", "Claude Code"], "");
    assert_eq!(
        (out.as_str(), code),
        ("1 HU: Avisar is now in \"Por revisar\".\nThe person reviews it and moves it to \"Hecho\". There is 1 criterion to check.\n", 0)
    );
    assert!(work(&[], "").0.starts_with("Por revisar (this is as far as an agent moves them)\n  1 HU: Avisar (left by Claude Code)\n"));
    for no in ["Hecho", "backlog", "nada"] {
        let (out, err, code) = work(&["1", "--to", no, "--author", "Claude Code"], "");
        assert!(out.is_empty() && code == 1 && !err.is_empty(), "{no}: {err}");
    }
    assert_eq!(work(&["1", "--to", "En curso"], "").2, 2);

    let (out, _, code) = work(
        &[
            "--title",
            "De noche no",
            "--author",
            "Codex",
            "--reason",
            "Se quejaron",
            "--kind",
            "bug",
            "--about",
            "-",
            "--criterion",
            "Espera",
            "--criterion",
            "Avisa",
        ],
        "Con **texto**.\n",
    );
    assert_eq!((out.as_str(), code), ("Proposed: 3 Bug: De noche no. It isn't work yet: the person accepts it or not, in Trabajo.\n", 0));
    assert!(work(&[], "").0.contains("\nProposed, for the person to accept\n  3 Bug: De noche no, by Codex\n"));
    let data: serde_json::Value = serde_json::from_str(&work(&["3", "--json"], "").0).unwrap();
    assert_eq!((data["text"]["about"].as_str(), data["text"]["criteria"][1]["text"].as_str()), (Some("Con **texto**."), Some("Avisa")));
    assert_eq!(work(&["3", "--to", "En curso", "--author", "Codex"], "").2, 1);
    for bad in [
        &["--title", "x"][..],
        &["--title", "x", "--author", "y"],
        &["--criterion", "x"],
        &["1", "--title", "x"],
        &["--next"],
        &["--to", "En curso"],
        &["1", "--author", "x"],
        &["1", "--note", "x"],
        &["--note", "x"],
        &["--title", "x", "--author", "y", "--reason", "z", "--note", "x"],
        &["1", "2"],
        &["--kind", "cosa"],
    ] {
        assert_eq!(work(bad, "").2, 2, "{bad:?}");
    }
}

const HEAD: &str = "+++\nformato = 1\ntitulo = \"T\"\n+++\n";

#[test]
fn lists_the_pieces_of_both_notebooks() {
    let (out, _, code) = run(&["pieces"], "");
    assert_eq!(code, 0);
    assert!(out.contains("mockups (personal): Propuestas visuales antes de programar\n  What it is: entrega\n  Its result is seen in: the Mockups section, with `ai-orchestra mockup`\n  cantidad: a number from 2 to 6; can go next to the name\n"), "{out}");
    assert!(out.contains("limites (project): Qué no se toca en Mirador"), "{out}");
    assert!(!out.contains("limites (personal)"));
    let (out, _, _) = run(&["pieces", "mockups", "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["pieces"][0]["options"][0]["type"], "numero");
    assert_eq!(data["pieces"][0]["purpose"], "entrega");
    assert_eq!(run(&["pieces", "nada"], "").2, 1);
}

#[test]
fn assembles_the_same_text_as_the_core() {
    let (out, _, code) = run(&["build", PROMPT], "");
    assert_eq!(code, 0);
    assert!(out.starts_with("<tarea>\nRediseña la pantalla") && out.ends_with("sin ayuda.\n</terminado-cuando>\n"), "{out}");
    let (plain, _, code) = run(&["build", PROMPT, "--plain"], "");
    assert_eq!(code, 0);
    assert!(plain.starts_with("Rediseña la pantalla") && plain.ends_with("sin ayuda.\n") && !plain.contains('<'), "{plain}");
    for (args, text) in [(&["build", PROMPT, "--json"][..], out), (&["build", PROMPT, "--json", "--plain"], plain)] {
        assert_eq!(serde_json::from_str::<serde_json::Value>(&run(args, "").0).unwrap()["text"], text);
    }
}

#[test]
fn says_what_to_fix() {
    assert_eq!(
        run(&["validate", PROMPT], ""),
        ("The prompt is right. Uses: mockups, limites, terminado-cuando.\n".into(), String::new(), 0)
    );
    let bad = format!("{HEAD}```pieza mockups 9\n```\n");
    let expected = "Line 5: In `mockups`, `cantidad` can't be 9. Use a number from 2 to 6.\n";
    assert_eq!(run(&["validate", "-"], &bad), (expected.into(), String::new(), 1));
    // The final text goes alone to the output, so a mistake is never saved as if it were one.
    assert_eq!(run(&["build", "-"], &bad), (String::new(), expected.into(), 1));
    let (out, _, code) = run(&["validate", "-", "--json"], &bad);
    assert_eq!((serde_json::from_str::<serde_json::Value>(&out).unwrap()["errors"][0]["line"].as_u64(), code), (Some(5), 1));
    assert_eq!(run(&["validate", ".ai-orchestra/cuaderno/piezas/limites.md"], "").2, 0);
}

#[test]
fn shows_what_the_explorer_shows() {
    let (out, _, code) = run(&["map", "servicios/reservas"], "");
    assert_eq!(code, 0);
    assert!(out.contains("servicios/reservas/CLAUDE.md"), "{out}");
    let (out, _, _) = run(&["map", "servicios/reservas", "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["folder"], "servicios/reservas");
    assert_eq!(data["instructions"][0]["path"], "CLAUDE.md");
}

#[test]
fn explains_an_order_it_does_not_understand() {
    for args in [&["do"][..], &["build"], &["build", "a", "b"], &["--odd"], &["pieces", "--project"], &["map", "--plain"]] {
        let (out, err, code) = run(args, "");
        assert!(out.is_empty() && err.contains("ai-orchestra help") && code == 2, "{args:?} {err}");
    }
    assert_eq!(run(&["help"], "").2, 0);
    // Whoever follows an old guide is told the new name.
    for (args, now) in [(&["proponer", "x.md"][..], "propose"), (&["pieces", "--proyecto", "."], "--project")] {
        let (out, err, code) = run(args, "");
        assert!(out.is_empty() && err.contains(&format!("It's now `{now}`.")) && code == 2, "{err}");
    }
    let version = format!("ai-orchestra {}\n", env!("CARGO_PKG_VERSION"));
    assert_eq!(run(&["--version"], ""), (version, String::new(), 0));
    assert_eq!(run(&["build", "no-existe.md"], ""), (String::new(), "There is no file `no-existe.md`.\n".into(), 1));
}

#[test]
fn says_how_far_each_spec_is_and_what_comes_next() {
    let on = |args: &[&str]| run(&[args, &["--project", "../taller-ronda"]].concat(), "");
    let (out, _, code) = on(&["specs"]);
    assert_eq!(code, 0);
    let first = "In progress\n  002  Avisos de entrega (active)\n    Next: Go on with the tasks. 4 of 9 tasks are done. T004 is next, in \"Fase 2: Mandar el aviso (Historia 1)\".\n";
    assert!(out.contains(first), "{out}");
    assert!(out.contains("What comes next isn't known. `tasks.md` has nothing to check off."), "{out}");
    assert!(out.contains(".specify/memory/constitution.md (still the template)\n"), "{out}");

    // By its number, its name or its folder.
    let (out, _, code) = on(&["specs", "f13"]);
    assert_eq!(code, 0);
    assert!(out.starts_with("F13  Repuestos en existencia\nspecs/features/F13-repuestos\n"), "{out}");
    let (out, _, _) = on(&["specs", "specs/002-avisos-de-entrega/"]);
    assert_eq!(out, on(&["specs", "002-avisos-de-entrega"]).0);
    assert!(out.contains("plan.md:14  ¿el taller abre en domingo?\n") && out.contains("tasks.md:17: T004 [Avisos]"), "{out}");
    assert!(out.contains("It will NOT get servicio/ordenes/AGENTS.md, because `CLAUDE.md` exists\n"), "{out}");
    assert_eq!(on(&["specs", "999"]).2, 1);

    let data: serde_json::Value = serde_json::from_str(&on(&["specs", "002", "--json"]).0).unwrap();
    assert_eq!((&data["step"], &data["tasks"]["done"]), (&"implement".into(), &4.into()));
    assert_eq!(data["guides"][1]["path"], "servicio/avisos/CLAUDE.md");
    let all: serde_json::Value = serde_json::from_str(&on(&["specs", "--json"]).0).unwrap();
    assert_eq!(all["kits"][0]["specs"].as_array().unwrap().len(), 5);

    let (out, _, code) = run(&["specs"], "");
    assert_eq!((out.as_str(), code), ("This project doesn't use Spec Kit: it has no `.specify/` folder.\n", 0));
}

#[test]
fn the_text_of_a_step_is_the_one_that_is_copied() {
    let on = |args: &[&str]| run(&[&["specs"], args, &["--project", "../taller-ronda"]].concat(), "");
    let (out, err, code) = on(&["004", "--next", "--piece", "limites"]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(
        out.starts_with("/speckit-plan <tarea>\nTrabaja en specs/004-turnos. Usa SPECIFY_FEATURE_DIRECTORY=specs/004-turnos, porque"),
        "{out}"
    );
    assert!(out.ends_with("</restricciones>\n"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&on(&["004", "--next", "--piece", "limites", "--json"]).0).unwrap();
    assert_eq!((data["text"].as_str().unwrap(), data["command"].as_str().unwrap()), (out.as_str(), "/speckit-plan"));
    assert!(on(&["002", "--step", "analyze", "--agent", "codex", "--plain"]).0.starts_with("$speckit-analyze Trabaja en specs/002"));
    let (out, _, _) = on(&["sitio", "--step", "specify", "--ask", "Una página de horarios.", "--agent", "claude"]);
    assert!(out.contains("Colócate en la carpeta sitio, donde está Spec Kit.\n\nUna página de horarios.\n"), "{out}");
    assert_eq!(on(&[".", "--step", "constitution"]).0, "/speckit-constitution\n");

    for (args, said) in [
        (
            &["F13", "--next"][..],
            "What comes next isn't known. `tasks.md` has nothing to check off. That's not enough to know how far it is or what comes next. Choose it with `--step`.",
        ),
        (&["--step", "specify", "--ask", "x"], "Spec Kit is in several folders. Write which one:\n  .\n  sitio"),
        (&["002", "--next", "--piece", "no-hay"], "There is no piece `no-hay`."),
        (&[".", "--step", "specify"], "What you want to build is missing."),
        (&["002", "--step", "specify", "--ask", "x"], "That spec is already written."),
        (&["sitio", "--step", "specify", "--ask", "x"], "isn't known. Say it with `--agent claude`."),
        (&["002", "--next", "--agent", "otro"], "How `otro` writes the commands isn't known."),
    ] {
        let (out, err, code) = on(args);
        assert!(out.is_empty() && err.contains(said) && code == 1, "{args:?}: {code} {err}");
    }
    for args in [&["--next"][..], &["002", "--step", "otro"], &["002", "--piece", "limites"], &["002", "--next", "--step", "plan"]] {
        assert_eq!(on(args).2, 2, "{args:?}");
    }
}

#[test]
fn what_was_said_about_a_document_is_a_text_too() {
    use app_core::specs::{NewComment, add_comment};
    let (d, home) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join(path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(path), text).unwrap();
    };
    write(".specify/x", "");
    write("specs/001-a/spec.md", "# A\n\n## Uno\n\ndos\n\ntres\n");
    write("specs/001-a/plan.md", "# Plan\n");
    let on = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.arg("specs").args(args).current_dir(d.path()).env("XDG_DATA_HOME", home.path()).env("HOME", home.path());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    assert_eq!(on(&["001", "--fix", "spec.md"]), (String::new(), "There are no comments on `specs/001-a/spec.md` yet.\n".into(), 1));
    let project = app_core::Project::open(d.path()).unwrap();
    for (line, quote, text) in [(5, "dos", "Que sean cuatro."), (7, "tres", "Sobra.\nQuítalo.")] {
        let new = NewComment { path: "specs/001-a/spec.md".into(), line, quote: quote.into(), text: text.into() };
        add_comment(&project, &home.path().join("ai-orchestra"), &new).unwrap();
    }
    let (out, err, code) = on(&["001", "--fix", "spec.md", "--piece", "limites"]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(
        out.starts_with("<tarea>\nCorrige `specs/001-a/spec.md`") && out.contains("1. Línea 5, en «Uno»:\n   > dos\n\n   Que sean cuatro."),
        "{out}"
    );
    assert!(out.ends_with("</restricciones>\n"), "{out}");
    // Its line changed: it waits.
    write("specs/001-a/spec.md", "# A\n\n## Uno\n\ndos\n\n3\n");
    let (out, err, code) = on(&["001", "--fix", "specs/001-a/spec.md"]);
    assert!(!out.contains("Sobra") && err.starts_with("1 comment is left out, because the line changed.") && code == 0, "{out}{err}");
    let data: serde_json::Value = serde_json::from_str(&on(&["001", "--fix", "spec.md", "--json"]).0).unwrap();
    assert_eq!((data["text"].as_str().unwrap(), &data["comments"], &data["waiting"]), (out.as_str(), &1.into(), &1.into()));
    let all: serde_json::Value = serde_json::from_str(&on(&["001", "--json"]).0).unwrap();
    assert_eq!((&all["comments"][0]["line"], &all["comments"][1]["state"]), (&5.into(), &"changed".into()));
    let (out, _, _) = on(&["001"]);
    let said = "\nWhat the person said about it\n  specs/001-a/spec.md:5\n    Que sean cuatro.\n  specs/001-a/spec.md (its line changed, so it waits; it used to say: tres)\n    Sobra.\n    Quítalo.\n  The text that asks for it: `ai-orchestra specs 001 --fix spec.md`\n";
    assert!(out.contains(said), "{out}");

    assert!(on(&["001", "--fix", "otro.md"]).1.contains("has no document `otro.md`. It has:\n  spec.md\n  plan.md"));
    for args in
        [&["--fix", "spec.md"][..], &["001", "--fix", "spec.md", "--next"], &["001", "--fix", "spec.md", "--ask", "x"], &["001", "--fix"]]
    {
        assert_eq!(on(args).2, 2, "{args:?}");
    }
}

#[test]
fn two_specs_with_the_same_number_are_told_apart_by_their_folder() {
    let d = tempfile::tempdir().unwrap();
    for f in [".specify/x", "specs/001-a/spec.md", "specs/web/001-b/spec.md"] {
        std::fs::create_dir_all(d.path().join(f).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(f), "# A\n").unwrap();
    }
    let on = |spec: &str| run(&["specs", spec, "--project", d.path().to_str().unwrap()], "");
    assert_eq!(
        on("001"),
        (String::new(), "There are several called `001`. Write the folder:\n  specs/001-a\n  specs/web/001-b\n".into(), 1)
    );
    assert_eq!(on("001-b").2, 0);
}

#[test]
fn without_a_person_to_answer_it_only_shows_what_it_would_move() {
    let d = tempfile::tempdir().unwrap();
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join(path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(path), text).unwrap();
    };
    write("p/.cuaderno/prompts/x.md", &format!("{HEAD}Hola."));
    write("data/cuaderno/state.toml", "");
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path());
        let o = c.stdin(Stdio::null()).output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (out, err, code) = run(&["migrate"]);
    assert!(out.contains("  .cuaderno/prompts/x.md\n    → .ai-orchestra/cuaderno/prompts/x.md\n"), "{out}");
    assert!(out.contains("cuaderno/state.toml") && out.contains("a person runs `ai-orchestra migrate`"), "{out}");
    assert_eq!((err.as_str(), code), ("", 0));
    let data: serde_json::Value = serde_json::from_str(&run(&["migrate", "--json"]).0).unwrap();
    assert_eq!(data["folders"][1]["files"][0]["to"], ".ai-orchestra/cuaderno/prompts/x.md");
    // The earlier folder keeps working, and the text goes alone to the output.
    let (out, err, code) = run(&["build", ".cuaderno/prompts/x.md"]);
    assert_eq!((out.as_str(), code), ("<tarea>\nHola.\n</tarea>\n", 0));
    assert_eq!(err.matches("`ai-orchestra migrate`").count(), 2, "{err}");
    assert!(!d.path().join("p/.ai-orchestra").exists() && !d.path().join("data/ai-orchestra").exists());
}

#[test]
fn without_a_person_to_answer_it_only_shows_what_it_would_prepare() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("p/app")).unwrap();
    std::fs::write(d.path().join("p/app/uno.py"), "").unwrap();
    std::fs::write(d.path().join("p/AGENTS.md"), "# Hola\n\nQué es.\n").unwrap();
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path()).stdin(Stdio::null());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (out, err, code) = run(&["init"]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(out.contains(".ai-orchestra/INDICE.md (new): Where to work, by task\n  | # Dónde trabajar\n"), "{out}");
    assert!(out.contains("  | Qué es.\n  |\n+ | Antes de cambiar algo, busca tu tarea en"), "{out}");
    assert!(out.contains("Nothing was written.") && out.contains("Copy this and paste it"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&run(&["init", "--json"]).0).unwrap();
    assert_eq!((&data["files"][0]["new"], &data["files"][1]["new_lines"]), (&true.into(), &serde_json::json!([5, 7])));
    assert_eq!(run(&["init", "algo"]).2, 2);
    // The terminal always speaks English; what it writes follows the project, or what is asked.
    let (out, _, _) = run(&["init", "--lang", "en"]);
    assert!(
        out.contains(".ai-orchestra/ajustes.toml (new): ")
            && out.contains("  | idioma = \"en\"\n")
            && out.contains("  | # Where to work\n"),
        "{out}"
    );
    assert_eq!((run(&["init", "--lang", "fr"]).2, run(&["init", "--lang"]).2, run(&["pieces", "--lang", "en"]).2), (2, 2, 2));
    assert_eq!(std::fs::read_to_string(d.path().join("p/AGENTS.md")).unwrap(), "# Hola\n\nQué es.\n");
    assert!(!d.path().join("p/.ai-orchestra").exists() && !d.path().join("data").exists());
}

#[test]
fn proposes_without_touching_the_original() {
    let d = tempfile::tempdir().unwrap();
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join(path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(path), text).unwrap();
    };
    let piece = |n: u8| format!("+++\nformato = 1\nnombre = \"tope\"\ndescripcion = \"Un tope\"\n+++\n\nNo pases de {n}.\n");
    write("p/.ai-orchestra/cuaderno/piezas/tope.md", &piece(3));
    write("tope.md", &piece(5));
    write("mala.md", &piece(5).replace("formato = 1\n", ""));
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path()).stdin(Stdio::null());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap() + &String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    assert_eq!(run(&["proposals"]), ("There are no proposals.\n".into(), 0));
    let (out, code) = run(&["propose", "../tope.md"]);
    assert!(code == 2 && out.contains("--reason"), "{out}");
    assert_eq!(run(&["validate", "../tope.md", "--reason", "x"]).1, 2);
    assert_eq!(run(&["propose", "../mala.md", "--reason", "x"]).1, 1);
    assert!(!d.path().join("p/.ai-orchestra/cuaderno/propuestas").exists() && !d.path().join("data").exists());

    let (out, code) = run(&["propose", "../tope.md", "--reason", "Tres es poco", "--author", "Un agente"]);
    assert_eq!(code, 0, "{out}");
    assert_eq!(
        out,
        "It's in the project's tray: changes a piece that nobody uses yet, \"tope\".\nThe original wasn't changed. A person reviews it in AI Orchestra, in Propuestas.\n"
    );
    assert_eq!(std::fs::read_to_string(d.path().join("p/.ai-orchestra/cuaderno/piezas/tope.md")).unwrap(), piece(3));
    write("p/.ai-orchestra/cuaderno/prompts/a.md", "+++\nformato = 1\ntitulo = \"A\"\n+++\n\n```pieza tope\n```\n");
    write("tope.md", &piece(5).replace("+++\n\n", "\n[opciones.n]\ntipo = \"numero\"\nobligatoria = true\n+++\n\n{{n}} "));
    let (out, code) = run(&["propose", "../tope.md", "--reason", "x"]);
    assert!(code == 0 && out.contains("Warning: if accepted, the prompt \"A\" stops working. "), "{out}");
    std::fs::remove_dir_all(d.path().join("p/.ai-orchestra/cuaderno/propuestas/tope-2")).unwrap();
    let (out, _) = run(&["proposals"]);
    assert!(out.contains("  Who: Un agente\n  Why: Tres es poco\n  State: waiting for a person to review it\n"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&run(&["proposals", "--json"]).0).unwrap();
    assert_eq!(
        (&data["proposals"][0]["file"], &data["proposals"][0]["changes"]),
        (&".ai-orchestra/cuaderno/piezas/tope.md".into(), &1.into())
    );
}

#[test]
fn shows_the_architecture_and_how_to_make_it() {
    let (out, _, code) = run(&["architecture"], "");
    assert!(code == 0 && out.contains("→ Tarifas: pregunta el precio"), "{out}");
    let folder = tempfile::tempdir().unwrap();
    std::fs::write(folder.path().join("AGENTS.md"), "# Guía\n").unwrap();
    let project = folder.path().to_str().unwrap();
    let (out, _, code) = run(&["architecture", "--project", project], "");
    assert!(
        code == 0 && out.contains("has no architecture diagram yet") && out.contains("propose .ai-orchestra/borradores/arquitectura.toml"),
        "{out}"
    );
    let (out, _, _) = run(&["architecture", "--project", project, "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert!(data["architecture"].is_null() && data["assignment"].is_string(), "{out}");
}

#[test]
fn shows_the_structure_of_a_file() {
    let file = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../examples/central-reservas-mirador/servicios/reservas/src/main/java/mx/mirador/reservas/ReservaService.java"
    );
    let (out, _, code) = run(&["structure", file], "");
    assert!(
        code == 0 && out.starts_with("servicios/reservas/") && out.contains("    9   + method cancelar(UUID, String): Reembolso\n"),
        "{out}"
    );
    let (out, _, _) = run(&["structure", file, "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["structure"][0]["contains"][4]["visibility"], "protected", "{out}");
    let guide = concat!(env!("CARGO_MANIFEST_DIR"), "/../examples/central-reservas-mirador/AGENTS.md");
    assert_eq!(run(&["structure", guide], "").2, 1);
    assert_eq!(run(&["structure"], "").2, 2);
}

#[cfg(target_os = "linux")]
/// Runs it as if it were installed in `home`, with a `curl` that answers what GitHub would say. It never uses the network.
fn update(home: &Path, args: &[&str], latest: &str) -> (String, String, i32) {
    let (bin, fake) = (home.join(".local/bin"), home.join("fake"));
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::create_dir_all(&fake).unwrap();
    std::fs::copy(env!("CARGO_BIN_EXE_ai-orchestra"), bin.join("ai-orchestra")).unwrap();
    let script = format!(
        "#!/bin/sh\nfor a; do url=$a; done\ncase $url in\n*/releases/latest) {latest} ;;\n*/VERSIONADO.md) printf '## Historial\\n\\n### 99.0.0 (hoy)\\n\\n- Algo nuevo.\\n\\n### 0.0.1 (antes)\\n\\n- Viejo.\\n' ;;\n*) echo \"$url\" >>\"$HOME/downloaded\" ;;\nesac\n"
    );
    std::fs::write(fake.join("curl"), script).unwrap();
    assert!(Command::new("chmod").arg("+x").arg(fake.join("curl")).status().unwrap().success());
    let path = format!("{}:{}", fake.display(), std::env::var("PATH").unwrap());
    let o = Command::new(bin.join("ai-orchestra")).args(args).env("HOME", home).env("PATH", path).stdin(Stdio::null()).output().unwrap();
    assert!(!home.join("downloaded").exists(), "nobody accepted");
    (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
}

#[cfg(target_os = "linux")]
#[test]
fn without_a_person_to_answer_it_only_says_what_would_be_updated() {
    let home = tempfile::tempdir().unwrap();
    let this = env!("CARGO_PKG_VERSION");
    let page = |v: &str| format!("printf https://github.com/PedroxionX/ai-orchestra/releases/tag/v{v}");
    let (out, err, code) = update(home.path(), &["update"], &page("99.0.0"));
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(
        out.starts_with(&format!("You have {this}, and 99.0.0 is out.\n\n99.0.0 (hoy)\n\n- Algo nuevo.\n\nNothing was installed.")),
        "{out}"
    );
    assert!(!out.contains("Viejo"), "{out}");

    let (out, _, _) = update(home.path(), &["update", "--json"], &page("99.0.0"));
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!((&data["newer"], &data["latest"], &data["blocked"]), (&true.into(), &"99.0.0".into(), &serde_json::Value::Null));

    // The same one, or an older one: it never goes back.
    for v in [this, "0.0.1"] {
        assert_eq!(update(home.path(), &["update"], &page(v)).0, format!("You have {this}. There is no newer one on GitHub.\n"));
    }
    let (out, err, code) = update(home.path(), &["update"], "exit 6");
    assert_eq!((out.as_str(), code), ("", 1));
    assert!(err.contains("Couldn't connect to GitHub"), "{err}");
    assert!(update(home.path(), &["update"], "printf https://example.com/otra").2 == 1);
}

#[test]
fn the_browser_is_only_opened_for_a_folder_that_exists() {
    for (args, says) in [
        (&["web", "nada"][..], "There is no folder `nada`."),
        (&["web", ".", "more"], "takes a single argument"),
        (&["web", "--port", "x"], "--port needs a number"),
        (&["pieces", "--port", "4180"], "`--port` only works with `web`."),
        (&["pieces", "--devices"], "`--devices` only works with `web`."),
    ] {
        let (out, err, code) = run(args, "");
        assert!(out.is_empty() && err.contains(says) && code != 0, "{args:?}: {err}");
    }
}

#[test]
fn a_device_can_be_taken_out() {
    let home = tempfile::tempdir().unwrap();
    let state = home.path().join("ai-orchestra/state.toml");
    std::fs::create_dir_all(state.parent().unwrap()).unwrap();
    let device = |name: &str| format!("[[devices]]\nname = \"{name}\"\nuser = \"ana@example.com\"\nkey = \"abc\"\nadded_at = 1\n");
    std::fs::write(&state, device("iPhone") + &device("iPhone 2")).unwrap();
    let run = |args: &[&str]| {
        let o = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"))
            .args(args)
            .env("XDG_DATA_HOME", home.path())
            .env("HOME", home.path())
            .output()
            .unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    assert_eq!(run(&["devices"]).0, "iPhone (ana@example.com)\niPhone 2 (ana@example.com)\n");
    assert!(!run(&["devices", "--json"]).0.contains("abc"), "not even the fingerprint of the key is shown");
    assert_eq!(run(&["devices", "remove", "iPhone"]), ("`iPhone` can't come in anymore.\n".into(), String::new(), 0));
    assert_eq!(run(&["devices"]).0, "iPhone 2 (ana@example.com)\n");
    let (_, err, code) = run(&["devices", "remove", "iPhone"]);
    assert!(err.contains("There is no device `iPhone`") && code == 1, "{err}");
    assert_eq!(run(&["devices", "delete"]).2, 2);
}

const CARGO_FAILS: &str = "     Running unittests src/lib.rs (target/debug/deps/a-1f)\n\nrunning 2 tests\ntest tests::cobra ... FAILED\ntest tests::suma ... ok\n\nfailures:\n\n---- tests::cobra stdout ----\nthread 'tests::cobra' panicked at src/lib.rs:2:9:\nno cobra\n\n\nfailures:\n    tests::cobra\n\ntest result: FAILED. 1 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n";

#[test]
fn a_run_of_the_tests_is_kept_and_told() {
    let project = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    for (path, text) in [
        (".ai-orchestra/ajustes.toml", "formato = 1\n"),
        ("Cargo.toml", "[package]\nname = \"a\"\n"),
        ("src/lib.rs", "mod tests {\n fn cobra() {}\n fn suma() {}\n}\n"),
    ] {
        let path = project.path().join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let run = |args: &[&str], input: &str| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(project.path().join("src")).env("XDG_DATA_HOME", home.path()).env("HOME", home.path());
        let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
        let o = child.wait_with_output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };

    let how = "  From the project's root:\n    cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -\n";
    assert_eq!(run(&["tests"], ""), (format!("the project's root: no run is saved\n\nTo save a run\n{how}"), String::new(), 0));

    let (out, _, code) = run(&["tests", "--save", "-"], CARGO_FAILS);
    assert_eq!(code, 1, "something has to be fixed");
    assert!(out.starts_with("Saved.\n\nthe project's root: 1 of 2 failed\n  Last run: "), "{out}");
    assert!(out.contains("\n  Fails: tests::cobra\n    src/lib.rs:2\n    Since "), "{out}");
    assert!(out.ends_with(", and no run before it is saved\n    | no cobra\n"), "{out}");

    let passes = CARGO_FAILS.split("\nfailures:").next().unwrap().replace("FAILED", "ok")
        + "\ntest result: ok. 2 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n";
    let (out, _, code) = run(&["tests", "--save", "-"], &passes);
    assert_eq!(code, 0);
    assert!(out.contains("the project's root: 2 passed\n") && !out.contains("cobra"), "{out}");

    let (out, _, code) = run(&["tests", "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    let suite = &data["suites"][0];
    assert_eq!(
        (code, suite["runs"].as_array().unwrap().len(), &suite["last"]["result"], &suite["last"]["passed"]),
        (0, 2, &"passed".into(), &2.into())
    );

    assert_eq!(run(&["tests", "cobra", "--fix"], ""), (String::new(), "`cobra` doesn't fail in the last run that had it.\n".into(), 1));

    // What was known before isn't told as if it were from now.
    run(&["tests", "--save", "-"], CARGO_FAILS);
    let (out, err, code) = run(&["tests", "COBRA", "--fix"], "");
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(
        out.starts_with("<tarea>\nArregla lo que hace fallar `tests::cobra`, en `src/lib.rs`, línea 2.") && out.contains("pieza=\"tdd\""),
        "{out}"
    );
    assert_eq!(run(&["tests", "--fix"], "").0, out, "it is the only one that fails");
    let (plain, _, _) = run(&["tests", "cobra", "--fix", "--plain", "--piece", "limites"], "");
    assert!(plain.starts_with("Arregla") && plain.contains("Haz lo que pido") && !plain.contains("pruebas primero"), "{plain}");
    assert!(run(&["tests", "nada", "--fix"], "").1.starts_with("No test that fails is called like `nada`."));
    for args in [
        &["tests", "--piece", "tdd"][..],
        &["tests", "cobra"],
        &["tests", "--fix", "--save"],
        &["tests", "--next"],
        &["map", "--piece", "tdd"],
    ] {
        assert_eq!(run(args, "").2, 2, "{args:?}");
    }
    let broken =
        "error[E0425]: cannot find function `x`\n --> src/lib.rs:2:3\n\nerror: could not compile `a` (lib test) due to 1 previous error\n";
    let (out, _, code) = run(&["tests", "--save", "-"], broken);
    assert_eq!(code, 1);
    let (now, before) = out.split_once("\n  It says nothing about these, which failed the time before:\n").unwrap();
    assert!(now.contains("it didn't compile or load, so no test ran") && now.contains("Didn't compile or load: src/lib.rs:2\n"), "{out}");
    assert!(before.contains("Broke: tests::cobra") || before.contains("Fails: tests::cobra"), "{out}");
    assert!(run(&["tests", "--fix"], "").0.starts_with("<tarea>\nLas pruebas no se pudieron correr:"));

    // Something it can't read is kept, and it says how to have it read.
    let (out, _, code) = run(&["tests", "--save", "-"], "todo bien\n");
    assert_eq!(code, 1);
    assert!(out.contains("what the tool wrote can't be understood") && out.ends_with("It ends like this:\n  todo bien\n"), "{out}");

    let (_, err, code) = run(&["tests", "--save"], "");
    assert_eq!((err.as_str(), code), ("To save a run:\n  cargo test --no-fail-fast 2>&1 | ai-orchestra tests --save -\n", 1));
    assert_eq!(run(&["tests", "--save", "nada.xml"], "").1, "There is no file `nada.xml`.\n");
    for wrong in [&["tests", "cobra"][..], &["pieces", "--save"]] {
        assert_eq!(run(wrong, "").2, 2, "{wrong:?}");
    }
}

#[test]
fn a_change_is_built_with_its_test_first() {
    let project = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    for (path, text) in [
        (".ai-orchestra/ajustes.toml", "formato = 1\n"),
        ("Cargo.toml", "[package]\nname = \"a\"\n"),
        ("src/lib.rs", "mod tests {\n fn cobra() {}\n fn suma() {}\n}\n"),
    ] {
        let path = project.path().join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    let run = |args: &[&str], input: &str| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(project.path().join("src")).env("XDG_DATA_HOME", home.path()).env("HOME", home.path());
        let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
        let o = child.wait_with_output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let none = "There are no changes with tests first. A person adds them in the window, in Pruebas > TDD.\n";
    assert_eq!(run(&["tdd"], ""), (none.into(), String::new(), 0));

    // The run is worth keeping even if the change isn't there.
    let only_suma = "     Running unittests src/lib.rs (target/debug/deps/a-1f)\n\nrunning 1 test\ntest tests::suma ... ok\n\n\
                     test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n";
    let (out, _, code) = run(&["tests", "--save", "-", "--change", "1"], only_suma);
    assert_eq!(code, 1);
    assert!(out.starts_with("Saved.") && out.ends_with("\nThere is no change 1. The run was saved anyway.\n"), "{out}");

    // The window adds them: here, its file is written as the window does.
    let personal = home.path().join("ai-orchestra");
    let p = app_core::Project::open(&project.path().canonicalize().unwrap()).unwrap();
    let new = app_core::runs::NewTddChange { kind: app_core::runs::ChangeKind::Bug, text: "Cobra de más".into() };
    assert_eq!(app_core::runs::add_tdd_change(&p, &personal, &new).unwrap(), 1);
    let (out, _, code) = run(&["tdd"], "");
    assert_eq!(
        (code, out.as_str()),
        (
            0,
            "1  Cobra de más (a bug)\n   Write the test: it has no test yet\n\nThe text of what comes next in one of them: `ai-orchestra tdd 1 --next`\n"
        )
    );
    let (out, _, _) = run(&["tdd", "1", "--next"], "");
    assert!(
        out.starts_with("<tarea>\nHay una falla: Cobra de más.\n") && out.contains("--change 1\n") && out.contains("pieza=\"tdd\""),
        "{out}"
    );
    let (plain, _, _) = run(&["tdd", "1", "--next", "--plain", "--piece", "limites"], "");
    assert!(plain.starts_with("Hay una falla") && plain.contains("Haz lo que pido") && !plain.contains("pruebas primero"), "{plain}");

    let (out, _, code) = run(&["tests", "--save", "-", "--change", "1"], CARGO_FAILS);
    assert_eq!(code, 1, "its test fails, as it should");
    let told = "\n1  Cobra de más (a bug)\n   Make it pass: it fails since ";
    assert!(out.contains(told) && out.contains("\n   Its test: tests::cobra, in src/lib.rs\n"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&run(&["tdd", "1", "--json"], "").0).unwrap();
    assert_eq!((&data["step"], &data["test"]["name"]), (&"pass".into(), &"tests::cobra".into()));

    assert_eq!(run(&["tdd", "8"], "").1, "There is no change 8. To see them: `ai-orchestra tdd`.\n");
    for wrong in [
        &["tdd", "uno"][..],
        &["tdd", "--next"],
        &["tdd", "1", "--fix", "x"],
        &["tdd", "1", "--piece", "limites"],
        &["tdd", "1", "--plain"],
        &["tests", "--change", "1"],
        &["tests", "--save", "--change", "uno"],
    ] {
        assert_eq!(run(wrong, "").2, 2, "{wrong:?}");
    }
}

#[cfg(unix)]
#[test]
fn keeping_up_to_date_with_git_needs_a_person() {
    use std::os::unix::fs::PermissionsExt;
    let d = tempfile::tempdir().unwrap();
    let project = d.path().join("p");
    std::fs::create_dir_all(project.join(".ai-orchestra/cuaderno/prompts")).unwrap();
    std::fs::write(project.join(".ai-orchestra/cuaderno/prompts/uno.md"), "uno\n").unwrap();
    let git = |args: &[&str]| {
        let id = ["-c", "user.name=Ana", "-c", "user.email=prueba@example.com", "-c", "commit.gpgsign=false"];
        let o = Command::new("git").args(id).args(args).current_dir(&project).env("HOME", d.path()).output().unwrap();
        assert!(o.status.success(), "{args:?}: {}", String::from_utf8_lossy(&o.stderr));
        String::from_utf8(o.stdout).unwrap()
    };
    git(&["init", "-q", "-b", "main"]);
    git(&["add", "."]);
    git(&["commit", "-qm", "inicio"]);
    git(&["remote", "add", "origin", "https://ana:clave@example.invalid/ana/taller.git"]);

    // One that notes down that it was called, before the real one.
    let bin = d.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let real = std::env::split_paths(&std::env::var_os("PATH").unwrap()).map(|p| p.join("git")).find(|p| p.is_file()).unwrap();
    let called = d.path().join("called");
    std::fs::write(bin.join("git"), format!("#!/bin/sh\necho \"$@\" >>'{}'\nexec '{}' \"$@\"\n", called.display(), real.display()))
        .unwrap();
    std::fs::set_permissions(bin.join("git"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let path = std::env::join_paths(std::iter::once(bin).chain(std::env::split_paths(&std::env::var_os("PATH").unwrap()))).unwrap();
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.arg("sync").args(args).current_dir(&project).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path());
        let o = c.env("PATH", &path).stdin(Stdio::null()).output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };

    // Off, it doesn't use Git at all.
    let (out, _, code) = run(&[]);
    assert!(code == 0 && out.starts_with("It's off in this project"), "{out}");
    assert_eq!(run(&["--json"]).0.trim().replace([' ', '\n'], ""), "{\"on\":false}");
    for order in ["pull", "push", "clean"] {
        assert_eq!(run(&[order]).2, 1, "{order}");
    }
    assert!(!called.exists(), "{}", std::fs::read_to_string(&called).unwrap_or_default());
    assert_eq!((run(&["algo"]).2, run(&["on", "off"]).2), (2, 2));

    // It shows what it would do, and nothing else.
    let before = git(&["for-each-ref"]);
    let (out, err, code) = run(&["on"]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(out.contains("example.invalid/ana/taller") && !out.contains("clave"), "{out}");
    assert!(out.contains("1 file would be uploaded\n  cuaderno/prompts/uno.md\n") && out.contains("Nothing was done."), "{out}");
    assert!(git(&["for-each-ref"]) == before && !project.join(".ai-orchestra/.git").exists() && !d.path().join("data").exists());

    // On, an agent sees how it is, but it neither connects nor uploads.
    std::fs::create_dir_all(d.path().join("data/ai-orchestra")).unwrap();
    let root = project.canonicalize().unwrap();
    std::fs::write(
        d.path().join("data/ai-orchestra/state.toml"),
        format!("[sync.\"{}\"]\non = true\npull = \"button\"\npush = \"button\"\n", root.display()),
    )
    .unwrap();
    let (_, err, code) = run(&[]);
    assert!(code == 1 && err.contains("isn't in its own branch"), "{err}");
    git(&["config", "user.name", "Ana"]);
    git(&["config", "user.email", "prueba@example.com"]);
    std::fs::remove_file(&called).unwrap();
    for order in ["pull", "push", "clean", "off"] {
        run(&[order]);
    }
    let calls = std::fs::read_to_string(&called).unwrap();
    assert!(!calls.contains(" fetch ") && !calls.contains(" push ") && !calls.contains("commit-tree"), "{calls}");
}

/// Some agents work in another worktree of the project, where the folder is a symlink.
#[test]
fn a_prompt_is_archived_only_where_a_person_allowed_it() {
    let d = tempfile::tempdir().unwrap();
    let base = d.path().canonicalize().unwrap();
    let (root, home) = (base.join("p"), base.join("home"));
    let prompts = root.join(".ai-orchestra/cuaderno/prompts");
    std::fs::create_dir_all(&prompts).unwrap();
    std::fs::create_dir_all(&home).unwrap();
    for name in ["uno", "otro"] {
        std::fs::write(prompts.join(format!("{name}.md")), format!("{HEAD}\nHola.\n")).unwrap();
    }
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        let o = c.args(args).current_dir(&root).env("XDG_DATA_HOME", &home).env("HOME", &home).output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (_, error, code) = run(&["archive", "uno"]);
    assert_eq!((code, std::fs::read_to_string(prompts.join("uno.md")).unwrap()), (1, format!("{HEAD}\nHola.\n")), "{error}");

    // As the window does it.
    let mut personal = app_core::personal::Personal::open(home.join("ai-orchestra"));
    personal.approve(&root);
    personal.save().unwrap();
    let (out, error, code) = run(&["archive", "uno"]);
    assert_eq!(code, 0, "{error}");
    assert!(out.starts_with("Archived: `uno`."), "{out}");
    assert!(std::fs::read_to_string(prompts.join("uno.md")).unwrap().contains("estado = \"archivado\""));
    assert!(!std::fs::read_to_string(prompts.join("otro.md")).unwrap().contains("estado"));
    std::fs::write(prompts.join("otro.md"), HEAD.replace("titulo", "estado = \"conservado\"\ntitulo") + "\nHola.\n").unwrap();
    let (out, _, _) = run(&["archive", "otro", "--json"]);
    assert_eq!(serde_json::from_str::<serde_json::Value>(&out).unwrap()["archived"], false);
    let (_, error, code) = run(&["archive", "nada"]);
    assert!(code == 1 && error.contains("no prompt `nada`") && error.contains("--personal"), "{error}");
    assert_eq!((run(&["archive"]).2, run(&["pieces", "--personal"]).2), (2, 2));
}

#[cfg(unix)]
#[test]
fn the_commands_work_from_another_worktree() {
    let d = tempfile::tempdir().unwrap();
    let base = d.path().canonicalize().unwrap();
    let (project, agent) = (base.join("p"), base.join("agente"));
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(base.join(path).parent().unwrap()).unwrap();
        std::fs::write(base.join(path), text).unwrap();
    };
    let piece = |n: u8| format!("+++\nformato = 1\nnombre = \"tope\"\ndescripcion = \"Un tope\"\n+++\n\nNo pases de {n}.\n");
    write("p/m/index.html", "<p>hola");
    let git = |args: &[&str]| {
        let id = ["-c", "user.name=Ana", "-c", "user.email=prueba@example.com", "-c", "commit.gpgsign=false"];
        assert!(Command::new("git").args(id).args(args).current_dir(&project).env("HOME", &base).status().unwrap().success(), "{args:?}");
    };
    git(&["init", "-q", "-b", "main"]);
    git(&["add", "."]);
    git(&["commit", "-qm", "inicio"]);
    git(&["worktree", "add", "-q", "../agente", "-b", "agente"]);
    write("p/.ai-orchestra/cuaderno/piezas/tope.md", &piece(3));
    write("tope.md", &piece(5));
    std::os::unix::fs::symlink(project.join(".ai-orchestra"), agent.join(".ai-orchestra")).unwrap();

    let run = |args: &[&str], input: &str| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(&agent).env("XDG_DATA_HOME", base.join("data")).env("HOME", &base);
        let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
        let o = child.wait_with_output().unwrap();
        assert!(o.status.success(), "{args:?}: {}{}", String::from_utf8_lossy(&o.stdout), String::from_utf8_lossy(&o.stderr));
        String::from_utf8(o.stdout).unwrap()
    };
    assert!(run(&["pieces", "tope"], "").contains("tope (project)"));
    // A proposal is about the notebook, which is the same one.
    run(&["propose", "../tope.md", "--reason", "sube"], "");
    assert_eq!(
        std::fs::read_dir(project.join(".ai-orchestra/cuaderno/propuestas")).unwrap().flatten().filter(|e| e.path().is_dir()).count(),
        1
    );
    // Its mockups and its runs are about its own files.
    run(&["mockup", "m", "--title", "T"], "");
    assert!(run(&["mockups"], "").contains("m/index.html"));
    run(
        &["tests", "--save", "-"],
        "running 1 test\ntest uno ... ok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n",
    );
    assert!(!project.join(".ai-orchestra/cuaderno/vitrina").exists() && !project.join(".ai-orchestra/pruebas").exists());
}
