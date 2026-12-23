//! Fingerprints and safe writing.

use sha2::{Digest, Sha256};
use std::io;
use std::path::Path;

/// Tells whether a file changed since it was read.
pub fn fingerprint(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

/// Writes to a side file and then replaces, so no file is left half written.
pub fn replace(path: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut side = path.as_os_str().to_owned();
    side.push(".new");
    std::fs::write(&side, text)?;
    std::fs::rename(&side, path)
}
