//! Nothing leaves the project folder and secrets are not read.
mod common;
use app_core::model::{Error, TargetStatus};
use common::*;

#[test]
fn secrets_are_neither_shown_nor_read() {
    let d = temp_project(&[
        (".env", "CLAVE=1"),
        (".env.local", ""),
        ("api/.ENV", ""),
        ("llaves/servidor.pem", ""),
        ("id_rsa", ""),
        (".env.example", "CLAVE="),
        ("credentials/Servicio.java", "class Servicio {}"),
        ("CLAUDE.md", "@.env.local y [clave](.env)"),
    ]);
    let p = open(&d);
    let show: Vec<_> = p.files.keys().map(String::as_str).collect();
    assert_eq!(show, [".env.example", "CLAUDE.md", "credentials/Servicio.java"]);
    assert_eq!(p.hidden_files, 5);
    assert!(matches!(p.read(".env"), Err(Error::Secret(_))));
    assert!(p.connections.iter().all(|c| c.status == TargetStatus::Hidden), "{:?}", p.connections);
    let i = app_core::claude::instructions(&p, "", &Default::default());
    assert_eq!(i.items.len(), 1, "una importación no puede revelar un secreto");
}

#[test]
fn a_project_can_add_secrets_but_not_remove_them() {
    let d = temp_project(&[(".ai-orchestra/ajustes.toml", "formato = 1\nsecretos = [\"*.privado\"]"), ("a.privado", ""), (".env", "")]);
    let p = open(&d);
    assert_eq!(p.hidden_files, 2);
    assert!(p.issues.is_empty());
}

#[test]
fn does_not_read_outside_the_project() {
    let d = temp_project(&[("fuera.md", "no"), ("proyecto/CLAUDE.md", "@../fuera.md [x](../fuera.md)"), ("proyecto/docs/a.md", "sí")]);
    let p = app_core::Project::open(&d.path().join("proyecto")).unwrap();
    for r in ["../fuera.md", "docs/../../fuera.md", "", ".", "no-existe.md", "docs"] {
        assert!(p.read(r).is_err(), "{r}");
    }
    assert_eq!(p.read("docs/../docs/a.md").unwrap().text, "sí");
    // A path starting with `/` is relative to the project, not to the computer.
    assert!(p.read("/etc/passwd").is_err());
    assert!(p.connections.iter().all(|c| c.status == TargetStatus::Outside), "{:?}", p.connections);
    assert!(p.issues.is_empty(), "{:?}", p.issues);
}

#[cfg(unix)]
#[test]
fn does_not_follow_symlinks_outside_or_to_secrets() {
    use std::os::unix::fs::symlink;
    let d = temp_project(&[("otro/nota.md", "no"), ("proyecto/.env", "CLAVE=1"), ("proyecto/a.md", "")]);
    let root = d.path().join("proyecto");
    symlink("../otro/nota.md", root.join("nota.md")).unwrap();
    symlink("../otro", root.join("carpeta")).unwrap();
    symlink(".env", root.join("inocente.txt")).unwrap();
    symlink(".", root.join("circulo")).unwrap();
    let p = app_core::Project::open(&root).unwrap();
    assert_eq!(p.files.keys().collect::<Vec<_>>(), ["a.md"]);
    for r in ["nota.md", "carpeta/nota.md", "inocente.txt"] {
        assert!(p.read(r).is_err(), "{r}");
    }
}

#[test]
fn respects_gitignore_and_skips_git() {
    let d = temp_project(&[
        (".gitignore", "node_modules/\n*.log"),
        ("node_modules/x/index.js", ""),
        ("a.log", ""),
        ("a.md", ""),
        (".git/config", ""),
        ("sub/.gitignore", "b.md"),
        ("sub/b.md", ""),
        ("sub/c.md", ""),
    ]);
    assert_eq!(open(&d).files.keys().collect::<Vec<_>>(), [".gitignore", "a.md", "sub/.gitignore", "sub/c.md"]);
}

#[test]
fn binary_and_huge_files_are_not_read_as_text() {
    let d = temp_project(&[("a.md", "a\0b")]);
    std::fs::write(d.path().join("b.md"), vec![b'a'; 3 * 1024 * 1024]).unwrap();
    let p = open(&d);
    assert!(matches!(p.read("a.md"), Err(Error::NotText(_))));
    assert!(matches!(p.read("b.md"), Err(Error::NotText(_))));
}

#[test]
fn opening_changes_nothing_and_the_hash_detects_edits() {
    let d = temp_project(&[("CLAUDE.md", "uno"), ("src/a.py", "class A: pass")]);
    let snapshot = || walk(d.path());
    let before = snapshot();
    let p = open(&d);
    let h = p.read("CLAUDE.md").unwrap().hash;
    assert_eq!(snapshot(), before);
    std::fs::write(d.path().join("CLAUDE.md"), "dos").unwrap();
    assert_ne!(p.read("CLAUDE.md").unwrap().hash, h);
}

fn walk(r: &std::path::Path) -> Vec<(std::path::PathBuf, std::time::SystemTime)> {
    let mut v = vec![];
    for e in std::fs::read_dir(r).unwrap().flatten() {
        v.push((e.path(), e.metadata().unwrap().modified().unwrap()));
        if e.path().is_dir() {
            v.extend(walk(&e.path()));
        }
    }
    v.sort();
    v
}

#[test]
fn a_missing_folder_gives_a_clear_error() {
    let e = app_core::Project::open("/no/existe".as_ref()).err().unwrap();
    assert_eq!(e.to_string(), "No encuentro la carpeta «/no/existe».");
}
