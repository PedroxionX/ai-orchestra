//! The folders had another name. Whatever was saved with it keeps working and moves without losing anything.

mod common;

use app_core::Project;
use app_core::model::Error;
use app_core::notebook::{Kind, Notebooks, Origin, Prompt, SaveResult};
use app_core::places::{Move, accept, is_project, pending, personal};
use common::{contents, write_files};
use std::path::Path;
use std::time::{Duration, SystemTime};

const PIECE: &str = "+++\n# mía\nformato = 1\nnombre = \"tono\"\ndescripcion = \"D\" # corta\n\n[opciones.n]\ntipo = \"numero\"\ninicial = 2\n+++\n\nSon {{n}}, sin más.\n";
const PROMPT: &str =
    "\u{feff}+++\r\nformato = 1\r\ntitulo = \"Año nuevo\"\r\n+++\r\n\r\nHola, «ñandú».  \r\n\r\n```pieza tono 3\r\n```\r\n";

/// What the previous version left: a personal folder and a project, with texts that are easy to damage.
fn before(d: &Path) {
    let piece = PIECE.replace("descripcion", "principal = \"n\"\ndescripcion");
    write_files(
        &d.join("data/cuaderno"),
        &[
            ("state.toml", "notebooks = []\n"),
            ("canvases/79f2.toml", "[moved]\n"),
            ("piezas/tono.md", &piece),
            ("prompts/ano-nuevo.md", PROMPT),
            ("usados/2026-12-22-1403-ano-nuevo.md", "Texto exacto\n\n\n"),
        ],
    );
    write_files(
        &d.join("p"),
        &[
            ("CLAUDE.md", "Hola"),
            (".cuaderno/ajustes.toml", "formato = 1\nimportantes = [\"src\"] # sí\n"),
            (".cuaderno/piezas/tono.md", &piece.replace("sin más", "del proyecto")),
            (".cuaderno/prompts/ano-nuevo.md", PROMPT),
            (".cuaderno/prompts/roto.md", "sin encabezado"),
            (".cuaderno/usados/2026-12-22-1500-ano-nuevo.md", "Otro\r\n"),
            (".cuaderno/propuestas/uno/propuesta.md", "x"),
            (".cuaderno/notas.txt", ""),
        ],
    );
    std::fs::write(d.join("p/.cuaderno/prompts/dibujo.bin"), [0, 159, 146, 150, 13, 10]).unwrap();
    std::fs::create_dir(d.join("data/cuaderno/propuestas")).unwrap();
    // Dates say when each one was used.
    let old = SystemTime::UNIX_EPOCH + Duration::from_secs(1_700_000_000);
    let used = std::fs::File::options().write(true).open(d.join("p/.cuaderno/usados/2026-12-22-1500-ano-nuevo.md")).unwrap();
    used.set_modified(old).unwrap();
}

fn notebooks(d: &Path) -> Notebooks {
    Notebooks::open(personal(&d.join("data")), Some(&d.join("p"))).with_approval(true)
}

/// What each prompt gives, from both notebooks.
fn results(n: &Notebooks) -> Vec<String> {
    let library = n.library();
    let text = |p: Prompt| p.assemble(&library).unwrap().text;
    n.prompts().into_iter().map(|s| format!("{} {:?} {}", s.name, s.origin, s.content.map_or("roto".into(), text))).collect()
}

fn find(d: &Path) -> (Move, Move) {
    (pending(Origin::Personal, &d.join("data")).unwrap(), pending(Origin::Project, &d.join("p")).unwrap())
}

#[test]
fn everything_moves_without_changing_a_single_text() {
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    before(d);
    let (personal_before, project_before) = (contents(&d.join("data/cuaderno")), contents(&d.join("p/.cuaderno")));
    let (results_before, used_before) = (results(&notebooks(d)), notebooks(d).used());
    assert_eq!((results_before.len(), used_before.len()), (3, 2));

    let (mine, projects) = find(d);
    assert_eq!((mine.blocked.as_ref(), projects.blocked.as_ref()), (None, None));
    let to = |m: &Move, from: &str| m.files.iter().find(|f| f.from == from).unwrap().to.clone();
    assert_eq!(to(&projects, ".cuaderno/ajustes.toml"), ".ai-orchestra/ajustes.toml");
    assert_eq!(to(&projects, ".cuaderno/notas.txt"), ".ai-orchestra/notas.txt");
    assert_eq!(to(&projects, ".cuaderno/prompts/roto.md"), ".ai-orchestra/cuaderno/prompts/roto.md");
    assert_eq!(to(&projects, ".cuaderno/propuestas/uno/propuesta.md"), ".ai-orchestra/cuaderno/propuestas/uno/propuesta.md");
    assert_eq!(to(&mine, "cuaderno/state.toml"), "ai-orchestra/state.toml");
    assert_eq!(to(&mine, "cuaderno/propuestas/"), "ai-orchestra/propuestas/");
    accept(&mine).unwrap();
    accept(&projects).unwrap();

    assert_eq!(contents(&d.join("data/ai-orchestra")), personal_before);
    let settings_and_notes = ["ajustes.toml", "notas.txt"];
    let expected = project_before
        .into_iter()
        .map(|(path, c)| (if settings_and_notes.contains(&path.as_str()) { path } else { format!("cuaderno/{path}") }, c));
    assert_eq!(contents(&d.join("p/.ai-orchestra")), expected.collect());
    assert!(d.join("data/ai-orchestra/propuestas").is_dir());
    assert!(!d.join("data/cuaderno").exists() && !d.join("p/.cuaderno").exists());
    assert_eq!((results(&notebooks(d)), notebooks(d).used()), (results_before, used_before));
    assert!(pending(Origin::Personal, &d.join("data")).is_none() && pending(Origin::Project, &d.join("p")).is_none());
    // Nothing else in the project was touched.
    assert_eq!(std::fs::read_dir(d.join("p")).unwrap().count(), 2);
}

#[test]
fn before_accepting_the_earlier_folders_keep_working() {
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    before(d);
    let n = notebooks(d);
    let p = n.prompt(Origin::Project, "ano-nuevo").unwrap();
    assert!(matches!(n.save_prompt(Origin::Project, "ano-nuevo", "Otro", "x", &p.hash), Ok(SaveResult::Saved(_))));
    n.create_prompt(Origin::Personal, "Nuevo", None, "").unwrap();
    assert!(d.join("data/cuaderno/prompts/nuevo.md").exists() && !d.join("data/ai-orchestra").exists());
    assert!(!d.join("p/.ai-orchestra").exists());
    let project = Project::open(&d.join("p")).unwrap();
    assert!(project.config.is_important("src") && is_project(&d.join("p")));
    // Without anything from before, the new name is the only one.
    assert!(pending(Origin::Project, &d.join("data")).is_none() && !is_project(&d.join("data")));
    assert_eq!(personal(&d.join("p")), d.join("p/ai-orchestra"));
}

#[test]
fn with_both_folders_nothing_is_touched() {
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    before(d);
    let piece = std::fs::read_to_string(d.join("p/.cuaderno/piezas/tono.md")).unwrap();
    write_files(&d.join("p"), &[(".ai-orchestra/cuaderno/piezas/tono.md", &piece), (".ai-orchestra/cuaderno/prompts/roto.md", "otro")]);
    let all = contents(&d.join("p"));
    let (_, m) = find(d);
    let why = m.blocked.clone().unwrap();
    assert!(why.contains("Existen «.cuaderno» y «.ai-orchestra»"), "{why}");
    // It says what is missing or different, not what is already there.
    let names: Vec<_> = m.files.iter().map(|f| f.from.as_str()).collect();
    assert!(names.contains(&".cuaderno/prompts/roto.md") && !names.contains(&".cuaderno/piezas/tono.md"), "{names:?}");
    assert!(matches!(accept(&m), Err(Error::Move(_))));
    assert_eq!(contents(&d.join("p")), all);
    assert_eq!(notebooks(d).prompts().iter().filter(|p| p.origin == Origin::Project).count(), 1);
}

#[test]
fn only_what_the_user_saw_is_moved() {
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    before(d);
    let (_, m) = find(d);
    write_files(&d.join("p"), &[(".cuaderno/prompts/reciente.md", "x")]);
    let all = contents(&d.join("p"));
    assert!(accept(&m).unwrap_err().to_string().contains("cambió mientras la revisabas"));
    assert_eq!(contents(&d.join("p")), all);
    // Someone else's folder with the name used while copying is not touched either.
    write_files(&d.join("p"), &[(".ai-orchestra.nueva/x", "x")]);
    assert!(accept(&find(d).1).unwrap_err().to_string().contains(".ai-orchestra.nueva"));
    assert!(d.join("p/.ai-orchestra.nueva/x").exists() && !d.join("p/.ai-orchestra").exists());
    assert!(notebooks(d).read(Origin::Project, Kind::Prompt, "reciente").is_ok());
}

#[cfg(unix)]
#[test]
fn shortcuts_and_failures_leave_everything_as_it_was() {
    use std::os::unix::fs::{PermissionsExt, symlink};
    let d = tempfile::tempdir().unwrap();
    let d = d.path();
    before(d);
    let mode = |path: &str, m| std::fs::set_permissions(d.join(path), std::fs::Permissions::from_mode(m)).unwrap();
    let all = contents(&d.join("p"));
    let (mine, m) = find(d);
    mode("p", 0o555);
    let e = accept(&m).unwrap_err().to_string();
    mode("p", 0o755);
    assert!(e.contains("Todo sigue donde estaba"), "{e}");
    assert_eq!(contents(&d.join("p")), all);
    // What only the user could read stays that way.
    mode("data/cuaderno", 0o700);
    mode("data/cuaderno/usados", 0o700);
    accept(&mine).unwrap();
    for folder in ["data/ai-orchestra", "data/ai-orchestra/usados"] {
        assert_eq!(std::fs::metadata(d.join(folder)).unwrap().permissions().mode() & 0o777, 0o700, "{folder}");
    }
    symlink("/etc/hostname", d.join("p/.cuaderno/prompts/fuera.md")).unwrap();
    let (m, why) = pending(Origin::Project, &d.join("p")).map(|m| (m.clone(), m.blocked.unwrap())).unwrap();
    assert!(why.contains("fuera.md") && why.contains("acceso directo"), "{why}");
    assert!(accept(&m).is_err() && d.join("p/.cuaderno/ajustes.toml").exists());
}
