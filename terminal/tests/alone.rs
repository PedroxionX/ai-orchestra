//! Only the window can run something. What the browser and the command use doesn't have it inside.
#![cfg(unix)]

use std::process::Command;

fn inside(package: &str) -> String {
    let out = Command::new(env!("CARGO")).args(["tree", "--offline", "--prefix", "none", "-e", "normal", "-p", package]).output().unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8(out.stdout).unwrap()
}

#[test]
fn only_the_window_has_the_terminal() {
    let has = |package| inside(package).lines().any(|l| l.starts_with("terminal v") || l.starts_with("portable-pty v"));
    assert!(has("desktop"));
    for other in ["app-core", "app-requests", "server", "cli"] {
        assert!(!has(other), "{other}");
    }
}
