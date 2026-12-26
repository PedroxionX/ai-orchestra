//! A mockup is seen from where the agent made it, and it reaches nothing but what was delivered with it.

mod common;

use app_core::notebook::showcase::{
    Delivered, Mockup, MockupNote, MockupPoint, MockupProblem, MockupReview, MockupState, NewMockup, deliver, list, rules, serve,
    set_notes, set_review,
};
use app_core::notebook::{Library, Notebooks, Piece, Prompt};
use app_core::{Pending, Project};
use common::{contents, write_files};
use std::fs;
use std::path::{Path, PathBuf};
use tempfile::TempDir;

struct Case(TempDir);

impl Case {
    /// Two projects, one inside the other's folder; only the second has a notebook.
    fn new() -> Self {
        let c = Case(tempfile::tempdir().unwrap());
        write_files(
            c.0.path(),
            &[
                ("work/shop/AGENTS.md", "# Tienda\n"),
                ("work/shop/.env", "KEY=1"),
                ("work/shop/drafts/home/index.html", "<!doctype html><title>Inicio</title><script src=\"a%20b.js\"></script>"),
                ("work/shop/drafts/home/a b.js", "1"),
                ("work/shop/drafts/home/.env", "KEY=2"),
                ("work/shop/drafts/home/deep/index.html", "<p>más</p>"),
                ("work/shop/drafts/home-old/x.html", "no"),
                ("work/shop/drafts/letter.ttf", "letter"),
                ("work/shop/photo.png", "png"),
                ("work/shop/model.xyz", "?"),
                ("work/clinic/.ai-orchestra/cuaderno/prompts/a.md", "x"),
                ("work/clinic/agenda/index.html", "<p>agenda</p>"),
                ("outside.txt", "outside"),
            ],
        );
        c
    }

    fn path(&self, path: &str) -> PathBuf {
        self.0.path().canonicalize().unwrap().join(path)
    }

    fn deliver_with<'a>(&self, project: &str, path: &str, more: impl FnOnce(&mut NewMockup<'a>)) -> Result<Delivered, String> {
        let project = Project::open(&self.path(project)).unwrap();
        let notebooks = Notebooks::open(self.path("mine"), Some(project.root()));
        // What is added to it may live less than the test.
        let path: &'a Path = Box::leak(project.root().join(path).into_boxed_path());
        let mut new =
            NewMockup { path, title: "", about: "", options: &[], with: &[], run: None, author: "Un  agente", corrects: None, did: &[] };
        more(&mut new);
        deliver(&notebooks, &project, &new).map_err(|e| e.to_string())
    }

    fn deliver(&self, project: &str, path: &str) -> Mockup {
        self.deliver_with(project, path, |_| {}).unwrap().mockup
    }

    fn list(&self, project: &str) -> Vec<Mockup> {
        list(&self.path("mine"), &Project::open(&self.path(project)).unwrap())
    }
}

fn decide(m: &Mockup, state: MockupState, approved: Option<u32>, why: &str) -> Result<(), String> {
    set_review(&m.place, &MockupReview { state, approved, why: why.into() }).map_err(|e| e.to_string())
}

fn note(text: &str, on: Option<&str>) -> MockupNote {
    let point = on.map(|on| MockupPoint { x: 50.0, y: 400.0, on: on.into(), path: "main > b".into() });
    MockupNote { text: text.into(), point, did: Some("no lo dice la persona".into()) }
}

fn get(m: &Mockup, path: &str) -> Option<String> {
    serve(&m.place, path).map(|s| String::from_utf8(s.bytes).unwrap())
}

#[test]
fn it_is_noted_down_without_touching_the_project() {
    let c = Case::new();
    let before = contents(&c.path("work"));
    let options = ["A.  Lista".to_string(), " ".into()];
    let d = c.deliver_with("work/shop", "drafts/home", |n| (n.about, n.options) = ("Dos  formas", &options)).unwrap();
    assert_eq!((d.again, d.notes), (false, vec![]));
    let m = &c.list("work/shop")[0];
    assert_eq!(
        (m.title.as_str(), m.about.as_str(), m.author.as_str(), m.options.as_slice()),
        ("Inicio", "Dos formas", "Un agente", &["A. Lista".to_string()][..])
    );
    assert_eq!((m.file.as_str(), m.project.as_str(), m.state, m.problem), ("drafts/home/index.html", "shop", MockupState::Pending, None));
    assert_eq!(contents(&c.path("work")), before, "without a notebook, it goes to the personal tray");

    // How far its review is, and nothing else.
    decide(m, MockupState::Reviewed, None, "").unwrap();
    assert_eq!(c.list("work/shop")[0].state, MockupState::Reviewed);
    decide(m, MockupState::Discarded, None, " Muy cargado ").unwrap();
    let seen = &c.list("work/shop")[0];
    assert_eq!((seen.state, seen.why.as_str()), (MockupState::Discarded, "Muy cargado"), "it stays, with its reason");
    assert_eq!(contents(&c.path("work")), before);

    // Another version of the same one takes its place, to be reviewed.
    let d = c.deliver_with("work/shop", "drafts/home/index.html", |n| n.title = "Otra").unwrap();
    let all = c.list("work/shop");
    assert!(d.again && all.len() == 1 && all[0].state == MockupState::Pending && all[0].title == "Otra");
}

#[test]
fn each_correction_is_another_version_and_the_earlier_ones_stay() {
    let c = Case::new();
    let page = c.path("work/clinic/agenda/index.html");
    let m = c.deliver_with("work/clinic", "agenda", |n| (n.title, n.about) = ("Agenda", "Del día")).unwrap().mockup;
    let versions = || c.list("work/clinic").remove(0);
    let shown = |n: u32| serve(&m.place.at(n), "agenda/index.html").map(|s| String::from_utf8(s.bytes).unwrap()).unwrap_or_default();
    // Until someone says something, delivering it again is still the same version.
    fs::write(&page, "<p>uno").unwrap();
    c.deliver("work/clinic", "agenda");
    assert_eq!((versions().versions.len(), shown(1).contains("<p>uno")), (1, true));

    set_notes(&m.place, 1, vec![note(" Más grande ", Some(" Hoy  ")), note(" ", None), note("Otro\ncolor", None)]).unwrap();
    let v = versions();
    let notes = &v.versions[0].notes;
    assert_eq!((notes.len(), notes[0].text.as_str(), notes[0].did.as_ref()), (2, "Más grande", None));
    assert_eq!(notes[0].point.as_ref().map(|p| (p.x, p.y, p.on.as_str())), Some((50.0, 100.0, "Hoy")), "inside of the page");
    for part in [
        "Parte de la versión 1, que está en `agenda`",
        "1. Más grande (Lo señalé en «Hoy».)\n2. Otro\n   color\n",
        "ai-orchestra mockup agenda --corrects 1 --did \"1. …\" --did \"2. …\"\n",
    ] {
        assert!(v.prompt.contains(part), "{part}\n{}", v.prompt);
    }
    decide(&m, MockupState::Waiting, None, "").unwrap();
    assert!(set_notes(&m.place, 1, vec![]).is_err(), "the agent already has them");

    // The agent changes the same files.
    fs::write(&page, "<p>dos").unwrap();
    assert!(
        shown(1).contains("<p>uno") && get(&m, "agenda/index.html").unwrap().contains("<p>uno"),
        "what is seen doesn't change on its own"
    );
    let did = ["1. La agrandé".to_string(), "La cambié".into()];
    let correct = |n: u32, did: &'static [String]| c.deliver_with("work/clinic", "agenda", |m| (m.corrects, m.did) = (Some(n), did));
    let did: &'static [String] = Box::leak(Box::new(did));
    let e = correct(1, &did[..1]).unwrap_err();
    assert!(e.contains("Son 2, y dijiste 1") && e.contains("2. Otro color"), "{e}");
    assert!(correct(2, did).unwrap_err().contains("es la 1, no la 2"));
    let v = correct(1, did).unwrap().mockup;
    assert_eq!((v.versions.len(), v.state, v.title.as_str(), v.about.as_str()), (2, MockupState::Pending, "Agenda", "Del día"));
    assert_eq!(v.versions[0].notes.iter().map(|n| n.did.as_deref().unwrap()).collect::<Vec<_>>(), ["La agrandé", "La cambié"]);
    assert!(v.versions[1].notes.is_empty() && shown(1).contains("<p>uno") && shown(2).contains("<p>dos") && shown(3).is_empty());

    // Approving an earlier one leads the agent to it, and not to what is in its folder now.
    assert!(decide(&m, MockupState::Approved, Some(3), "").is_err() && decide(&m, MockupState::Approved, None, "").is_err());
    decide(&m, MockupState::Approved, Some(1), "").unwrap();
    let v = versions();
    assert!(
        v.approved == Some(1) && v.prompt.contains("versión 1. Está en `.ai-orchestra/cuaderno/vitrina/agenda/1/agenda`"),
        "{}",
        v.prompt
    );
    // Once decided, delivering it is something else to look at.
    let again = c.deliver("work/clinic", "agenda");
    assert_eq!((again.versions.len(), again.state, again.approved), (3, MockupState::Pending, None));
    // Its copies are still there without the files of the agent.
    fs::remove_dir_all(c.path("work/clinic/agenda")).unwrap();
    let v = versions();
    assert_eq!((v.problem, v.versions[2].problem), (Some(MockupProblem::Missing), None));
    assert!(shown(3).contains("<p>dos"));
}

#[test]
fn a_copy_has_nothing_that_could_not_be_seen() {
    let c = Case::new();
    #[cfg(unix)]
    for (to, name) in [("outside.txt", "out.txt"), ("work/shop/AGENTS.md", "in.md"), ("work/shop/drafts/home/a b.js", "same.js")] {
        std::os::unix::fs::symlink(c.path(to), c.path("work/shop/drafts/home").join(name)).unwrap();
    }
    let m = c.deliver("work/shop", "drafts/home");
    let copy = c.path("mine/vitrina/home/1");
    let copy = if copy.exists() { copy } else { c.path("mine/vitrina/drafts-home/1") };
    let names: Vec<String> = contents(&copy).into_keys().collect();
    assert!(
        names.iter().any(|n| n.ends_with("index.html"))
            && !names.iter().any(|n| n.contains(".env") || n.ends_with("out.txt") || n.ends_with("in.md")),
        "{names:?}"
    );
    // What a project brings can't make a copy of something else pass for one.
    #[cfg(unix)]
    {
        fs::rename(&copy, copy.with_file_name("aside")).unwrap();
        std::os::unix::fs::symlink(c.path("work/shop"), &copy).unwrap();
        assert_eq!(serve(&m.place.at(1), "AGENTS.md"), None);
        fs::write(c.path("work/shop/drafts/home/index.html"), "<p>ahora").unwrap();
        assert!(get(&m, "drafts/home/index.html").unwrap().contains("ahora"), "the one of the agent");
    }
}

#[test]
fn one_from_before_there_were_versions_still_works() {
    let c = Case::new();
    let m = c.deliver("work/clinic", "agenda");
    let note_file = c.path("work/clinic/.ai-orchestra/cuaderno/vitrina/agenda.toml");
    fs::remove_dir_all(note_file.with_extension("")).unwrap();
    for (state, expected) in
        [("por_revisar", MockupState::Pending), ("revisado", MockupState::Reviewed), ("quitado", MockupState::Discarded)]
    {
        fs::write(
            &note_file,
            format!(
                "formato = 1\narchivo = \"agenda/index.html\"\ncarpeta = \"agenda\"\ntitulo = \"A\"\ncreada = 5\nestado = \"{state}\"\n"
            ),
        )
        .unwrap();
        let v = c.list("work/clinic").remove(0);
        assert_eq!(
            (v.state, v.versions.len(), v.versions[0].created_at, v.versions[0].page.as_deref()),
            (expected, 1, 5, Some("agenda/index.html"))
        );
    }
    // Its copy is made before the agent changes it.
    fs::write(&note_file, "formato = 1\narchivo = \"agenda/index.html\"\ncarpeta = \"agenda\"\n").unwrap();
    set_notes(&m.place, 1, vec![note("x", None)]).unwrap();
    decide(&m, MockupState::Waiting, None, "").unwrap();
    fs::write(c.path("work/clinic/agenda/index.html"), "<p>otra").unwrap();
    assert!(get(&m, "agenda/index.html").unwrap().contains("agenda"));
    // And without a copy, an earlier one says so.
    let v = c.deliver("work/clinic", "agenda");
    fs::remove_dir_all(note_file.with_extension("").join("1")).unwrap();
    assert_eq!(c.list("work/clinic")[0].versions[0].problem, Some(MockupProblem::NotKept));
    assert_eq!(v.versions.len(), 2);
}

#[test]
fn it_only_reaches_what_was_delivered() {
    let c = Case::new();
    let letter = [c.path("work/shop/drafts/letter.ttf")];
    let m = c.deliver_with("work/shop", "drafts/home", |n| n.with = &letter).unwrap().mockup;
    #[cfg(unix)]
    for (to, name) in [("outside.txt", "out.txt"), ("work/shop/AGENTS.md", "in.md"), ("work/shop/drafts/home/.env", "env.txt")] {
        std::os::unix::fs::symlink(c.path(to), c.path("work/shop/drafts/home").join(name)).unwrap();
    }
    let page = get(&m, m.page.as_ref().unwrap()).unwrap();
    assert_eq!(
        page,
        "<!doctype html><script src=\"../../.vitrina/helper.js\"></script><title>Inicio</title><script crossorigin src=\"a%20b.js\"></script>"
    );
    assert_eq!(get(&m, "drafts/home/a%20b.js").as_deref(), Some("1"));
    assert!(get(&m, "drafts/home/deep/").unwrap().contains("más"));
    assert_eq!(get(&m, "drafts/home/../letter.ttf").as_deref(), Some("letter"), "named one by one");
    assert!(get(&m, ".vitrina/helper.js").is_some());
    for path in [
        "",
        "/",
        "AGENTS.md",
        ".env",
        "drafts",
        "drafts/home",
        "drafts/home/",
        "drafts/home/nada",
        "drafts/home-old/x.html",
        "drafts/home/.env",
        "drafts/home/out.txt",
        "drafts/home/in.md",
        "drafts/home/env.txt",
        "drafts/home/../../AGENTS.md",
        "drafts/home/%2e%2e/%2E%2e/AGENTS.md",
        "drafts/home/..%2f..%2fAGENTS.md",
        "../../outside.txt",
        "drafts/home/../../../../outside.txt",
        "/etc/hostname",
        "%2Fetc%2Fhostname",
        "file:///etc/hostname",
        "drafts/home/a b.js/x",
        "photo.png",
        ".vitrina/page.html",
        ".vitrina/../AGENTS.md",
        ".vitrina/",
        ".git/config",
    ] {
        // The folder of the page is the page.
        assert_eq!(get(&m, path).is_some(), path == "drafts/home/", "{path}");
    }

    // Alone, a file doesn't bring its neighbors.
    let m = c.deliver("work/shop", "drafts/home/deep/index.html");
    assert!(get(&m, "drafts/home/deep/index.html").is_some() && get(&m, "drafts/home/index.html").is_none());
}

#[test]
fn a_note_that_was_tampered_with_reaches_nothing_else() {
    let c = Case::new();
    let m = c.deliver("work/clinic", "agenda");
    let note = c.path("work/clinic/.ai-orchestra/cuaderno/vitrina/agenda.toml");
    assert!(get(&m, "agenda/index.html").is_some() && note.exists(), "with a notebook, it goes to the project's tray");
    let ignored = fs::read_to_string(note.with_file_name(".gitignore")).unwrap();
    assert_eq!(ignored, "*\n");
    for (file, folder) in
        [("../../outside.txt", ""), ("../shop/.env", ".."), ("/etc/hostname", "/"), ("../shop/AGENTS.md", "../shop"), ("x", "."), ("", "")]
    {
        fs::write(&note, format!("formato = 1\narchivo = {file:?}\ncarpeta = {folder:?}\n")).unwrap();
        for path in
            [file, "../../outside.txt", "../shop/AGENTS.md", "../shop/.env", "etc/hostname", ".ai-orchestra/cuaderno/prompts/a.md", ""]
        {
            assert_eq!(get(&m, path), None, "{file} {folder} {path}");
        }
        c.list("work/clinic");
    }
    #[cfg(unix)]
    {
        fs::remove_file(&note).unwrap();
        std::os::unix::fs::symlink(c.path("mine/vitrina/x.toml"), &note).unwrap();
        assert!(c.list("work/clinic").is_empty(), "a note is never a shortcut");
    }
}

#[test]
fn from_the_folder_that_has_them_all_the_projects_are_seen() {
    let c = Case::new();
    c.deliver("work/shop", "drafts/home");
    c.deliver("work/clinic", "agenda");
    let projects = |folder: &str| {
        let mut l: Vec<_> = c.list(folder).into_iter().map(|m| m.project).collect();
        l.sort();
        l
    };
    assert_eq!(projects("work"), ["clinic", "shop"]);
    assert_eq!((projects("work/shop"), projects("work/clinic")), (vec!["shop".to_string()], vec!["clinic".into()]));
    let waiting = |folder: &str| Pending::of(&Project::open(&c.path(folder)).unwrap(), &c.path("mine")).mockups;
    assert_eq!((waiting("work"), waiting("work/shop"), waiting("work/clinic")), (2, 1, 1));
    let clinic = c.list("work").into_iter().find(|m| m.project == "clinic").unwrap();
    decide(&clinic, MockupState::Reviewed, None, "").unwrap();
    assert_eq!((waiting("work"), waiting("work/clinic")), (1, 0), "only the ones to review");
    assert!(get(&clinic, "agenda/index.html").is_some() && get(&clinic, "drafts/home/index.html").is_none());
}

#[test]
fn what_cannot_be_shown_says_how_to_see_it() {
    let c = Case::new();
    let error = c.deliver_with("work/shop", "model.xyz", |_| {}).unwrap_err();
    assert!(error.contains("«model.xyz»") && error.contains(".html") && error.contains("--run"), "{error}");
    assert!(c.list("work/shop").is_empty(), "nothing was left");
    let m = c.deliver_with("work/shop", "model.xyz", |n| n.run = Some("./ver.sh")).unwrap().mockup;
    assert_eq!((m.problem, m.page, m.run.as_deref()), (Some(MockupProblem::UnknownKind), None, Some("./ver.sh")));

    // One that needs a page to be drawn gets it, as isolated as the others.
    let m = c.deliver("work/shop", "photo.png");
    let page = get(&m, m.page.as_ref().unwrap()).unwrap();
    assert!(page.contains("<img src=\"../photo.png\"") && page.contains("<script src=\"../.vitrina/helper.js\">"), "{page}");
    assert_eq!(serve(&m.place, "photo.png").unwrap().media, "image/png");
    fs::remove_file(c.path("work/shop/photo.png")).unwrap();
    let gone = c.list("work/shop").into_iter().find(|m| m.file == "photo.png").unwrap();
    assert_eq!((gone.problem, gone.page), (Some(MockupProblem::Missing), None));
}

#[test]
fn what_should_not_be_delivered_is_not() {
    let c = Case::new();
    fs::create_dir_all(c.path("work/shop/empty")).unwrap();
    for (project, path, why) in [
        ("work/shop", ".", "proyecto entero"),
        ("work", "clinic", "proyecto entero"),
        ("work/shop", ".env", "secretos"),
        ("work/shop", "../../outside.txt", "fuera del proyecto"),
        ("work/shop", "nada", "No encuentro"),
        ("work/shop", "empty", "`index.html`"),
    ] {
        let error = c.deliver_with(project, path, |_| {}).unwrap_err();
        assert!(error.contains(why), "{path}: {error}");
    }
    for with in ["work/shop/drafts", "work/shop/.env", "outside.txt"] {
        let with = [c.path(with)];
        assert!(c.deliver_with("work/shop", "drafts/home", |n| n.with = &with).is_err());
    }
    assert!(!c.path("mine").exists(), "nothing was written");
}

#[test]
fn the_agent_finds_out_what_will_be_missing() {
    let c = Case::new();
    write_files(
        &c.path("work/shop/drafts"),
        &[
            (
                "new/index.html",
                "<link rel=stylesheet href=\"css/a.css\"><img src=\"gone.png\"><script src=\"/app.js\"></script><img src=\"data:image/png;base64,x\"><a href=\"https://example.com\">x</a>",
            ),
            (
                "new/css/a.css",
                "@import url(https://fonts.example/x.css); @font-face { src: url('../../letter.ttf') } a { background: url(#x) }",
            ),
        ],
    );
    let notes = c.deliver_with("work/shop", "drafts/new", |_| {}).unwrap().notes;
    let expected = [
        "`drafts/new/css/a.css` pide `../../letter.ttf`, que no se entregó. Agrega `--with drafts/letter.ttf`.",
        "`drafts/new/css/a.css` pide `https://fonts.example/x.css` de internet, y ahí no se conecta. Ponlo dentro de la carpeta.",
        "`drafts/new/index.html` pide `/app.js` desde la raíz, y ahí no hay nada. Usa una dirección que empiece en su carpeta, como `./app.js`.",
        "`drafts/new/index.html` pide `gone.png`, que no existe.",
    ];
    assert_eq!(notes, expected);
}

#[test]
fn the_rules_only_name_its_own_address() {
    let rules = rules("http://127.0.0.1:1/m/x/");
    let policy = &rules.iter().find(|(n, _)| *n == "content-security-policy").unwrap().1;
    assert!(policy.starts_with("sandbox allow-scripts allow-forms; default-src 'none'; ") && policy.ends_with("form-action 'none'"));
    assert!(!policy.contains("allow-same-origin") && !policy.contains('*') && !policy.contains("https:"));
    for part in policy.split("; ").filter(|p| p.contains("//")) {
        assert_eq!(part.split(' ').filter(|w| w.contains("//")).collect::<Vec<_>>(), ["http://127.0.0.1:1/m/x/"], "{part}");
    }
}

#[test]
fn any_piece_can_carry_the_mark() {
    let piece = |name: &str, mark: &str| {
        Piece::parse(&format!("+++\nformato = 1\nnombre = \"{name}\"\ndescripcion = \"x\"\n{mark}+++\n\nHaz {name}.\n"))
    };
    let mut library = Library::default();
    for (name, mark) in [("carteles", "se_ve_en = \"vitrina\"\n"), ("bocetos", "se_ve_en = \"vitrina\"\n"), ("reglas", "")] {
        library.insert(name.into(), piece(name, mark));
    }
    let build = |names: &[&str]| {
        let blocks: String = names.iter().map(|n| format!("```pieza {n}\n```\n\n")).collect();
        Prompt::parse(&format!("+++\nformato = 1\ntitulo = \"T\"\n+++\n\n{blocks}")).unwrap().assemble(&library).unwrap().plain
    };
    let said = |names: &[&str]| build(names).matches("`ai-orchestra mockup`").count();
    assert_eq!((said(&["carteles"]), said(&["carteles", "reglas", "bocetos"]), said(&["reglas"])), (1, 1, 0));
    assert!(build(&["carteles", "reglas"]).starts_with("Haz carteles.\n\nLo que hagas va"));
    for wrong in ["se_ve_en = \"otra\"\n", "se_ve_en = true\n"] {
        let e = &piece("x", wrong).unwrap_err()[0];
        assert!(e.line == Some(5) && e.fix.contains("se_ve_en = \"vitrina\""), "{e}");
    }
}
