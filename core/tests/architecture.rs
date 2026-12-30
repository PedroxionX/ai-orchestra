//! The architecture an agent proposes: what is checked, what is noted and when it is out of date.

mod common;

use app_core::architecture::{PATH, PartKind, view};
use app_core::notebook::{NewProposal, Notebooks, Origin, Tray};
use common::{open, temp_project};
use std::fs;
use tempfile::TempDir;

const TEXT: &str = r#"formato = 1

[[partes]]
id = "web"
nombre = "Web"
capa = "Pantalla"
tecnologia = "React, TypeScript"
fuente = "web/package.json"

[[partes]]
id = "base"
nombre = "Datos"
capa = "Abajo"
tipo = "datos"

[[conexiones]]
de = "web"
a = "base"
texto = "guarda"

[[tecnologias]]
nombre = "React"
version = "19"
fuente = "web/package.json"
"#;
const PACKAGE: &str = r#"{ "dependencies": { "react": "^19.2.0" } }"#;

fn project() -> TempDir {
    temp_project(&[("web/package.json", PACKAGE), ("web/a.ts", ""), (".env", "CLAVE=1")])
}

/// Proposes it and says what is in the way, if anything.
fn propose(d: &TempDir, text: &str) -> Result<String, String> {
    let (p, mine) = (open(d), tempfile::tempdir().unwrap());
    let notebooks = Notebooks::open(mine.path().into(), Some(p.root()));
    let tray = Tray::new(&notebooks, Some(&p));
    let new = NewProposal { file: "/tmp/arquitectura.toml", target: None, text, author: "Un \"agente\"", reason: "x" };
    let proposal = tray.propose(&new).map_err(|e| e.to_string())?;
    assert!(!d.path().join(PATH).exists() || fs::read_to_string(d.path().join(PATH)).unwrap() != proposal.text);
    assert_eq!((proposal.path.as_str(), proposal.errors.len()), (PATH, 0));
    tray.accept(Origin::Personal, &proposal.id, &proposal.seen, &[]).map_err(|e| e.to_string())?;
    let saved = fs::read_to_string(d.path().join(PATH)).unwrap();
    assert_eq!(saved, proposal.text, "only what was seen is written");
    Ok(saved)
}

#[test]
fn it_is_drawn_and_warns_when_a_source_changes() {
    let d = project();
    let v = view(&open(&d)).unwrap();
    assert!(v.drawing.is_none() && v.errors.is_empty() && v.assignment.starts_with("Haz el diagrama"));

    let saved = propose(&d, TEXT).unwrap();
    assert!(saved.starts_with(TEXT.trim_end()) && saved.contains("[hecho.huellas]\n\"web/package.json\" = \""), "{saved}");
    let a = view(&open(&d)).unwrap().drawing.unwrap();
    assert_eq!(a.layers.iter().map(|l| l.name.as_str()).collect::<Vec<_>>(), ["Pantalla", "Abajo"]);
    assert_eq!((a.parts[0].badge.as_deref(), a.parts[0].color.as_str()), (Some("Ts"), "azul"));
    assert_eq!((a.parts[1].kind, a.parts[1].color.as_str()), (PartKind::Data, "ocre"));
    assert_eq!((a.author.as_deref(), a.outdated.len()), (Some("Un \"agente\""), 0));
    let expected = "Pantalla\n  Web (React, TypeScript), web/package.json\n    → Datos: guarda\nAbajo\n  Datos\nTecnologías\n  React 19 (web/package.json)\n";
    assert_eq!(a.text, expected);

    // Nothing to say again until something changes.
    assert!(propose(&d, TEXT).unwrap_err().contains("no hay nada que proponer"));
    assert!(propose(&d, &saved).unwrap_err().contains("no hay nada que proponer"));
    fs::write(d.path().join("web/package.json"), PACKAGE.replace("19.2", "19.3")).unwrap();
    let v = view(&open(&d)).unwrap();
    assert_eq!(v.drawing.unwrap().outdated, ["web/package.json"]);
    assert!(v.assignment.starts_with("Actualiza") && v.assignment.contains("cambió:\n\n- `web/package.json`"), "{}", v.assignment);
    // Checking it again without changes is also an answer.
    let again = propose(&d, &saved).unwrap();
    assert_eq!(again.matches("[hecho]").count(), 1);
    assert!(view(&open(&d)).unwrap().drawing.unwrap().outdated.is_empty());
    fs::remove_file(d.path().join("web/package.json")).unwrap();
    assert_eq!(view(&open(&d)).unwrap().drawing.unwrap().outdated, ["web/package.json"], "it can still be seen");
}

/// An agent took the example for the project that it had to draw.
#[test]
fn the_example_says_that_it_is_not_the_project_and_cannot_be_handed_in() {
    for (language, warning) in [("es", "no describe este proyecto"), ("en", "it doesn't describe this project")] {
        let d = temp_project(&[
            ("web/package.json", PACKAGE),
            (".ai-orchestra/ajustes.toml", &format!("formato = 1\nidioma = \"{language}\"\n")),
        ]);
        let text = view(&open(&d)).unwrap().assignment;
        let (before, rest) = text.split_once("```toml\n").unwrap();
        assert!(before.contains(warning), "the warning goes before the example: {text}");
        let example = rest.split_once("```").unwrap().0;
        assert!(propose(&d, example).is_err(), "{example}");
    }
}

#[test]
fn it_does_not_let_an_agent_make_things_up() {
    let d = project();
    let fails = |from: &str, to: &str, says: &str| {
        assert!(TEXT.contains(from), "{from}");
        let e = propose(&d, &TEXT.replacen(from, to, 1)).unwrap_err();
        assert!(e.contains(says), "{e}");
    };
    fails("fuente = \"web/package.json\"", "", "Línea 4: A «Web» le falta `fuente`.");
    fails("web/package.json", "web/nada.json", "Línea 8: «web/nada.json» está fuera del proyecto o no existe.");
    fails("web/package.json", "../fuera.json", "está fuera del proyecto");
    fails("web/package.json", ".env", "puede tener secretos");
    fails("version = \"19\"", "version = \"18\"", "Línea 22: `web/package.json` no dice la versión «18» de React.");
    fails("a = \"base\"", "a = \"nada\"", "Línea 18: Una conexión usa «nada»");
    fails("a = \"base\"", "a = \"web\"", "consigo misma");
    fails("id = \"base\"", "id = \"web\"", "Hay dos partes");
    fails("id = \"base\"", "id = \"La Base\"", "no sirve como `id`");
    fails("tipo = \"datos\"", "tipo = \"cosa\"", "Línea 14:");
    fails("texto = ", "text = ", "Línea 19: No conozco la opción `text`.");
    fails("formato = 1", "formato = 2", "más nuevo");
    fails("[[tecnologias]]", "[[capas]]\nnombre = \"Vacía\"\n\n[[tecnologias]]", "La capa «Vacía» no tiene partes.");
    assert!(!d.path().join(".ai-orchestra").exists());
    // Written by hand, with a mistake: it says so instead of drawing something else.
    fs::create_dir(d.path().join(".ai-orchestra")).unwrap();
    fs::write(d.path().join(PATH), "formato = 1\npartes = 3\n").unwrap();
    let v = view(&open(&d)).unwrap();
    assert!(v.drawing.is_none() && v.errors[0].line == Some(2), "{:?}", v.errors);
}
