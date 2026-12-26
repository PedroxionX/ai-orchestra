//! It can go before a commit: it fails only if there is something to fix.

use std::process::Command;

#[test]
fn it_fails_only_with_something_to_fix() {
    let d = tempfile::tempdir().unwrap();
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        let o = c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path()).env("HOME", d.path()).output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), o.status.code().unwrap())
    };
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join("p/.git")).unwrap();
        std::fs::write(d.path().join("p").join(path), text).unwrap();
    };
    write("CLAUDE.md", "Hola\n");
    assert_eq!(run(&["check"]), ("p: everything is in its place.\n".into(), 0));
    write("arquitectura.toml", "formato = 1\n");
    let (out, code) = run(&["check"]);
    assert!(code == 0 && out.starts_with("p: nothing to fix, 1 to look at\n\nTo look at\n  arquitectura.toml: It's a draft"), "{out}");
    write("CLAUDE.md", "[a](nada.md)\n");
    let (out, code) = run(&["check"]);
    assert!(code == 1 && out.starts_with("p: 1 to fix, 1 to look at\n\nTo fix\n  CLAUDE.md:1: "), "{out}");
    let (out, code) = run(&["check", "--json"]);
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!((code, data["right"].as_bool(), data["findings"][0]["severity"].as_str()), (1, Some(false), Some("error")));
    assert_eq!(run(&["check", "x"]).1, 2);
}
