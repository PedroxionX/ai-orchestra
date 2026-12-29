//! Fingerprints and safe writing.

use sha2::{Digest, Sha256};
use std::io::{self, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};

/// Tells whether a file changed since it was read.
pub fn fingerprint(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

/// Writes to a side file and then replaces, so no file is left half written.
pub fn replace(path: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    // Two at once each have their own: with a common one, the first to finish leaves the other without it.
    static TURN: AtomicU32 = AtomicU32::new(0);
    let mut side = path.as_os_str().to_owned();
    side.push(format!(".{}-{}.new", std::process::id(), TURN.fetch_add(1, Ordering::Relaxed)));
    let written = std::fs::write(&side, text).and_then(|()| std::fs::rename(&side, path));
    if written.is_err() {
        let _ = std::fs::remove_file(&side);
    }
    written
}

/// Does writing in this path of a project stay inside it? A symlink in between could lead anywhere.
pub fn stays_inside(root: &Path, path: &Path) -> bool {
    path.starts_with(root) && !path.ancestors().take_while(|p| *p != root).any(Path::is_symlink)
}

/// Changes a project's file, which keeps its permissions. The side file never takes the place of another.
pub fn edit(path: &Path, text: &str) -> io::Result<()> {
    let folder = path.parent().unwrap_or(Path::new("."));
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    for n in 0.. {
        let side = folder.join(format!(".{name}.{n}.new"));
        let mut file = match std::fs::File::create_new(&side) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            other => other?,
        };
        let written = file
            .write_all(text.as_bytes())
            .and_then(|()| std::fs::set_permissions(&side, std::fs::metadata(path)?.permissions()))
            .and_then(|()| std::fs::rename(&side, path));
        if written.is_err() {
            let _ = std::fs::remove_file(&side);
        }
        return written;
    }
    unreachable!("there is always a free number")
}

/// Never over an existing file, even if it has just appeared.
pub fn create(path: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let written = std::fs::File::create_new(path)?.write_all(text.as_bytes());
    if written.is_err() {
        // Half a file is worse than none.
        let _ = std::fs::remove_file(path);
    }
    written
}
