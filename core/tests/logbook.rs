//! The project's logbook: a single row changes, only after seeing it, and the rest stays letter by letter.

mod common;

use app_core::logbook::{LogChange, LogField, LogPlan, PromptRef, mark, plan, save, view};
use app_core::notebook::{Notebooks, Origin};
use common::{contents, open, temp_project};
use std::collections::BTreeMap;
use std::fs;
use tempfile::TempDir;

const LOG: &str = "# Bitácora de prompts

Lo más nuevo va al final. | No es tabla |

| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |
|---|:---:|---|---|---|---|
| 1 | 2026-12-20 | Empezar   | Usar `a \\| b` | `abc1234` |  |
| 2 | 2026-12-21 | Seguir | Hecho | Sin commit | Bien. |

Fin.
";
const PROMPT: &str = "+++\nformato = 1\ntitulo = \"Un [gran] cambio\"\n+++\n\nHazlo.\n";
const P: &str = ".ai-orchestra/cuaderno/prompts/cambio.md";
const LINK: &str = "[Un gran cambio](.ai-orchestra/cuaderno/prompts/cambio.md)";

struct Case {
    project: TempDir,
    mine: TempDir,
}

impl Case {
    fn new(log: Option<&str>) -> Self {
        let case = Self { project: temp_project(&[(P, PROMPT), ("a.rs", "")]), mine: tempfile::tempdir().unwrap() };
        common::write_files(case.mine.path(), &[("prompts/mio.md", &PROMPT.replace("Un [gran] cambio", "Lo mío"))]);
        if let Some(log) = log {
            fs::write(case.project.path().join("BITACORA.md"), log).unwrap();
        }
        case
    }
    fn notebooks(&self) -> Notebooks {
        Notebooks::open(self.mine.path().into(), Some(&self.project.path().canonicalize().unwrap())).with_approval(true)
    }
    fn log(&self) -> String {
        fs::read_to_string(self.project.path().join("BITACORA.md")).unwrap()
    }
    fn plan(&self, change: &LogChange) -> LogPlan {
        plan(&open(&self.project), &self.notebooks(), change).unwrap()
    }
    fn save(&self, change: &LogChange) -> LogPlan {
        let seen = self.plan(change);
        save(&open(&self.project), &self.notebooks(), change, &seen).unwrap();
        seen
    }
    fn rows(&self) -> Vec<app_core::logbook::LogRow> {
        view(&open(&self.project), &self.notebooks()).table.unwrap().rows
    }
}

fn of(origin: Origin, name: &str) -> PromptRef {
    PromptRef { origin, name: name.into() }
}
fn add(prompt: PromptRef, done: &str) -> LogChange {
    LogChange::Add { prompt, date: "2026-12-22".into(), done: done.into() }
}

#[test]
fn it_reads_the_table_with_the_newest_first() {
    let c = Case::new(Some(LOG));
    let v = view(&open(&c.project), &c.notebooks());
    let t = v.table.unwrap();
    assert_eq!((v.path.as_str(), v.exists, t.next), ("BITACORA.md", true, Some(3)));
    assert_eq!(
        t.columns.iter().map(|c| c.title.as_str()).collect::<Vec<_>>(),
        ["N.º", "Fecha", "Qué pidió", "Qué se hizo", "Commit", "Notas"]
    );
    assert_eq!(t.rows.iter().map(|r| r.cells[&LogField::Number].as_str()).collect::<Vec<_>>(), ["2", "1"]);
    assert_eq!((t.rows[1].cells[&LogField::Done].as_str(), t.rows[1].cells[&LogField::Notes].as_str()), ("Usar `a | b`", ""));
}

#[test]
fn marking_adds_one_row_and_keeps_the_exact_text_here() {
    let c = Case::new(Some(LOG));
    let before = contents(c.project.path());
    let change = add(of(Origin::Project, "cambio"), "Una | cosa\ny otra");
    let seen = c.plan(&change);
    assert_eq!(contents(c.project.path()), before, "looking does not write");
    assert_eq!(seen.row, format!("| 3 | 2026-12-22 | {LINK} | Una \\| cosa y otra |  |  |"));
    assert_eq!((seen.number.as_deref(), &seen.before, &seen.whole), (Some("3"), &None, &None));
    mark(&open(&c.project), &c.notebooks(), &change, &seen, "Hazlo.\n", "2026-12-22-1403").unwrap();
    assert_eq!(c.log(), LOG.replace("| Bien. |\n", &format!("| Bien. |\n{}\n", seen.row)));
    let used = c.project.path().join(".ai-orchestra/cuaderno/usados");
    assert_eq!(fs::read_to_string(used.join("2026-12-22-1403-cambio.md")).unwrap(), "Hazlo.\n");
    assert_eq!(fs::read_to_string(used.join(".gitignore")).unwrap(), "*\n", "it is not published");
    let row = &c.rows()[0];
    assert_eq!((&row.raw, &row.prompts), (&seen.row, &vec![of(Origin::Project, "cambio")]));
    // A personal one goes with its title: its link would lead nowhere for others.
    let personal = c.save(&add(of(Origin::Personal, "mio"), ""));
    assert_eq!(personal.row, "| 4 | 2026-12-22 | Lo mío |  |  |  |");
    assert_eq!(c.rows()[0].prompts, [of(Origin::Personal, "mio")]);
}

#[test]
fn a_prompt_can_go_in_a_row_somebody_wrote() {
    let c = Case::new(Some(LOG));
    let row = "| 2 | 2026-12-21 | Seguir | Hecho | Sin commit | Bien. |".to_string();
    let seen = c.save(&LogChange::Link { prompt: of(Origin::Project, "cambio"), row: row.clone() });
    assert_eq!(seen.before.as_deref(), Some(row.as_str()));
    assert_eq!(seen.row, format!("| 2 | 2026-12-21 | Seguir | Hecho | Sin commit | Bien. Prompt: {LINK}. |"));
    assert_eq!(c.log(), LOG.replace(&row, &seen.row));
    assert_eq!(c.rows()[0].prompts, [of(Origin::Project, "cambio")]);
    let first = c.rows()[1].raw.clone();
    c.save(&LogChange::Link { prompt: of(Origin::Personal, "mio"), row: first });
    assert_eq!(c.rows()[1].prompts, [of(Origin::Personal, "mio")]);
}

#[test]
fn editing_only_touches_what_changed() {
    let c = Case::new(Some(LOG));
    let raw = c.rows()[1].raw.clone();
    let cells = |done: &str| BTreeMap::from([(LogField::Done, done.to_string()), (LogField::Asked, "Empezar".into())]);
    // The same values leave the row as it was, with its odd spaces.
    assert_eq!(c.plan(&LogChange::Edit { row: raw.clone(), cells: cells("Usar `a | b`") }).row, raw);
    c.save(&LogChange::Edit { row: raw.clone(), cells: cells("Otra cosa") });
    assert_eq!(c.log(), LOG.replace("Usar `a \\| b`", "Otra cosa"));
    // That row is no longer there.
    let gone = LogChange::Edit { row: raw, cells: cells("x") };
    assert!(plan(&open(&c.project), &c.notebooks(), &gone).unwrap_err().to_string().contains("cambió por fuera"));
}

#[test]
fn it_never_writes_something_that_was_not_seen() {
    let c = Case::new(Some(LOG));
    let change = add(of(Origin::Project, "cambio"), "");
    let seen = c.plan(&change);
    // An agent writes its own row in between: this one would no longer be the third.
    let theirs = LOG.replace("| Bien. |\n", "| Bien. |\n| 3 | 2026-12-22 | De un agente | Listo |  |  |\n");
    fs::write(c.project.path().join("BITACORA.md"), &theirs).unwrap();
    assert!(mark(&open(&c.project), &c.notebooks(), &change, &seen, "x", "2026-12-22-1403").is_err());
    assert_eq!(c.log(), theirs);
    assert!(!c.project.path().join(".ai-orchestra/cuaderno/usados").exists(), "no copy is left behind");
    // Editing another row still works: the rest of the file does not matter.
    let raw = "| 2 | 2026-12-21 | Seguir | Hecho | Sin commit | Bien. |";
    c.save(&LogChange::Edit { row: raw.into(), cells: BTreeMap::from([(LogField::Commit, "`f00`".into())]) });
    assert_eq!(c.log(), theirs.replace("Sin commit", "`f00`"));
    assert!(plan(&open(&c.project), &c.notebooks(), &add(of(Origin::Project, "../../x"), "")).is_err());
}

#[test]
fn without_a_logbook_the_first_row_creates_it() {
    let c = Case::new(None);
    let v = view(&open(&c.project), &c.notebooks());
    assert!(!v.exists && v.table.unwrap().rows.is_empty());
    let seen = c.save(&add(of(Origin::Project, "cambio"), "Listo"));
    assert_eq!(seen.whole.as_deref(), Some(c.log().as_str()));
    assert!(c.log().ends_with(&format!("|---|---|---|---|---|---|\n| 1 | 2026-12-22 | {LINK} | Listo |  |  |\n")), "{}", c.log());
    // Seen as new, but somebody created it meanwhile.
    let other = Case::new(None);
    let change = add(of(Origin::Project, "cambio"), "");
    let seen = other.plan(&change);
    fs::write(other.project.path().join("BITACORA.md"), "Mía.\n").unwrap();
    assert!(save(&open(&other.project), &other.notebooks(), &change, &seen).is_err());
    assert_eq!(other.log(), "Mía.\n");
}

#[test]
fn a_project_in_english_gets_its_own_in_english() {
    let c = Case::new(None);
    fs::create_dir_all(c.project.path().join(".ai-orchestra")).unwrap();
    fs::write(c.project.path().join(".ai-orchestra/ajustes.toml"), "formato = 1\nidioma = \"en\"\n").unwrap();
    c.save(&add(of(Origin::Project, "cambio"), "Done"));
    assert!(c.log().starts_with("# Logbook\n") && c.log().ends_with(&format!("| 1 | 2026-12-22 | {LINK} | Done |  |  |\n")), "{}", c.log());
    assert_eq!(c.rows()[0].cells[&LogField::Done], "Done");
}

#[test]
fn it_adapts_to_how_each_one_is_written() {
    // Newest first, other titles, a column of its own, Windows line endings and nothing after the table.
    let own =
        "| Fecha | Prompt | Tiempo | Resultado |\r\n|---|---|---|---|\r\n| 2026-12-21 | B | 2 h | Sí |\r\n| 2026-12-20 | A | 1 h | No |";
    let c = Case::new(Some(own));
    assert_eq!(c.rows()[0].cells[&LogField::Asked], "B");
    let seen = c.save(&add(of(Origin::Personal, "mio"), "Ya"));
    assert_eq!((seen.row.as_str(), &seen.number), ("| 2026-12-22 | Lo mío |  | Ya |", &None));
    assert_eq!(c.log(), own.replace("|---|\r\n", "|---|\r\n| 2026-12-22 | Lo mío |  | Ya |\r\n"));
    // Without a column for notes, the link goes with what was asked.
    let last = c.rows()[2].raw.clone();
    assert_eq!(
        c.save(&LogChange::Link { prompt: of(Origin::Project, "cambio"), row: last }).row,
        format!("| 2026-12-20 | A Prompt: {LINK}. | 1 h | No |")
    );
    // The table ends with the file, without a line break.
    let c = Case::new(Some(LOG.split("\n\nFin.").next().unwrap()));
    let seen = c.save(&add(of(Origin::Personal, "mio"), ""));
    assert!(c.log().ends_with(&format!("| Bien. |\n{}\n", seen.row)), "{}", c.log());
}

#[test]
fn a_table_it_does_not_understand_is_left_alone() {
    for text in ["# Bitácora\n\nHoy hice esto.\n", "| Día | Cosa |\n|---|---|\n| 1 | 2 |\n", &format!("```\n{LOG}```\n")] {
        let c = Case::new(Some(text));
        let v = view(&open(&c.project), &c.notebooks());
        assert!(v.exists && v.table.is_none(), "{text}");
        let e = plan(&open(&c.project), &c.notebooks(), &add(of(Origin::Project, "cambio"), "")).unwrap_err();
        assert!(e.to_string().contains("No entiendo la tabla"), "{e}");
    }
}

#[cfg(unix)]
#[test]
fn it_does_not_write_outside_the_project() {
    let c = Case::new(None);
    let outside = tempfile::tempdir().unwrap();
    fs::write(outside.path().join("b.md"), LOG).unwrap();
    std::os::unix::fs::symlink(outside.path().join("b.md"), c.project.path().join("BITACORA.md")).unwrap();
    let v = view(&open(&c.project), &c.notebooks());
    assert!(v.table.is_none() && v.problem.unwrap().contains("fuera del proyecto"));
    assert!(plan(&open(&c.project), &c.notebooks(), &add(of(Origin::Project, "cambio"), "")).is_err());
}
