//! What is out of place is said, what is right isn't, and nothing is touched.

mod common;

use app_core::check::{Checked, check};
use app_core::model::Severity;
use app_core::notebook::Notebooks;
use app_core::notebook::showcase::{self, MockupReview, MockupState, NewMockup};
use app_core::{places, prepare};
use common::{contents, open, temp_project, write_files};
use tempfile::TempDir;

const PROMPT: &str = "+++\nformato = 1\ntitulo = \"T\"\n";

fn look(d: &TempDir) -> Checked {
    let before = contents(d.path());
    let mine = tempfile::tempdir().unwrap();
    let done = check(&open(d), &Notebooks::open(mine.path().into(), Some(&d.path().canonicalize().unwrap()))).unwrap();
    assert_eq!(contents(d.path()), before, "it only looks");
    done
}

fn found(c: &Checked) -> Vec<(&str, Option<usize>, bool)> {
    c.findings.iter().map(|f| (f.path.as_str(), f.line, f.severity == Severity::Error)).collect()
}

/// As `init` leaves it.
fn prepared(files: &[(&str, &str)]) -> TempDir {
    let d = temp_project(files);
    let plan = prepare::plan(&open(&d), None).unwrap();
    prepare::accept(d.path(), &plan.files, None).unwrap();
    d
}

#[test]
fn a_project_just_prepared_has_nothing_out_of_place() {
    let d = prepared(&[("src/a.rs", "")]);
    assert_eq!(look(&d), Checked { findings: vec![], apart: vec![] });
    // One that doesn't use the app isn't asked to.
    assert!(look(&temp_project(&[("src/a.rs", ""), ("CLAUDE.md", "Hola")])).findings.is_empty());
}

#[test]
fn what_agents_leave_in_the_root_is_noticed() {
    let d = prepared(&[("src/a.rs", "")]);
    write_files(
        d.path(),
        &[
            ("arquitectura.toml", "formato = 1\n"),
            ("INDICE.md", "# Índice\n"),
            ("ordenar.md", &format!("{PROMPT}+++\n\nOrdena.\n")),
            ("notas.md", "+++\ntitle = \"De otra herramienta\"\n+++\n"),
            ("LEEME.md", "Hola\n"),
        ],
    );
    let c = look(&d);
    assert_eq!(found(&c), [("INDICE.md", None, false), ("arquitectura.toml", None, false), ("ordenar.md", None, false)]);
    assert!(c.is_right() && c.findings[0].fix.contains(places::DRAFTS), "{c:#?}");
}

#[test]
fn what_cannot_be_read_is_to_fix_and_what_is_unfinished_is_not() {
    let d = prepared(&[("src/a.rs", "")]);
    let prompt = |name: &str| format!(".ai-orchestra/cuaderno/prompts/{name}.md");
    write_files(
        d.path(),
        &[
            (".ai-orchestra/cuaderno/piezas/rota.md", "+++\nformato = 1\n"),
            (".ai-orchestra/arquitectura.toml", "formato = 1\npartes = 3\n"),
            (&prompt("roto"), "Sin encabezado\n"),
            (&prompt("a-medias"), &format!("{PROMPT}+++\n\n```pieza no-existe\n```\n")),
            (&prompt("viejo"), &format!("{PROMPT}estado = \"archivado\"\n+++\n\n```pieza no-existe\n```\n")),
        ],
    );
    let c = look(&d);
    let (wrong, rest): (Vec<_>, Vec<_>) = found(&c).into_iter().partition(|f| f.2);
    let paths: Vec<&str> = wrong.iter().map(|f| f.0).collect();
    assert_eq!(paths, [".ai-orchestra/arquitectura.toml", ".ai-orchestra/cuaderno/piezas/rota.md", &prompt("roto")], "{c:#?}");
    assert_eq!(rest.iter().map(|f| f.0).collect::<Vec<_>>(), [prompt("a-medias")]);
    assert!(!c.is_right());
}

#[test]
fn a_guide_or_a_diagram_that_grew_old_is_noticed() {
    let d = prepared(&[("src/a.rs", "")]);
    std::fs::remove_file(d.path().join(places::INDEX)).unwrap();
    std::fs::remove_file(d.path().join(places::GUIDE)).unwrap();
    let c = look(&d);
    assert!(c.findings.iter().any(|f| f.path == places::INDEX && f.fix.contains("init")), "{c:#?}");
    assert!(c.findings.iter().any(|f| f.path == places::GUIDE && f.fix.contains("init")), "{c:#?}");

    let stale = "formato = 1\n\n[[partes]]\nid = \"a\"\nnombre = \"A\"\ncapa = \"C\"\nfuente = \"src/a.rs\"\n\n[hecho]\nautor = \"x\"\nfecha = 2026-01-01T00:00:00Z\n\n[hecho.huellas]\n\"src/a.rs\" = \"000000000000\"\n";
    let d = prepared(&[("src/a.rs", "")]);
    write_files(d.path(), &[(".ai-orchestra/arquitectura.toml", stale)]);
    let c = look(&d);
    assert_eq!(found(&c), [(".ai-orchestra/arquitectura.toml", None, false)]);
    assert!(c.findings[0].message.contains("`src/a.rs`"));
}

#[test]
fn mockups_have_their_place() {
    let d = prepared(&[("src/a.rs", "")]);
    let root = d.path().canonicalize().unwrap();
    write_files(
        &root,
        &[
            ("dibujos/uno/index.html", "<title>Uno</title>"),
            ("dibujos/dos/index.html", "<title>Dos</title>"),
            (".ai-orchestra/mockups/tres/index.html", "<title>Tres</title>"),
        ],
    );
    let mine = tempfile::tempdir().unwrap();
    for folder in ["dibujos/uno", "dibujos/dos", ".ai-orchestra/mockups/tres"] {
        let new = NewMockup {
            path: &root.join(folder),
            title: "",
            about: "",
            options: &[],
            with: &[],
            run: None,
            author: "",
            corrects: None,
            did: &[],
        };
        showcase::deliver(&Notebooks::open(mine.path().into(), Some(&root)), &open(&d), &new).unwrap();
    }
    std::fs::remove_dir_all(root.join("dibujos/dos")).unwrap();
    let c = look(&d);
    assert_eq!(found(&c), [("dibujos/dos/index.html", None, false), ("dibujos/uno/index.html", None, false)], "{c:#?}");
    assert!(c.findings[0].message.contains("ya no hay nada") && c.findings[1].message.contains("fuera de"));

    // One that a person discarded doesn't ask for anything.
    let gone = showcase::list(mine.path(), &open(&d)).into_iter().find(|m| m.title == "Dos").unwrap();
    showcase::set_review(&gone.place, &MockupReview { state: MockupState::Discarded, approved: None, why: String::new() }).unwrap();
    assert_eq!(found(&look(&d)), [("dibujos/uno/index.html", None, false)]);
}

#[test]
fn rows_without_a_result_are_said_in_order() {
    let head = "# Bitácora\n\n| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |\n|---|---|---|---|---|---|\n";
    let rows = "| 1 | 2026-01-01 | Uno |  |  |  |\n| 2 | 2026-01-02 | Dos | Hecho |  |  |\n| 3 | 2026-01-03 | Tres |  |  |  |\n";
    let d = temp_project(&[("src/a.rs", ""), ("BITACORA.md", &format!("{head}{rows}"))]);
    let c = look(&d);
    let said: Vec<&str> = c.findings.iter().map(|f| f.message.as_str()).collect();
    assert_eq!(said, ["La fila 1 dice qué se pidió, pero no qué se hizo.", "La fila 3 dice qué se pidió, pero no qué se hizo."]);
}

#[test]
fn other_projects_and_what_others_wrote_are_left_out() {
    let broken = "[a](nada.md)\n";
    let d = temp_project(&[
        ("CLAUDE.md", broken),
        ("otro/CLAUDE.md", broken),
        ("otro/.ai-orchestra/ajustes.toml", "formato = 1\n"),
        ("addons/tercero/CLAUDE.md", broken),
    ]);
    let c = look(&d);
    assert_eq!((found(&c), c.apart.as_slice()), (vec![("CLAUDE.md", Some(1), true)], &["otro".to_string()][..]));
}
