//! What an agent proposes reaches the person whole, and nothing changes until they accept.

use app_core::index;
use app_core::notebook::{Accepted, Kind, NewProposal, Notebooks, Origin, Proposal, ProposalRef, Tray};
use app_core::{Pending, Project};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

const LIMITS: &str = "+++\nformato = 1\nnombre = \"tope\"\ndescripcion = \"Un tope\"\n+++\n\nNo pases de tres.\n";
const PROMPT: &str = "+++\nformato = 1\ntitulo = \"Ordenar\"\n+++\n\nOrdena.\n\n```pieza tope\n```\n";
const INDEX: &str = "# Dónde trabajar\n\n## Cambiar algo\n- Entra a: codigo/\n";
const GUIDE: &str = include_str!("../../config/CUADERNO.md");
const GUIDE_IN_ENGLISH: &str = include_str!("../../config/CUADERNO.en.md");

/// This project has its own, as any other. It isn't there if the folder lives in another branch.
#[test]
fn the_guide_of_this_project_is_the_one_that_is_copied() {
    if let Ok(own) = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../.ai-orchestra/cuaderno/CUADERNO.md")) {
        assert!(own == GUIDE, "cópiala de config/CUADERNO.md");
    }
}

struct Case {
    dir: TempDir,
}

impl Case {
    /// `notebook` says whether the project has one.
    fn new(notebook: bool, files: &[(&str, &str)]) -> Self {
        let c = Case { dir: tempfile::tempdir().unwrap() };
        c.write("p/codigo/a.rs", "");
        if notebook {
            c.write("p/.ai-orchestra/cuaderno/prompts/ordenar.md", PROMPT);
            c.write("p/.ai-orchestra/cuaderno/piezas/tope.md", LIMITS);
        }
        files.iter().for_each(|(path, text)| c.write(path, text));
        c
    }

    fn path(&self, path: &str) -> PathBuf {
        self.dir.path().join(path)
    }

    fn write(&self, path: &str, text: &str) {
        fs::create_dir_all(self.path(path).parent().unwrap()).unwrap();
        fs::write(self.path(path), text).unwrap();
    }

    fn read(&self, path: &str) -> String {
        fs::read_to_string(self.path(path)).unwrap()
    }

    fn with<T>(&self, action: impl FnOnce(&Tray, &Project) -> T) -> T {
        let project = Project::open(&self.path("p")).unwrap();
        let notebooks = Notebooks::open(self.path("mine"), Some(project.root())).with_approval(true);
        action(&Tray::new(&notebooks, Some(&project)), &project)
    }

    fn propose(&self, file: &str, target: Option<&str>, text: &str) -> Result<Proposal, String> {
        let new = NewProposal { file, target, text, author: "Un  agente", reason: "Porque sí." };
        self.with(|t, _| t.propose(&new).map_err(|e| e.to_string()))
    }

    fn list(&self) -> Vec<Proposal> {
        self.with(|t, _| t.list().0)
    }

    fn accept(&self, p: &Proposal) -> Result<Accepted, String> {
        self.with(|t, _| t.accept(p.tray, &p.id, &p.seen, &[]).map_err(|e| e.to_string()))
    }
}

/// Every file under a folder, with its content.
fn everything(folder: &Path) -> Vec<(PathBuf, String)> {
    let mut list = vec![];
    for e in fs::read_dir(folder).into_iter().flatten().flatten() {
        if e.path().is_dir() { list.extend(everything(&e.path())) } else { list.push((e.path(), fs::read_to_string(e.path()).unwrap())) }
    }
    list.sort();
    list
}

#[test]
fn a_change_waits_in_the_tray_until_it_is_accepted() {
    let c = Case::new(true, &[]);
    let original = "p/.ai-orchestra/cuaderno/piezas/tope.md";
    let p = c.propose("/tmp/tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    assert_eq!(c.read(original), LIMITS, "the original stays");
    assert_eq!((p.tray, p.id.as_str(), p.author.as_str(), p.reason.as_str()), (Origin::Project, "tope", "Un agente", "Porque sí."));
    assert_eq!((p.action.as_str(), p.path.as_str()), ("Cambia una pieza que usa 1 prompt", ".ai-orchestra/cuaderno/piezas/tope.md"));
    let marked = |list: &[app_core::Stretch]| list.iter().filter(|s| s.change.is_some()).map(|s| s.text.clone()).collect::<String>();
    assert_eq!((marked(p.before.as_ref().unwrap()), marked(&p.after), p.changes), ("tres".into(), "cinco".into(), 1));
    assert_eq!(c.list(), std::slice::from_ref(&p));
    // Git ignores it, and it is not one more file of the project.
    assert_eq!(c.read("p/.ai-orchestra/cuaderno/propuestas/.gitignore"), "*\n");
    c.with(|_, project| assert!(!project.files.keys().any(|f| f.contains("propuestas/tope"))));

    let done = c.accept(&p).unwrap();
    assert!(done.replaced);
    assert_eq!(c.read(original), LIMITS.replace("tres", "cinco"));
    assert_eq!(c.list(), []);
    assert!(!everything(c.dir.path()).iter().any(|(_, text)| text.contains("de tres")), "the earlier version is gone");
}

#[test]
fn what_waits_for_a_project_is_counted_without_the_ones_of_everybody() {
    // Without a notebook, everything goes to the personal tray: this one's, another one's and the personal notebook's.
    let c = Case::new(false, &[("other/a.md", ""), ("mine/piezas/tope.md", LIMITS)]);
    let waiting = |c: &Case| c.with(|t, project| (t.waiting(), Pending::of(project, &c.path("mine")).proposals));
    c.propose("INDICE.md", None, INDEX).unwrap();
    let about = fs::read_dir(c.path("mine/propuestas")).unwrap().flatten().find(|e| e.path().is_dir()).unwrap().path();
    let other = c.path("other").canonicalize().unwrap().display().to_string();
    let mine = c.path("p").canonicalize().unwrap().display().to_string();
    let text = fs::read_to_string(about.join("propuesta.toml")).unwrap();
    c.write("mine/propuestas/ajena/propuesta.toml", &text.replace(&mine, &other));
    assert_eq!(waiting(&c), (1, 1));
    c.propose("tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    assert_eq!((c.list().len(), waiting(&c)), (2, (1, 1)), "the personal one is listed, but it is not of this project");

    let c = Case::new(true, &[]);
    assert_eq!(waiting(&c), (0, 0));
    let p = c.propose("tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    assert_eq!(waiting(&c), (1, 1));
    c.accept(&p).unwrap();
    assert_eq!(waiting(&c), (0, 0));
}

#[test]
fn rejecting_only_removes_the_proposal() {
    let c = Case::new(true, &[]);
    let before = everything(&c.path("p"));
    let p = c.propose("nuevo.md", None, &PROMPT.replace("Ordenar", "Otro")).unwrap();
    assert_eq!((p.title.as_str(), p.action.as_str(), p.before.is_none()), ("Otro", "Prompt nuevo", true));
    c.with(|t, _| t.reject(p.tray, &p.id)).unwrap();
    fs::remove_file(c.path("p/.ai-orchestra/cuaderno/propuestas/.gitignore")).unwrap();
    assert_eq!(everything(&c.path("p")), before);
}

#[test]
fn what_the_person_changed_meanwhile_is_not_overwritten() {
    let c = Case::new(true, &[]);
    let original = "p/.ai-orchestra/cuaderno/piezas/tope.md";
    let seen = c.propose("tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    let mine = LIMITS.replace("tres", "dos");
    c.write(original, &mine);
    // The screen still shows what it was before.
    assert!(c.accept(&seen).unwrap_err().contains("cambió desde que lo viste"));
    let p = c.list().remove(0);
    assert!(p.outdated);
    assert_eq!(c.accept(&p).unwrap_err(), "Cambiaste «tope» después de esta propuesta. No lo toqué.");
    assert_eq!(c.read(original), mine);
    // Correcting it while looking at the current one settles it.
    c.with(|t, _| t.edit(p.tray, &p.id, &LIMITS.replace("tres", "cuatro"), &p.seen)).unwrap();
    let p = c.list().remove(0);
    assert!(!p.outdated && p.created_at == seen.created_at);
    c.accept(&p).unwrap();
    assert_eq!(c.read(original), LIMITS.replace("tres", "cuatro"));

    // A new file that someone else created first is not overwritten either.
    let p = c.propose("nuevo.md", None, PROMPT).unwrap();
    c.write("p/.ai-orchestra/cuaderno/prompts/nuevo.md", "mío");
    assert!(c.accept(&p).is_err() && c.accept(&c.list()[0]).is_err());
    assert_eq!(c.read("p/.ai-orchestra/cuaderno/prompts/nuevo.md"), "mío");
}

#[test]
fn a_wrong_proposal_says_what_to_fix_and_leaves_nothing() {
    let c = Case::new(true, &[]);
    let before = everything(c.dir.path());
    let fails = |file: &str, target: Option<&str>, text: &str, says: &str| {
        let e = c.propose(file, target, text).unwrap_err();
        assert!(e.contains(says), "{file}: {e}");
    };
    fails("tope.md", None, LIMITS, "Es igual a `piezas/tope.md`");
    fails("x.md", None, &PROMPT.replace("pieza tope", "pieza nada"), "nada");
    fails("piezas/otra.md", None, LIMITS, "otra");
    fails("notas.md", None, "Hola", "--target");
    for path in ["AGENTS.md", "codigo/a.rs", "../fuera.md", "contexto/../../a.md", "contexto/Mal Nombre.md", "ajustes.toml"] {
        fails("a.md", Some(path), "Hola", "No puedo proponer cambios");
    }
    fails("INDICE.md", None, "# Dónde\n\n## Algo\n- Entra a: nada/\n", "Línea 4: `nada/` no existe.");
    fails("INDICE.md", None, "# Dónde\n\n## Algo\n", "Línea 3: A «Algo» le falta");
    fails("INDICE.md", None, "# Dónde\n", "ninguna tarea");
    fails("a.md", Some("contexto/a.md"), " \n", "vacío");
    assert_eq!(everything(c.dir.path()), before);
}

#[test]
fn without_a_notebook_it_goes_to_the_personal_tray() {
    let c = Case::new(false, &[("p/.ai-orchestra/INDICE.md", INDEX)]);
    let piece = c.propose("tope.md", None, LIMITS).unwrap();
    let index = c.propose("INDICE.md", None, &INDEX.replace("Cambiar algo", "Cambiar otra cosa")).unwrap();
    let context = c.propose("nota.md", Some(".ai-orchestra/contexto/red.md"), "# Red\n").unwrap();
    assert!([&piece, &index, &context].iter().all(|p| p.tray == Origin::Personal));
    assert!(!c.path("p/.ai-orchestra/cuaderno").exists());
    assert_eq!(c.list().len(), 3);
    // Another project does not see what is not for it, only that something waits.
    fs::create_dir(c.path("q")).unwrap();
    let other = Project::open(&c.path("q")).unwrap();
    let notebooks = Notebooks::open(c.path("mine"), Some(other.root()));
    let (list, elsewhere) = Tray::new(&notebooks, Some(&other)).list();
    assert_eq!((list.iter().map(|p| p.title.as_str()).collect::<Vec<_>>(), elsewhere), (vec!["tope"], 2));

    let done = c.accept(&index).unwrap();
    assert_eq!(done.tasks.len(), 1);
    assert_eq!(c.read("p/.ai-orchestra/INDICE.md"), INDEX.replace("Cambiar algo", "Cambiar otra cosa"));
    c.with(|_, p| assert_eq!(index::view(p).unwrap().unwrap().zones[0].task, "Cambiar otra cosa"));
    c.accept(&context).unwrap();
    assert_eq!(c.read("p/.ai-orchestra/contexto/red.md"), "# Red\n");
    c.accept(&piece).unwrap();
    assert_eq!(c.read("mine/piezas/tope.md"), LIMITS);
    assert!(c.path("mine/piezas/mockups.md").exists(), "the initial ones stay");
}

#[test]
fn what_a_project_brings_is_not_trusted() {
    let about = |file: &str| format!("formato = 1\narchivo = \"{file}\"\nmotivo = \"x\"\n");
    let tray = "p/.ai-orchestra/cuaderno/propuestas";
    let c = Case::new(
        true,
        &[("p/fuera/propuesta.toml", &about("piezas/mia.md")), ("p/fuera/archivo.md", LIMITS), ("mine/piezas/mia.md", "mía")],
    );
    for (id, file) in [("codigo", "codigo/a.rs"), ("sube", "contexto/../../../x.md"), ("vacia", "")] {
        c.write(&format!("{tray}/{id}/propuesta.toml"), &about(file));
        c.write(&format!("{tray}/{id}/archivo.md"), "malo");
    }
    c.write(&format!("{tray}/personal/propuesta.toml"), &about("piezas/mia.md"));
    c.write(&format!("{tray}/personal/archivo.md"), &LIMITS.replace("tope", "mia"));
    #[cfg(unix)]
    std::os::unix::fs::symlink(c.path("p/fuera"), c.path(&format!("{tray}/enlace"))).unwrap();
    let list = c.list();
    assert_eq!(list.len(), 4, "a shortcut is not a proposal");
    for p in list.iter().filter(|p| p.id != "personal") {
        assert!(!p.errors.is_empty() && c.accept(p).is_err());
        c.with(|t, _| t.reject(p.tray, &p.id)).unwrap();
    }
    // It can only change the project it is in.
    let p = c.list().remove(0);
    assert_eq!(p.path, ".ai-orchestra/cuaderno/piezas/mia.md");
    c.accept(&p).unwrap();
    assert_eq!((c.read("mine/piezas/mia.md").as_str(), c.read("p/codigo/a.rs").as_str()), ("mía", ""));
    for id in ["..", "../../piezas", "", ".", "enlace"] {
        assert!(c.with(|t, _| t.reject(Origin::Project, id)).is_err(), "{id}");
    }
    assert!(c.path("p/fuera/archivo.md").exists());
}

#[test]
fn it_needs_permission_to_write_in_the_projects_notebook() {
    let c = Case::new(true, &[]);
    let p = c.propose("tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    assert!(!p.needs_approval);
    let project = Project::open(&c.path("p")).unwrap();
    let notebooks = Notebooks::open(c.path("mine"), Some(project.root()));
    let tray = Tray::new(&notebooks, Some(&project));
    let p = tray.list().0.remove(0);
    assert!(p.needs_approval && tray.accept(p.tray, &p.id, &p.seen, &[]).is_err());
    assert_eq!(c.read("p/.ai-orchestra/cuaderno/piezas/tope.md"), LIMITS);
}

/// What is inside a block that starts with four quotes, by what it contains.
fn example(guide: &str, contains: &str) -> String {
    let mut blocks = guide.split("\n````");
    let found = blocks.find(|b| b.starts_with("markdown\n") && b.contains(contains)).unwrap();
    format!("{}\n", found.strip_prefix("markdown\n").unwrap())
}

#[test]
fn following_only_the_guide_makes_a_valid_piece() {
    for (guide, name, expected) in [
        (GUIDE, "resumen-corto", ["resume en 5 renglones o menos", "Di primero lo que no probaste"]),
        (GUIDE_IN_ENGLISH, "short-summary", ["sum up in 5 lines or fewer", "Say first what you didn't test"]),
    ] {
        let c = Case::new(true, &[]);
        let piece = example(guide, &format!("nombre = \"{name}\""));
        let p = c.propose(&format!("{name}.md"), None, &piece).unwrap();
        assert_eq!((p.action.as_str(), p.errors.len()), ("Pieza nueva", 0));
        c.accept(&p).unwrap();
        let used = format!("{}\n```pieza {name} 5\n```\n\n{}", example(guide, "titulo = "), example(guide, "pieza-propia"));
        let p = c.propose("pagina.md", None, &used).unwrap();
        c.accept(&p).unwrap();
        let notebooks = Notebooks::open(c.path("mine"), Some(&c.path("p")));
        let prompt = notebooks.read(Origin::Project, Kind::Prompt, "pagina").unwrap().text;
        let text = app_core::notebook::Prompt::parse(&prompt).unwrap().assemble(&notebooks.library()).unwrap().plain;
        assert!(expected.iter().all(|e| text.contains(e)), "{text}");
        assert!(guide.lines().count() < 110, "it stays short");
    }
}

#[test]
fn a_decision_can_be_taken_back() {
    let c = Case::new(true, &[]);
    let prompt = "p/.ai-orchestra/cuaderno/prompts/ordenar.md";
    let two = [PROMPT.replace("Ordena.", "Uno."), PROMPT.replace("Ordena.", "Dos.")].map(|t| c.propose("ordenar.md", None, &t).unwrap());
    let other = c.propose("tope.md", None, &LIMITS.replace("tres", "dos")).unwrap();
    let refs = |list: &[&Proposal]| list.iter().map(|p| ProposalRef { tray: p.tray, id: p.id.clone() }).collect::<Vec<_>>();
    // Choosing one takes the other with it, and nothing that is about something else.
    let done = c.with(|t, _| t.accept(two[1].tray, &two[1].id, &two[1].seen, &refs(&[&two[0], &two[1], &other]))).unwrap();
    assert!(c.read(prompt).contains("Dos.") && c.list().len() == 1);
    assert!(c.with(|t, _| t.undo(&done.undo)).unwrap().is_some());
    assert_eq!((c.read(prompt).as_str(), c.list().len()), (PROMPT, 3));
    assert!(c.list().iter().all(|p| !p.outdated), "they can be decided again");

    // What was written after that is not lost.
    let p = c.list().into_iter().find(|p| p.text.contains("Uno.")).unwrap();
    let done = c.accept(&p).unwrap();
    c.write(prompt, &PROMPT.replace("Ordena.", "Mío."));
    assert!(c.with(|t, _| t.undo(&done.undo)).unwrap_err().to_string().contains("cambió después de aceptarla"));
    assert!(c.read(prompt).contains("Mío."));

    // A new file leaves, and a rejected one comes back.
    let p = c.propose("contexto/ventas.md", Some("contexto/ventas.md"), "# Ventas\n").unwrap();
    let done = c.accept(&p).unwrap();
    assert!(c.path("p/.ai-orchestra/contexto/ventas.md").exists());
    let back = c.with(|t, _| t.undo(&done.undo)).unwrap().unwrap();
    assert!(!c.path("p/.ai-orchestra/contexto/ventas.md").exists());
    let undo = c.with(|t, _| t.reject(back.tray, &back.id)).unwrap();
    assert!(!c.list().iter().any(|p| p.id == back.id));
    c.with(|t, _| t.undo(&undo)).unwrap();
    assert!(c.list().iter().any(|p| p.text == "# Ventas\n" && p.author == "Un agente"));
}

#[test]
fn says_what_would_stop_working() {
    let options = |name: &str| {
        LIMITS.replace("+++\n\nNo pases de tres.", &format!("\n[opciones.{name}]\ntipo = \"numero\"\n+++\n\nNo pases de {{{{{name}}}}}."))
    };
    let using = PROMPT.replace("```pieza tope\n", "```pieza tope\ncuantos = 3\n");
    let c = Case::new(
        true,
        &[
            ("p/.ai-orchestra/cuaderno/piezas/tope.md", &options("cuantos")),
            ("p/.ai-orchestra/cuaderno/prompts/ordenar.md", &using),
            ("p/.ai-orchestra/cuaderno/prompts/simple.md", PROMPT),
            ("p/.ai-orchestra/cuaderno/prompts/ya-mal.md", &PROMPT.replace("pieza tope", "pieza nada")),
            (
                "p/.ai-orchestra/cuaderno/piezas/junta.md",
                &using.replace("titulo = \"Ordenar\"", "nombre = \"junta\"\ndescripcion = \"Otra\""),
            ),
        ],
    );
    let p = c.propose("tope.md", None, &options("cuantos").replace("No pases", "Nunca pases")).unwrap();
    assert_eq!(p.breaks, [], "changing its text breaks nothing");
    let p = c.propose("tope.md", None, &options("maximo")).unwrap();
    let broken: Vec<_> = p.breaks.iter().map(|b| (b.kind, b.title.as_str())).collect();
    assert_eq!(broken, [(Kind::Prompt, "Ordenar"), (Kind::Piece, "junta")]);
    assert!(p.breaks[0].error.message.contains("cuantos"), "{:?}", p.breaks);
    // It is up to the person.
    c.accept(&p).unwrap();
    assert_eq!(c.read("p/.ai-orchestra/cuaderno/prompts/ordenar.md"), using);
    // A personal one that the project replaces with its own does not matter here.
    c.write("mine/piezas/tope.md", LIMITS);
    c.write("mine/propuestas/x/propuesta.toml", "formato = 1\narchivo = \"piezas/tope.md\"\n");
    c.write("mine/propuestas/x/archivo.md", &options("otra"));
    assert_eq!(c.list().iter().find(|p| p.tray == Origin::Personal).unwrap().breaks, []);
}

#[test]
fn a_draft_is_left_out_of_git_when_it_is_proposed() {
    let draft = ".ai-orchestra/borradores/tope.md";
    let text = LIMITS.replace("tres", "cinco");
    let c = Case::new(true, &[(&format!("p/{draft}"), &text)]);
    c.propose(draft, None, &text).unwrap();
    assert_eq!((c.read("p/.ai-orchestra/borradores/.gitignore").as_str(), c.read(&format!("p/{draft}"))), ("*\n", text));
    // Without that folder, none is made.
    let c = Case::new(true, &[]);
    c.propose("/tmp/tope.md", None, &LIMITS.replace("tres", "cinco")).unwrap();
    assert!(!c.path("p/.ai-orchestra/borradores").exists());
}
