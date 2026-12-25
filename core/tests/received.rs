//! A file dropped on the app: what gets in, and which one of the project it is.
mod common;
use app_core::received::{check, receive};
use common::*;

#[test]
fn a_file_of_the_project_is_recognized_by_its_name_and_content() {
    let d = temp_project(&[("docs/a.md", "uno\r\n"), ("b/a.md", "dos"), ("c/a.md", "dos"), ("otro.md", "uno\r\n")]);
    let p = open(&d);
    let before = contents(d.path());
    let r = receive(&p, "a.md", "uno\r\n").unwrap();
    assert_eq!((r.text.as_str(), r.paths), ("uno\n", vec!["docs/a.md".to_string()]));
    assert_eq!(receive(&p, "a.md", "dos").unwrap().paths, ["b/a.md", "c/a.md"]);
    // The same name with other content is another file.
    assert!(receive(&p, "a.md", "tres").unwrap().paths.is_empty());
    assert_eq!(contents(d.path()), before);
}

#[test]
fn secrets_and_what_is_not_text_stay_out() {
    let d = temp_project(&[(".ai-orchestra/ajustes.toml", "formato = 1\nsecretos = [\"*.privado\"]")]);
    let p = open(&d);
    for name in [".env", ".ENV", "servidor.pem", "id_rsa", "x.privado"] {
        let e = check(&p, name, 1).unwrap_err().to_string();
        assert!(e.contains("secretos") && receive(&p, name, "x").is_err(), "{e}");
    }
    assert!(check(&p, ".env.example", 1).is_ok());
    assert!(check(&p, "a.md", 256 * 1024).is_ok() && check(&p, "a.md", 256 * 1024 + 1).is_err());
    assert!(receive(&p, "a.bin", "a\0b").is_err());
    assert!(receive(&p, "a.md", " \n").is_err());
    assert_eq!(receive(&p, "a.md", "\u{feff}Hola").unwrap().text, "Hola");
}

#[test]
fn from_this_computer_it_is_only_read() {
    let d = temp_project(&[("p/docs/a.md", "uno"), ("fuera/a.md", "uno"), ("fuera/.env", "CLAVE=1"), ("fuera/n.md", "dos")]);
    std::fs::write(d.path().join("fuera/f.png"), [0x89, 0x50, 0xff]).unwrap();
    let p = app_core::Project::open(&d.path().join("p")).unwrap();
    let before = contents(d.path());
    let read = |path: &str| app_core::received::read(&p, &d.path().join(path)).map_err(|e| e.to_string());
    assert_eq!(read("p/docs/a.md").unwrap().paths, ["docs/a.md"]);
    assert_eq!(read("fuera/n.md").unwrap().text, "dos");
    for (path, why) in
        [("fuera/.env", "secretos"), ("fuera/f.png", "no es un archivo de texto"), ("fuera", "es una carpeta"), ("no.md", "No pude leer")]
    {
        assert!(read(path).unwrap_err().contains(why), "{path}");
    }
    assert_eq!(contents(d.path()), before);
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(".env", d.path().join("fuera/inocente.md")).unwrap();
        assert!(read("fuera/inocente.md").unwrap_err().contains("secretos"));
    }
}
