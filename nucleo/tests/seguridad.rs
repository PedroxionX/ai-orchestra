//! Nada sale de la carpeta del proyecto y los secretos no se leen.
mod comun;
use comun::*;
use nucleo::modelo::{Error, Estado};

#[test]
fn los_secretos_no_se_muestran_ni_se_leen() {
    let d = temporal(&[
        (".env", "CLAVE=1"),
        (".env.local", ""),
        ("api/.ENV", ""),
        ("llaves/servidor.pem", ""),
        ("id_rsa", ""),
        (".env.example", "CLAVE="),
        ("credentials/Servicio.java", "class Servicio {}"),
        ("CLAUDE.md", "@.env.local y [clave](.env)"),
    ]);
    let p = abrir(&d);
    let ver: Vec<_> = p.archivos.keys().map(String::as_str).collect();
    assert_eq!(ver, [".env.example", "CLAUDE.md", "credentials/Servicio.java"]);
    assert_eq!(p.ocultos, 5);
    assert!(matches!(p.leer(".env"), Err(Error::Secreto(_))));
    assert!(p.conexiones.iter().all(|c| c.estado == Estado::Oculto), "{:?}", p.conexiones);
    let i = nucleo::claude::instrucciones(&p, "", &Default::default());
    assert_eq!(i.lista.len(), 1, "una importación no puede revelar un secreto");
}

#[test]
fn un_proyecto_puede_agregar_secretos_pero_no_quitarlos() {
    let d = temporal(&[(".cuaderno/ajustes.toml", "formato = 1\nsecretos = [\"*.privado\"]"), ("a.privado", ""), (".env", "")]);
    let p = abrir(&d);
    assert_eq!(p.ocultos, 2);
    assert!(p.problemas.is_empty());
}

#[test]
fn no_lee_fuera_del_proyecto() {
    let d = temporal(&[("fuera.md", "no"), ("proyecto/CLAUDE.md", "@../fuera.md [x](../fuera.md)"), ("proyecto/docs/a.md", "sí")]);
    let p = nucleo::Proyecto::abrir(&d.path().join("proyecto")).unwrap();
    for r in ["../fuera.md", "docs/../../fuera.md", "", ".", "no-existe.md", "docs"] {
        assert!(p.leer(r).is_err(), "{r}");
    }
    assert_eq!(p.leer("docs/../docs/a.md").unwrap().texto, "sí");
    // Una ruta con `/` inicial se entiende desde el proyecto, no desde la computadora.
    assert!(p.leer("/etc/passwd").is_err());
    assert!(p.conexiones.iter().all(|c| c.estado == Estado::Fuera), "{:?}", p.conexiones);
    assert!(p.problemas.is_empty(), "{:?}", p.problemas);
}

#[cfg(unix)]
#[test]
fn no_sigue_accesos_directos_hacia_fuera_ni_hacia_secretos() {
    use std::os::unix::fs::symlink;
    let d = temporal(&[("otro/nota.md", "no"), ("proyecto/.env", "CLAVE=1"), ("proyecto/a.md", "")]);
    let raiz = d.path().join("proyecto");
    symlink("../otro/nota.md", raiz.join("nota.md")).unwrap();
    symlink("../otro", raiz.join("carpeta")).unwrap();
    symlink(".env", raiz.join("inocente.txt")).unwrap();
    symlink(".", raiz.join("circulo")).unwrap();
    let p = nucleo::Proyecto::abrir(&raiz).unwrap();
    assert_eq!(p.archivos.keys().collect::<Vec<_>>(), ["a.md"]);
    for r in ["nota.md", "carpeta/nota.md", "inocente.txt"] {
        assert!(p.leer(r).is_err(), "{r}");
    }
}

#[test]
fn respeta_gitignore_y_no_entra_en_git() {
    let d = temporal(&[
        (".gitignore", "node_modules/\n*.log"),
        ("node_modules/x/index.js", ""),
        ("a.log", ""),
        ("a.md", ""),
        (".git/config", ""),
        ("sub/.gitignore", "b.md"),
        ("sub/b.md", ""),
        ("sub/c.md", ""),
    ]);
    assert_eq!(abrir(&d).archivos.keys().collect::<Vec<_>>(), [".gitignore", "a.md", "sub/.gitignore", "sub/c.md"]);
}

#[test]
fn binarios_y_archivos_enormes_no_se_leen_como_texto() {
    let d = temporal(&[("a.md", "a\0b")]);
    std::fs::write(d.path().join("b.md"), vec![b'a'; 3 * 1024 * 1024]).unwrap();
    let p = abrir(&d);
    assert!(matches!(p.leer("a.md"), Err(Error::NoEsTexto(_))));
    assert!(matches!(p.leer("b.md"), Err(Error::NoEsTexto(_))));
}

#[test]
fn abrir_no_cambia_nada_y_la_huella_detecta_cambios() {
    let d = temporal(&[("CLAUDE.md", "uno"), ("src/a.py", "class A: pass")]);
    let contar = || walk(d.path());
    let antes = contar();
    let p = abrir(&d);
    let h = p.leer("CLAUDE.md").unwrap().huella;
    assert_eq!(contar(), antes);
    std::fs::write(d.path().join("CLAUDE.md"), "dos").unwrap();
    assert_ne!(p.leer("CLAUDE.md").unwrap().huella, h);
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
fn una_carpeta_que_no_existe_da_un_error_claro() {
    let e = nucleo::Proyecto::abrir("/no/existe".as_ref()).err().unwrap();
    assert_eq!(e.to_string(), "No encuentro la carpeta «/no/existe».");
}
