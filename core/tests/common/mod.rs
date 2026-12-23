#![allow(dead_code)]
use app_core::Project;
use std::path::{Path, PathBuf};

pub fn sample(name: &str) -> Project {
    let path: PathBuf = [env!("CARGO_MANIFEST_DIR"), "..", "examples", name].iter().collect();
    Project::open(&path).unwrap()
}

/// Creates a temporary project with these files.
pub fn temp_project(files: &[(&str, &str)]) -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    write_files(d.path(), files);
    d
}

pub fn write_files(root: &Path, files: &[(&str, &str)]) {
    for (path, text) in files {
        let r = root.join(path);
        std::fs::create_dir_all(r.parent().unwrap()).unwrap();
        std::fs::write(r, text).unwrap();
    }
}

pub fn open(d: &tempfile::TempDir) -> Project {
    Project::open(d.path()).unwrap()
}
