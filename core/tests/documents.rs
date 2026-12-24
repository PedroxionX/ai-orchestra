//! Correcting a document of the project: only Markdown, only that file, and only as it was seen.
mod common;
use app_core::Project;
use app_core::documents::{review, save};
use app_core::model::Error;
use common::*;

fn hash(p: &Project, path: &str) -> String {
    p.read(path).unwrap().hash
}

#[test]
fn writes_only_what_was_reviewed() {
    let d = temp_project(&[("docs/a.md", "# A\r\n\r\nUno.\r\n"), ("b.md", "b"), ("main.rs", "fn main() {}")]);
    let p = open(&d);
    let before = contents(d.path());
    let r = review(&p, "docs/a.md", "# A\n\nDos.\n", &hash(&p, "docs/a.md")).unwrap();
    assert_eq!((r.path.as_str(), r.changes), ("docs/a.md", 1));
    assert_eq!(r.after.iter().filter(|s| s.change.is_some()).map(|s| s.text.as_str()).collect::<String>(), "Dos.\r\n");
    assert_eq!(contents(d.path()), before, "reviewing writes nothing");
    save(&p, "docs/a.md", "# A\n\nDos.\n", &hash(&p, "docs/a.md")).unwrap();
    let after = contents(d.path());
    assert_eq!(after["docs/a.md"].0, b"# A\r\n\r\nDos.\r\n");
    assert_eq!(after.len(), before.len(), "nothing else is left behind");
    assert!(["b.md", "main.rs"].iter().all(|f| after[*f] == before[*f]));
    // Nothing to change: the file is not even touched.
    save(&p, "b.md", "b", &hash(&p, "b.md")).unwrap();
    assert_eq!(contents(d.path())["b.md"], before["b.md"]);
}

#[test]
fn does_not_overwrite_what_changed_outside() {
    let d = temp_project(&[("a.md", "uno")]);
    let p = open(&d);
    let seen = hash(&p, "a.md");
    write_files(d.path(), &[("a.md", "otro")]);
    assert!(matches!(review(&p, "a.md", "dos", &seen), Err(Error::ChangedOutside(_))));
    assert!(matches!(save(&p, "a.md", "dos", &seen), Err(Error::ChangedOutside(_))));
    assert_eq!(p.read("a.md").unwrap().text, "otro");
}

#[test]
fn only_documents_can_be_edited() {
    let d = temp_project(&[
        ("AGENTS.md", "a"),
        ("main.rs", "fn main() {}"),
        ("datos.json", "{}"),
        ("pagina.mdx", "<Boton />"),
        (".env", "CLAVE=1"),
        ("raro.md", "a\rb"),
        (".ai-orchestra/contexto/c.md", "c"),
        (".ai-orchestra/cuaderno/CUADERNO.md", "guía"),
        (".ai-orchestra/cuaderno/piezas/p.md", "p"),
        (".ai-orchestra/cuaderno/prompts/q.md", "q"),
    ]);
    std::fs::write(d.path().join("roto.md"), b"a\xffb").unwrap();
    let p = open(&d);
    let editable: Vec<_> = p.files.keys().filter(|f| p.content(f).is_ok_and(|c| c.editable)).map(String::as_str).collect();
    assert_eq!(editable, [".ai-orchestra/contexto/c.md", ".ai-orchestra/cuaderno/CUADERNO.md", "AGENTS.md"]);
    let before = contents(d.path());
    for f in p.files.keys().filter(|f| !editable.contains(&f.as_str())) {
        assert!(save(&p, f, "x", &hash(&p, f)).is_err(), "{f}");
    }
    for f in [".env", "../fuera.md", "nuevo.md", ""] {
        assert!(save(&p, f, "x", "").is_err(), "{f}");
    }
    assert_eq!(contents(d.path()), before);
}

#[cfg(unix)]
#[test]
fn through_a_symlink_changes_the_file_it_leads_to() {
    use std::os::unix::fs::symlink;
    let d = temp_project(&[("fuera.md", "no"), ("proyecto/AGENTS.md", "uno"), ("proyecto/main.rs", "")]);
    let root = d.path().join("proyecto");
    symlink("AGENTS.md", root.join("CLAUDE.md")).unwrap();
    symlink("../fuera.md", root.join("fuera.md")).unwrap();
    symlink("main.rs", root.join("codigo.md")).unwrap();
    let p = Project::open(&root).unwrap();
    assert_eq!(review(&p, "CLAUDE.md", "dos", &hash(&p, "CLAUDE.md")).unwrap().path, "AGENTS.md");
    save(&p, "CLAUDE.md", "dos", &hash(&p, "CLAUDE.md")).unwrap();
    assert!(root.join("CLAUDE.md").is_symlink());
    assert_eq!(std::fs::read_to_string(root.join("AGENTS.md")).unwrap(), "dos");
    for f in ["fuera.md", "codigo.md"] {
        let seen = p.read(f).map(|t| t.hash).unwrap_or_default();
        assert!(save(&p, f, "x", &seen).is_err(), "{f}");
    }
    assert_eq!(std::fs::read_to_string(d.path().join("fuera.md")).unwrap(), "no");
}
