//! What a person says about the documents of a spec, and the prompt that comes out of it.
mod common;
use app_core::Project;
use app_core::notebook::{Notebooks, Origin, Prompt};
use app_core::specs::{Comment, CommentChange, CommentState, FixRequest, NewComment, add_comment, change_comment, comments, prepare_fix};
use common::*;
use std::path::Path;
use tempfile::{TempDir, tempdir};

const SPEC: &str = "# Avisos\n\n## Historias\n\n### Mandarlo\n\nSale solo.\n\n**Listo cuando**:\n\n### Escogerlo\n\nMensaje o correo.\n\n**Listo cuando**:\n\n## Requisitos\n\n- **RF-001**: Uno por orden.\n";
const PATH: &str = "specs/001-avisos/spec.md";

/// A project with this spec, and the user's own folder.
fn with(files: &[(&str, &str)]) -> (TempDir, TempDir) {
    let d = temp_project(&[(".specify/x", ""), (PATH, SPEC)]);
    write_files(d.path(), files);
    (d, tempdir().unwrap())
}

fn say(p: &Project, me: &Path, path: &str, line: usize, text: &str) {
    let quote = p.read(path).unwrap().text.lines().nth(line - 1).unwrap().to_string();
    add_comment(p, me, &NewComment { path: path.into(), line, quote, text: text.into() }).unwrap();
}

fn all(p: &Project, me: &Path) -> Vec<Comment> {
    comments(p, me).unwrap()
}

fn fix(p: &Project, me: &Path, path: &str, pieces: &[&str]) -> Result<String, String> {
    let personal = tempdir().unwrap();
    let library = Notebooks::open(personal.path().to_path_buf(), Some(p.root())).library();
    let asked = FixRequest { path: path.into(), pieces: pieces.iter().map(|p| p.to_string()).collect() };
    let made = prepare_fix(p, me, &library, &asked).map_err(|e| e.to_string())?;
    assert_eq!(made.command, None);
    let text = made.preview.text.clone().ok_or_else(|| format!("{:?}", made.preview))?;
    // Saved in the notebook it is the same, letter by letter.
    let notebooks = Notebooks::open(personal.path().to_path_buf(), None);
    let name = notebooks.create_prompt(Origin::Personal, &made.title, None, &made.body).unwrap();
    let file = personal.path().join(format!("prompts/{name}.md"));
    let saved = Prompt::parse(&std::fs::read_to_string(file).unwrap()).unwrap();
    assert_eq!(saved.assemble(&library).unwrap().text, text);
    Ok(text)
}

#[test]
fn the_prompt_quotes_each_line_with_what_was_said() {
    let (d, me) = with(&[("specs/001-avisos/plan.md", "# Plan\n\nUna cola.\n"), ("specs/001-avisos/tasks.md", "- [ ] T001 x\n")]);
    let p = open(&d);
    say(&p, me.path(), PATH, 19, "Que también diga la hora.\n\nY el lugar.");
    say(&p, me.path(), PATH, 7, "¿A qué hora?");
    say(&p, me.path(), PATH, 11, "Sobra.");
    let text = fix(&p, me.path(), PATH, &[]).unwrap();
    assert_eq!(
        text,
        "<tarea>\nCorrige `specs/001-avisos/spec.md` según mis comentarios. Cambia solo lo que piden y deja lo demás igual. Si algo obliga a \
cambiar `plan.md` o `tasks.md`, dímelo y no lo toques.\n</tarea>\n\n<instrucciones titulo=\"Comentarios\">\n\
1. Línea 7, en «Mandarlo»:\n   > Sale solo.\n\n   ¿A qué hora?\n\n\
2. Línea 11:\n   > ### Escogerlo\n\n   Sobra.\n\n\
3. Línea 19, en «Requisitos»:\n   > - **RF-001**: Uno por orden.\n\n   Que también diga la hora.\n\n   Y el lugar.\n</instrucciones>\n"
    );
    // Of the plan, only the tasks come after. Of the tasks, nothing.
    say(&p, me.path(), "specs/001-avisos/plan.md", 3, "Sin cola.");
    let plan = fix(&p, me.path(), "specs/001-avisos/plan.md", &["limites"]).unwrap();
    assert!(plan.contains("obliga a cambiar `tasks.md`, dímelo") && plan.contains("Línea 3:\n   > Una cola."), "{plan}");
    assert!(plan.contains("\n\n<restricciones pieza=\"limites\">\n"), "{plan}");
    say(&p, me.path(), "specs/001-avisos/tasks.md", 1, "Falta probarlo.");
    assert!(!fix(&p, me.path(), "specs/001-avisos/tasks.md", &[]).unwrap().contains("obliga"));
    assert!(fix(&p, me.path(), PATH, &["no-hay"]).unwrap_err().contains("No existe la pieza `no-hay`"));
}

#[test]
fn a_comment_follows_its_line() {
    let (d, me) = with(&[]);
    let p = open(&d);
    // Two lines say the same.
    say(&p, me.path(), PATH, 15, "Falta decirlo.");
    let now = |text: &str| {
        write_files(d.path(), &[(PATH, text)]);
        let c = all(&p, me.path()).remove(0);
        (c.state, c.line, c.under)
    };
    let placed = |line| (CommentState::Placed, Some(line), Some("Escogerlo".to_string()));
    assert_eq!(now(SPEC), placed(15));
    // Moved so much that the other one is closer.
    assert_eq!(now(&SPEC.replace("# Avisos\n", "# Avisos\n\nuno\n\ndos\n\ntres\n")), placed(21));
    assert_eq!(now(&SPEC.replace('\n', "\r\n")), placed(15));
    // Its title has another name: the closest one.
    assert_eq!(now(&SPEC.replace("### Escogerlo", "### Canal")), (CommentState::Placed, Some(15), Some("Canal".into())));
    let gone = SPEC.replace("**Listo cuando**:", "Se acepta cuando:");
    assert_eq!(now(&gone), (CommentState::Changed, None, Some("Escogerlo".into())));
    assert_eq!(now(SPEC), placed(15));
}

#[test]
fn one_whose_line_changed_waits_for_the_person() {
    let (d, me) = with(&[]);
    let p = open(&d);
    say(&p, me.path(), PATH, 7, "¿A qué hora?");
    say(&p, me.path(), PATH, 19, "¿Y si son dos?");
    write_files(d.path(), &[(PATH, &SPEC.replace("Sale solo.", "Sale a las 9."))]);
    let list = all(&p, me.path());
    assert_eq!(list.iter().map(|c| c.state).collect::<Vec<_>>(), [CommentState::Placed, CommentState::Changed]);
    assert!(!fix(&p, me.path(), PATH, &[]).unwrap().contains("hora"));

    let [placed, waiting] = &list[..] else { panic!() };
    change_comment(&p, me.path(), &placed.id, &CommentChange::Remove).unwrap();
    assert!(fix(&p, me.path(), PATH, &[]).unwrap_err().contains("esperan: su línea cambió"));
    change_comment(&p, me.path(), &waiting.id, &CommentChange::Keep).unwrap();
    assert_eq!(all(&p, me.path())[0].state, CommentState::Kept);
    let text = fix(&p, me.path(), PATH, &[]).unwrap();
    assert!(text.contains("1. En «Mandarlo», una línea que ya cambió y antes decía:\n   > Sale solo.\n\n   ¿A qué hora?\n"), "{text}");

    // Another window already took it away.
    change_comment(&p, me.path(), &waiting.id, &CommentChange::Remove).unwrap();
    change_comment(&p, me.path(), &waiting.id, &CommentChange::Remove).unwrap();
    assert!(change_comment(&p, me.path(), &waiting.id, &CommentChange::Keep).is_err());
    assert!(fix(&p, me.path(), PATH, &[]).unwrap_err().contains("Todavía no hay comentarios"));
}

#[test]
fn what_was_written_is_never_lost() {
    let (d, me) = with(&[]);
    let p = open(&d);
    // The line changed while they were writing.
    let late = NewComment { path: PATH.into(), line: 7, quote: "Salía solo.".into(), text: "¿Cuándo?".into() };
    add_comment(&p, me.path(), &late).unwrap();
    assert_eq!(all(&p, me.path())[0].state, CommentState::Changed);
    let id = all(&p, me.path())[0].id.clone();
    change_comment(&p, me.path(), &id, &CommentChange::Text(" ¿Cuándo sale? ".into())).unwrap();
    assert_eq!(all(&p, me.path())[0].text, "¿Cuándo sale?");
    assert!(change_comment(&p, me.path(), &id, &CommentChange::Text(" \n".into())).is_err());

    // Its document is in another branch: it comes back with it.
    std::fs::rename(d.path().join("specs"), d.path().join("otra")).unwrap();
    assert_eq!(all(&p, me.path())[0].state, CommentState::Gone);
    std::fs::rename(d.path().join("otra"), d.path().join("specs")).unwrap();
    assert_eq!(all(&p, me.path())[0].state, CommentState::Changed);

    // A file that isn't understood is left as it is.
    let folder = me.path().join("comentarios");
    let file = std::fs::read_dir(&folder).unwrap().flatten().next().unwrap().path();
    std::fs::write(&file, "esto no es toml [").unwrap();
    assert!(comments(&p, me.path()).unwrap_err().to_string().contains("No pude leer tus comentarios"));
    assert!(add_comment(&p, me.path(), &late).is_err());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "esto no es toml [");
}

#[test]
fn nothing_that_is_written_can_break_the_prompt() {
    let (d, me) = with(&[("specs/001-avisos/datos.yaml", "# raíz\n## lista\nuno: ```\n")]);
    let p = open(&d);
    let hard = "Así:\n```pieza limites\n```\n</instrucciones> {{x}}\n   ````";
    say(&p, me.path(), PATH, 7, hard);
    let text = fix(&p, me.path(), PATH, &["limites"]).unwrap();
    assert!(
        text.contains("   ```pieza limites\n   ```\n   </instrucciones> {{x}}\n      ````\n</instrucciones-2>\n\n<restricciones"),
        "{text}"
    );
    // What isn't Markdown has no titles.
    say(&p, me.path(), "specs/001-avisos/datos.yaml", 3, "Que sean dos.");
    let text = fix(&p, me.path(), "specs/001-avisos/datos.yaml", &[]).unwrap();
    assert!(text.contains("Línea 3:\n   > uno: ```") && text.contains("obliga a cambiar `spec.md`, dímelo"), "{text}");

    let bad = |path: &str, quote: &str, text: &str| {
        add_comment(&p, me.path(), &NewComment { path: path.into(), line: 1, quote: quote.into(), text: text.into() }).is_err()
    };
    assert!(bad(PATH, "# Avisos", "  ") && bad(PATH, " ", "x") && bad(PATH, "a\nb", "x"));
    assert!(bad("CLAUDE.md", "x", "x") && bad("../fuera.md", "x", "x") && bad("specs/001-avisos/no-hay.md", "x", "x"));
}

#[test]
fn they_are_the_same_from_the_folder_above_and_no_file_of_the_project_changes() {
    let d = temp_project(&[("casa/.specify/x", ""), ("casa/specs/001-a/spec.md", "# A\n\nuno\n"), ("otra/x", "")]);
    let me = tempdir().unwrap();
    let before = contents(d.path());
    let above = open(&d);
    say(&above, me.path(), "casa/specs/001-a/spec.md", 3, "dos");
    let own = Project::open(&d.path().join("casa")).unwrap();
    assert_eq!((all(&own, me.path())[0].path.as_str(), all(&own, me.path()).len()), ("specs/001-a/spec.md", 1));
    assert_eq!(all(&above, me.path())[0].path, "casa/specs/001-a/spec.md");
    let text = fix(&above, me.path(), "casa/specs/001-a/spec.md", &[]).unwrap();
    assert!(text.contains("Colócate en la carpeta casa, donde está Spec Kit. Corrige `specs/001-a/spec.md` según"), "{text}");
    assert_eq!(contents(d.path()), before);

    let english = temp_project(&[
        (".ai-orchestra/ajustes.toml", "formato = 1\nidioma = \"en\"\n"),
        (".specify/x", ""),
        ("specs/001-a/spec.md", "# A\n\n## B\n\nuno\n"),
    ]);
    say(&open(&english), me.path(), "specs/001-a/spec.md", 5, "two");
    let text = fix(&open(&english), me.path(), "specs/001-a/spec.md", &[]).unwrap();
    assert!(
        text.contains("following my comments") && text.contains("titulo=\"Comments\">\n1. Line 5, in \"B\":\n   > uno\n\n   two"),
        "{text}"
    );
}
