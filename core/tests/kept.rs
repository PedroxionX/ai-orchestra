//! What a person wrote about a project is in its own `.ai-orchestra/`, so that it reaches their other computers.
mod common;
use app_core::bring_home;
use app_core::notebook::Notebooks;
use app_core::notebook::showcase::{self, MockupNote, NewMockup};
use app_core::runs::{ChangeKind, NewTddChange, Source, add_tdd_change, save, view};
use app_core::specs::{NewComment, add_comment, comments};
use common::*;
use std::path::Path;

const SPEC: &str = "specs/001-avisos/spec.md";

fn say(d: &tempfile::TempDir, me: &Path, text: &str) {
    add_comment(&open(d), me, &NewComment { path: SPEC.into(), line: 3, quote: "Sale solo.".into(), text: text.into() }).unwrap();
}

fn said(d: &tempfile::TempDir, me: &Path) -> Vec<String> {
    comments(&open(d), me).unwrap().into_iter().map(|c| c.text).collect()
}

/// Everything that was in the personal folder, once the project has where to keep it.
#[test]
fn what_was_in_the_personal_folder_moves_to_the_project() {
    let (d, me) = (temp_project(&[]), tempfile::tempdir().unwrap());
    let me = me.path();
    write_files(
        d.path(),
        &[(".specify/x", ""), (SPEC, "# Avisos\n\nSale solo.\n"), ("pytest.ini", "[pytest]\n"), ("dibujo/index.html", "<p>uno</p>")],
    );
    say(&d, me, "¿A qué hora?");
    add_tdd_change(&open(&d), me, &NewTddChange { kind: ChangeKind::New, text: "Que sume".into() }).unwrap();
    let report = "<testsuite name=\"pytest\"><testcase classname=\"a\" name=\"b\"/></testsuite>";
    save(&open(&d), me, "", Source::Input(&mut report.as_bytes())).unwrap();
    let path = d.path().canonicalize().unwrap().join("dibujo");
    let new = NewMockup { path: &path, title: "D", about: "", options: &[], with: &[], run: None, author: "A", corrects: None, did: &[] };
    let made = showcase::deliver(&Notebooks::open(me.into(), Some(open(&d).root())), &open(&d), &new).unwrap().mockup;
    showcase::set_notes(&made.place, 1, vec![MockupNote { text: "Más grande".into(), point: None, did: None }]).unwrap();
    let before = contents(d.path());

    // Without the folder, nothing is written in the project.
    bring_home(&open(&d), me);
    assert_eq!(contents(d.path()), before);

    write_files(d.path(), &[(".ai-orchestra/ajustes.toml", "formato = 1\n")]);
    let kept = contents(me).len();
    bring_home(&open(&d), me);
    assert_eq!(contents(me).len(), kept, "nothing is deleted");
    let there = contents(&d.path().join(".ai-orchestra")).into_keys().collect::<Vec<_>>();
    for name in
        ["comentarios/specs.toml", "cambios/tdd.toml", "cuaderno/vitrina/dibujo.toml", "cuaderno/vitrina/dibujo/1/dibujo/index.html"]
    {
        assert!(there.iter().any(|t| t == name), "{name}: {there:?}");
    }
    // Another computer only has the project.
    let other = tempfile::tempdir().unwrap();
    for me in [me, other.path()] {
        assert_eq!(said(&d, me), ["¿A qué hora?"]);
        let list = showcase::list(me, &open(&d));
        assert!(list.len() == 1 && list[0].versions[0].notes[0].text == "Más grande", "{list:?}");
        assert_eq!(view(&open(&d), me).unwrap().suites.iter().filter(|s| s.last.is_some()).count(), 1);
        assert_eq!(
            add_tdd_change(&open(&d), me, &NewTddChange { kind: ChangeKind::New, text: "Otro".into() }).unwrap(),
            if me == other.path() { 3 } else { 2 }
        );
    }
    // Again, there is nothing left to do.
    let now = contents(d.path());
    bring_home(&open(&d), me);
    assert_eq!(contents(d.path()), now);
}

/// What came from another computer and what was only here stay together.
#[test]
fn both_sides_are_joined() {
    let (d, here, there) = (temp_project(&[]), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    write_files(d.path(), &[(".specify/x", ""), (SPEC, "# Avisos\n\nSale solo.\n")]);
    let add = |me: &Path, text: &str| add_tdd_change(&open(&d), me, &NewTddChange { kind: ChangeKind::New, text: text.into() }).unwrap();
    say(&d, here.path(), "De aquí");
    assert_eq!(add(here.path(), "De aquí"), 1);
    write_files(d.path(), &[(".ai-orchestra/ajustes.toml", "formato = 1\n")]);
    say(&d, there.path(), "De allá");
    assert_eq!(add(there.path(), "De allá"), 1);

    bring_home(&open(&d), here.path());
    let mut all = said(&d, there.path());
    all.sort();
    assert_eq!(all, ["De allá", "De aquí"]);
    let text = std::fs::read_to_string(d.path().join(".ai-orchestra/cambios/tdd.toml")).unwrap();
    assert!(
        text.contains("number = 1\n") && text.contains("number = 2\n") && text.contains("De allá") && text.contains("De aquí"),
        "{text}"
    );
    assert_eq!(add(there.path(), "Uno más"), 3);
}
