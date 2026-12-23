#![allow(dead_code)]
use nucleo::Proyecto;
use std::path::{Path, PathBuf};

pub fn ejemplo(nombre: &str) -> Proyecto {
    let ruta: PathBuf = [env!("CARGO_MANIFEST_DIR"), "..", "ejemplos", nombre].iter().collect();
    Proyecto::abrir(&ruta).unwrap()
}

/// Crea un proyecto temporal con estos archivos.
pub fn temporal(archivos: &[(&str, &str)]) -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    escribir(d.path(), archivos);
    d
}

pub fn escribir(raiz: &Path, archivos: &[(&str, &str)]) {
    for (ruta, texto) in archivos {
        let r = raiz.join(ruta);
        std::fs::create_dir_all(r.parent().unwrap()).unwrap();
        std::fs::write(r, texto).unwrap();
    }
}

pub fn abrir(d: &tempfile::TempDir) -> Proyecto {
    Proyecto::abrir(d.path()).unwrap()
}
