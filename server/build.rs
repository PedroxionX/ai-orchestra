//! Puts the compiled UI inside the program, so there is nothing else to install.

use std::fmt::Write;
use std::path::Path;

fn main() {
    let dist = Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/dist");
    println!("cargo:rerun-if-changed={}", dist.display());
    let mut list = String::from("static FILES: &[(&str, &[u8])] = &[\n");
    add(&dist, "", &mut list);
    list.push_str("];\n");
    std::fs::write(Path::new(&std::env::var("OUT_DIR").unwrap()).join("files.rs"), list).unwrap();
}

/// None if the UI is not compiled: the tests don't need it.
fn add(folder: &Path, prefix: &str, list: &mut String) {
    for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
        let (path, name) = (entry.path(), format!("{prefix}/{}", entry.file_name().to_string_lossy()));
        if path.is_dir() {
            add(&path, &name, list);
        } else {
            writeln!(list, "    ({name:?}, include_bytes!({path:?})),").unwrap();
        }
    }
}
