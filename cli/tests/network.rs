//! `ai-orchestra network`, and what an agent leaves for the person to run. Nothing connects here.

use std::path::Path;
use std::process::Command;

const NET: &str = "formato = 1\n\n[red]\nrango = \"192.168.40.0/24\"\n\n[[equipo]]\nnombre = \"frambuesa\"\ntipo = \"raspberry\"\n\
    direccion = \"192.168.40.10\"\nusuario = \"casa\"\n\n[[cambio]]\nequipo = \"frambuesa\"\nempieza = [\"git\"]\n";

fn ask(root: &Path, data: &Path, args: &[&str]) -> (String, String, i32) {
    let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
    let o = c.args(args).current_dir(root).env("XDG_DATA_HOME", data).env("HOME", data).output().unwrap();
    (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
}

#[test]
fn an_agent_reads_the_network_and_leaves_something_for_the_person() {
    let (root, data) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let (root, data) = (root.path(), data.path());
    assert!(ask(root, data, &["network"]).1.contains("isn't a network"));
    std::fs::create_dir_all(root.join(".ai-orchestra")).unwrap();
    std::fs::create_dir(root.join("scripts")).unwrap();
    std::fs::write(root.join(".ai-orchestra/red.toml"), NET).unwrap();
    std::fs::write(root.join("scripts/estado.sh"), "#!/bin/bash\ntouch corrio\n").unwrap();
    let (out, err, code) = ask(root, data, &["network"]);
    assert!(code == 0 && out.contains("frambuesa") && out.contains("192.168.40.10"), "{out}{err}");
    assert!(ask(root, data, &["network", "--json"]).0.contains("\"machines\""));

    let run = ["run", "scripts/estado.sh", "--on", "frambuesa"];
    assert_eq!(ask(root, data, &run).2, 2, "it has to say who and why");
    let (out, err, code) = ask(root, data, &[&run[..], &["--author", "Claude Code", "--reason", "Para ver el disco"]].concat());
    assert!(code == 0 && out.contains("Nothing ran"), "{out}{err}");
    let restart = ["network", "--restart", "git", "--on", "frambuesa", "--author", "Claude Code", "--reason", "No contesta"];
    assert_eq!(ask(root, data, &restart).2, 0);
    let out = ask(root, data, &["network"]).0;
    assert!(
        out.contains("Waiting for the person") && out.contains("scripts/estado.sh, in frambuesa") && out.contains("restart git"),
        "{out}"
    );
    assert!(!root.join("corrio").exists());
    assert_eq!(ask(root, data, &["scripts", "--on", "frambuesa"]).2, 2);
}
