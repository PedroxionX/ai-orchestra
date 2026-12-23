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

/// Every file inside, with its bytes and date.
pub fn contents(root: &Path) -> std::collections::BTreeMap<String, (Vec<u8>, std::time::SystemTime)> {
    let mut all = std::collections::BTreeMap::new();
    let mut folders = vec![root.to_path_buf()];
    while let Some(folder) = folders.pop() {
        for e in std::fs::read_dir(folder).unwrap().flatten() {
            if e.file_type().unwrap().is_dir() {
                folders.push(e.path());
            } else {
                let path = e.path().strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
                all.insert(path, (std::fs::read(e.path()).unwrap(), e.metadata().unwrap().modified().unwrap()));
            }
        }
    }
    all
}
