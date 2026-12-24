//! Runs the real command, as an agent would.

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

/// Output, errors and exit code. The personal folder is an empty one.
fn run(args: &[&str], input: &str) -> (String, String, i32) {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/central-reservas-mirador");
    let home = tempfile::tempdir().unwrap();
    let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
    c.args(args).current_dir(root).env("XDG_DATA_HOME", home.path()).env("HOME", home.path());
    let mut child = c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
    child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
    let o = child.wait_with_output().unwrap();
    assert_eq!(std::fs::read_dir(home.path()).unwrap().count(), 0, "it must not write");
    (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
}

const PROMPT: &str = ".ai-orchestra/cuaderno/prompts/redisenar-disponibilidad.md";
const HEAD: &str = "+++\nformato = 1\ntitulo = \"T\"\n+++\n";

#[test]
fn lists_the_pieces_of_both_notebooks() {
    let (out, _, code) = run(&["piezas"], "");
    assert_eq!(code, 0);
    assert!(out.contains("mockups (personal): Propuestas visuales antes de programar\n  Qué es: entrega\n  cantidad: un número de 2 a 6; obligatoria; puede ir junto al nombre\n"), "{out}");
    assert!(out.contains("limites (del proyecto): Qué no se toca en Mirador"), "{out}");
    assert!(!out.contains("limites (personal)"));
    let (out, _, _) = run(&["piezas", "mockups", "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["piezas"][0]["opciones"][0]["tipo"], "numero");
    assert_eq!(data["piezas"][0]["proposito"], "entrega");
    assert_eq!(run(&["piezas", "nada"], "").2, 1);
}

#[test]
fn assembles_the_same_text_as_the_core() {
    let (out, _, code) = run(&["armar", PROMPT], "");
    assert_eq!(code, 0);
    assert!(out.starts_with("<tarea>\nRediseña la pantalla") && out.ends_with("sin ayuda.\n</terminado-cuando>\n"), "{out}");
    let (plain, _, code) = run(&["armar", PROMPT, "--solo-texto"], "");
    assert_eq!(code, 0);
    assert!(plain.starts_with("Rediseña la pantalla") && plain.ends_with("sin ayuda.\n") && !plain.contains('<'), "{plain}");
    for (args, text) in [(&["armar", PROMPT, "--json"][..], out), (&["armar", PROMPT, "--json", "--solo-texto"], plain)] {
        assert_eq!(serde_json::from_str::<serde_json::Value>(&run(args, "").0).unwrap()["texto"], text);
    }
}

#[test]
fn says_what_to_fix() {
    assert_eq!(run(&["validar", PROMPT], ""), ("El prompt está bien. Usa: mockups, limites, terminado-cuando.\n".into(), String::new(), 0));
    let bad = format!("{HEAD}```pieza mockups\n```\n");
    let expected = "Línea 5: A `mockups` le falta `cantidad`. Agrega, por ejemplo, `cantidad = 2`.\n";
    assert_eq!(run(&["validar", "-"], &bad), (expected.into(), String::new(), 1));
    // The final text goes alone to the output, so a mistake is never saved as if it were one.
    assert_eq!(run(&["armar", "-"], &bad), (String::new(), expected.into(), 1));
    let (out, _, code) = run(&["validar", "-", "--json"], &bad);
    assert_eq!((serde_json::from_str::<serde_json::Value>(&out).unwrap()["errores"][0]["linea"].as_u64(), code), (Some(5), 1));
    assert_eq!(run(&["validar", ".ai-orchestra/cuaderno/piezas/limites.md"], "").2, 0);
}

#[test]
fn shows_what_the_explorer_shows() {
    let (out, _, code) = run(&["mapa", "servicios/reservas"], "");
    assert_eq!(code, 0);
    assert!(out.contains("servicios/reservas/CLAUDE.md"), "{out}");
    let (out, _, _) = run(&["mapa", "servicios/reservas", "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["carpeta"], "servicios/reservas");
    assert_eq!(data["instrucciones"][0]["ruta"], "CLAUDE.md");
}

#[test]
fn explains_an_order_it_does_not_understand() {
    for args in [&["hacer"][..], &["armar"], &["armar", "a", "b"], &["--raro"], &["piezas", "--proyecto"], &["mapa", "--solo-texto"]] {
        let (out, err, code) = run(args, "");
        assert!(out.is_empty() && err.contains("ai-orchestra ayuda") && code == 2, "{args:?} {err}");
    }
    assert_eq!(run(&["ayuda"], "").2, 0);
    let version = format!("ai-orchestra {}\n", env!("CARGO_PKG_VERSION"));
    assert_eq!(run(&["--version"], ""), (version, String::new(), 0));
    assert_eq!(run(&["armar", "no-existe.md"], ""), (String::new(), "No encuentro el archivo «no-existe.md».\n".into(), 1));
}

#[test]
fn without_a_person_to_answer_it_only_shows_what_it_would_move() {
    let d = tempfile::tempdir().unwrap();
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join(path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(path), text).unwrap();
    };
    write("p/.cuaderno/prompts/x.md", &format!("{HEAD}Hola."));
    write("data/cuaderno/state.toml", "");
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path());
        let o = c.stdin(Stdio::null()).output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (out, err, code) = run(&["mudar"]);
    assert!(out.contains("  .cuaderno/prompts/x.md\n    → .ai-orchestra/cuaderno/prompts/x.md\n"), "{out}");
    assert!(out.contains("cuaderno/state.toml") && out.contains("una persona ejecuta `ai-orchestra mudar`"), "{out}");
    assert_eq!((err.as_str(), code), ("", 0));
    let data: serde_json::Value = serde_json::from_str(&run(&["mudar", "--json"]).0).unwrap();
    assert_eq!(data["carpetas"][1]["archivos"][0]["a"], ".ai-orchestra/cuaderno/prompts/x.md");
    // The earlier folder keeps working, and the text goes alone to the output.
    let (out, err, code) = run(&["armar", ".cuaderno/prompts/x.md"]);
    assert_eq!((out.as_str(), code), ("<tarea>\nHola.\n</tarea>\n", 0));
    assert_eq!(err.matches("`ai-orchestra mudar`").count(), 2, "{err}");
    assert!(!d.path().join("p/.ai-orchestra").exists() && !d.path().join("data/ai-orchestra").exists());
}

#[test]
fn without_a_person_to_answer_it_only_shows_what_it_would_prepare() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("p/app")).unwrap();
    std::fs::write(d.path().join("p/app/uno.py"), "").unwrap();
    std::fs::write(d.path().join("p/AGENTS.md"), "# Hola\n\nQué es.\n").unwrap();
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path()).stdin(Stdio::null());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    let (out, err, code) = run(&["init"]);
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(out.contains(".ai-orchestra/INDICE.md (nuevo): Dónde trabajar, por tarea\n  | # Dónde trabajar\n"), "{out}");
    assert!(out.contains("  | Qué es.\n  |\n+ | Antes de cambiar algo, busca tu tarea en"), "{out}");
    assert!(out.contains("No escribí nada.") && out.contains("Copia este encargo"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&run(&["init", "--json"]).0).unwrap();
    assert_eq!((&data["archivos"][0]["nuevo"], &data["archivos"][1]["lineas_nuevas"]), (&true.into(), &serde_json::json!([5, 7])));
    assert_eq!(run(&["init", "algo"]).2, 2);
    assert_eq!(std::fs::read_to_string(d.path().join("p/AGENTS.md")).unwrap(), "# Hola\n\nQué es.\n");
    assert!(!d.path().join("p/.ai-orchestra").exists() && !d.path().join("data").exists());
}

#[test]
fn proposes_without_touching_the_original() {
    let d = tempfile::tempdir().unwrap();
    let write = |path: &str, text: &str| {
        std::fs::create_dir_all(d.path().join(path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(path), text).unwrap();
    };
    let piece = |n: u8| format!("+++\nformato = 1\nnombre = \"tope\"\ndescripcion = \"Un tope\"\n+++\n\nNo pases de {n}.\n");
    write("p/.ai-orchestra/cuaderno/piezas/tope.md", &piece(3));
    write("tope.md", &piece(5));
    write("mala.md", &piece(5).replace("formato = 1\n", ""));
    let run = |args: &[&str]| {
        let mut c = Command::new(env!("CARGO_BIN_EXE_ai-orchestra"));
        c.args(args).current_dir(d.path().join("p")).env("XDG_DATA_HOME", d.path().join("data")).env("HOME", d.path()).stdin(Stdio::null());
        let o = c.output().unwrap();
        (String::from_utf8(o.stdout).unwrap() + &String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
    };
    assert_eq!(run(&["propuestas"]), ("No hay propuestas.\n".into(), 0));
    let (out, code) = run(&["proponer", "../tope.md"]);
    assert!(code == 2 && out.contains("--motivo"), "{out}");
    assert_eq!(run(&["validar", "../tope.md", "--motivo", "x"]).1, 2);
    assert_eq!(run(&["proponer", "../mala.md", "--motivo", "x"]).1, 1);
    assert!(!d.path().join("p/.ai-orchestra/cuaderno/propuestas").exists() && !d.path().join("data").exists());

    let (out, code) = run(&["proponer", "../tope.md", "--motivo", "Tres es poco", "--autor", "Un agente"]);
    assert_eq!(code, 0, "{out}");
    assert_eq!(
        out,
        "Está en la bandeja del proyecto: cambia una pieza que nadie usa todavía, «tope».\nNo cambié el original. Una persona lo revisa en AI Orchestra, en Propuestas.\n"
    );
    assert_eq!(std::fs::read_to_string(d.path().join("p/.ai-orchestra/cuaderno/piezas/tope.md")).unwrap(), piece(3));
    write("p/.ai-orchestra/cuaderno/prompts/a.md", "+++\nformato = 1\ntitulo = \"A\"\n+++\n\n```pieza tope\n```\n");
    write("tope.md", &piece(5).replace("+++\n\n", "\n[opciones.n]\ntipo = \"numero\"\nobligatoria = true\n+++\n\n{{n}} "));
    let (out, code) = run(&["proponer", "../tope.md", "--motivo", "x"]);
    assert!(code == 0 && out.contains("Aviso: si se acepta, deja de funcionar el prompt «A». "), "{out}");
    std::fs::remove_dir_all(d.path().join("p/.ai-orchestra/cuaderno/propuestas/tope-2")).unwrap();
    let (out, _) = run(&["propuestas"]);
    assert!(out.contains("  Quién: Un agente\n  Por qué: Tres es poco\n  Estado: espera a que una persona la revise\n"), "{out}");
    let data: serde_json::Value = serde_json::from_str(&run(&["propuestas", "--json"]).0).unwrap();
    assert_eq!(
        (&data["propuestas"][0]["archivo"], &data["propuestas"][0]["cambios"]),
        (&".ai-orchestra/cuaderno/piezas/tope.md".into(), &1.into())
    );
}

#[test]
fn shows_the_architecture_and_how_to_make_it() {
    let (out, _, code) = run(&["arquitectura"], "");
    assert!(code == 0 && out.contains("→ Tarifas: pregunta el precio"), "{out}");
    let folder = tempfile::tempdir().unwrap();
    std::fs::write(folder.path().join("AGENTS.md"), "# Guía\n").unwrap();
    let project = folder.path().to_str().unwrap();
    let (out, _, code) = run(&["arquitectura", "--proyecto", project], "");
    assert!(code == 0 && out.contains("todavía no tiene diagrama") && out.contains("proponer arquitectura.toml"), "{out}");
    let (out, _, _) = run(&["arquitectura", "--proyecto", project, "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert!(data["arquitectura"].is_null() && data["encargo"].is_string(), "{out}");
}

#[test]
fn shows_the_structure_of_a_file() {
    let file = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../examples/central-reservas-mirador/servicios/reservas/src/main/java/mx/mirador/reservas/ReservaService.java"
    );
    let (out, _, code) = run(&["estructura", file], "");
    assert!(
        code == 0 && out.starts_with("servicios/reservas/") && out.contains("    9   + método cancelar(UUID, String): Reembolso\n"),
        "{out}"
    );
    let (out, _, _) = run(&["estructura", file, "--json"], "");
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(data["estructura"][0]["contiene"][4]["visibilidad"], "protegido", "{out}");
    let guide = concat!(env!("CARGO_MANIFEST_DIR"), "/../examples/central-reservas-mirador/AGENTS.md");
    assert_eq!(run(&["estructura", guide], "").2, 1);
    assert_eq!(run(&["estructura"], "").2, 2);
}

/// Runs it as if it were installed in `home`, with a `curl` that answers what GitHub would say. It never uses the network.
fn update(home: &Path, args: &[&str], latest: &str) -> (String, String, i32) {
    let (bin, fake) = (home.join(".local/bin"), home.join("fake"));
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::create_dir_all(&fake).unwrap();
    std::fs::copy(env!("CARGO_BIN_EXE_ai-orchestra"), bin.join("ai-orchestra")).unwrap();
    let script = format!(
        "#!/bin/sh\nfor a; do url=$a; done\ncase $url in\n*/releases/latest) {latest} ;;\n*/VERSIONADO.md) printf '## Historial\\n\\n### 99.0.0 (hoy)\\n\\n- Algo nuevo.\\n\\n### 0.0.1 (antes)\\n\\n- Viejo.\\n' ;;\n*) echo \"$url\" >>\"$HOME/downloaded\" ;;\nesac\n"
    );
    std::fs::write(fake.join("curl"), script).unwrap();
    assert!(Command::new("chmod").arg("+x").arg(fake.join("curl")).status().unwrap().success());
    let path = format!("{}:{}", fake.display(), std::env::var("PATH").unwrap());
    let o = Command::new(bin.join("ai-orchestra")).args(args).env("HOME", home).env("PATH", path).stdin(Stdio::null()).output().unwrap();
    assert!(!home.join("downloaded").exists(), "nobody accepted");
    (String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap(), o.status.code().unwrap())
}

#[cfg(target_os = "linux")]
#[test]
fn without_a_person_to_answer_it_only_says_what_would_be_updated() {
    let home = tempfile::tempdir().unwrap();
    let this = env!("CARGO_PKG_VERSION");
    let page = |v: &str| format!("printf https://github.com/PedroxionX/ai-orchestra/releases/tag/v{v}");
    let (out, err, code) = update(home.path(), &["actualizar"], &page("99.0.0"));
    assert_eq!((err.as_str(), code), ("", 0));
    assert!(
        out.starts_with(&format!("Tienes la {this} y ya está la 99.0.0.\n\n99.0.0 (hoy)\n\n- Algo nuevo.\n\nNo instalé nada.")),
        "{out}"
    );
    assert!(!out.contains("Viejo"), "{out}");

    let (out, _, _) = update(home.path(), &["actualizar", "--json"], &page("99.0.0"));
    let data: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!((&data["hay_nueva"], &data["ultima"], &data["impedimento"]), (&true.into(), &"99.0.0".into(), &serde_json::Value::Null));

    // The same one, or an older one: it never goes back.
    for v in [this, "0.0.1"] {
        assert_eq!(update(home.path(), &["actualizar"], &page(v)).0, format!("Tienes la {this}. En GitHub no hay una más nueva.\n"));
    }
    let (out, err, code) = update(home.path(), &["actualizar"], "exit 6");
    assert_eq!((out.as_str(), code), ("", 1));
    assert!(err.contains("No pude conectarme con GitHub"), "{err}");
    assert!(update(home.path(), &["actualizar"], "printf https://example.com/otra").2 == 1);
}
