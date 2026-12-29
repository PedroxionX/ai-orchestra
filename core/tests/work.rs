//! The cards of a project: how they are kept, how they move and how far an agent can take them.
mod common;
use app_core::Project;
use app_core::check::check;
use app_core::notebook::{Notebooks, Origin, Prompt};
use app_core::runs::{ChangeKind, NewTddChange, add_tdd_change};
use app_core::work::*;
use common::*;
use std::path::PathBuf;
use tempfile::{TempDir, tempdir};

/// A project with where to keep them, and the user's own folder.
fn with(files: &[(&str, &str)]) -> (TempDir, TempDir) {
    let d = temp_project(&[(".ai-orchestra/INDICE.md", "# Índice\n")]);
    write_files(d.path(), files);
    (d, tempdir().unwrap())
}

fn cards(d: &TempDir) -> PathBuf {
    d.path().join(".ai-orchestra/trabajo/tarjetas")
}

fn file(d: &TempDir, id: &str) -> String {
    std::fs::read_to_string(cards(d).join(format!("{id}.md"))).unwrap()
}

struct Work {
    p: Project,
    me: PathBuf,
}

impl Work {
    fn of(d: &TempDir, me: &TempDir) -> Self {
        Self { p: open(d), me: me.path().into() }
    }

    fn view(&self) -> WorkView {
        view(&self.p, &self.me).unwrap()
    }

    fn add(&self, title: &str, state: Option<&str>) -> String {
        let new = NewCard { kind: WorkKind::Story, title: title.into(), state: state.map(String::from), epic: None };
        add_card(&self.p, &self.me, &new).unwrap().0
    }

    fn card(&self, id: &str) -> WorkCard {
        self.view().cards.into_iter().find(|c| c.id == id).unwrap()
    }

    fn go(&self, id: &str, state: &str, spot: WorkSpot) -> WorkUndo {
        let to = if state.is_empty() { WorkTo::Backlog } else { WorkTo::State(state.into()) };
        move_card(&self.p, &self.me, id, &WorkMove { to: Some(to), epic: None, spot }).unwrap()
    }

    fn edit(&self, id: &str, change: impl FnOnce(&mut WorkText)) -> WorkEdit {
        let before = self.card(id).text;
        let mut after = before.clone();
        change(&mut after);
        edit_card(&self.p, &self.me, id, &before, &after).unwrap().0
    }

    /// The titles of a state, in order.
    fn titles(&self, state: &str) -> String {
        let here = |c: &&WorkCard| c.state.as_deref().unwrap_or_default() == state && c.proposal.is_none();
        self.view().cards.iter().filter(here).map(|c| c.text.title.as_str()).collect::<Vec<_>>().join(" ")
    }

    fn agent(&self, which: &str, to: &str) -> Result<WorkCard, String> {
        hand_over(&self.p, &self.me, which, to, "Claude Code", None).map_err(|e| e.to_string())
    }

    fn agent_says(&self, to: &str, note: &str) -> Result<Option<String>, String> {
        hand_over(&self.p, &self.me, "1", to, "Claude Code", Some(note)).map(|c| c.text.note).map_err(|e| e.to_string())
    }
}

fn item(text: &str, done: bool) -> WorkItem {
    WorkItem { text: text.into(), done }
}

#[test]
fn a_card_is_a_text_file_and_only_needs_a_title() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let empty = w.view();
    assert!(empty.cards.is_empty() && empty.travels && empty.problems.is_empty());
    assert_eq!(empty.board.states.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Por hacer", "En curso", "Por revisar", "Hecho"]);
    assert_eq!((empty.board.reach.as_str(), empty.board.options), ("por-revisar", WorkOptions::default()));
    // Looking creates nothing.
    assert!(!d.path().join(".ai-orchestra/trabajo").exists());

    let id = w.add("  Avisar por WhatsApp cuando  está lista ", Some("por-hacer"));
    assert_eq!(id, "1-avisar-por-whatsapp-cuando-esta-lista");
    let text = file(&d, &id);
    assert!(text.starts_with("+++\nformato = 1\nnumero = 1\ntipo = \"hu\"\n\nestado = \"por-hacer\"\nlugar = 1.0\ndesde = \""), "{text}");
    assert!(text.ends_with("Z\"\n\ntitulo = \"Avisar por WhatsApp cuando está lista\"\n+++\n"), "{text}");
    // The Git of the code doesn't see it.
    assert_eq!(std::fs::read_to_string(d.path().join(".ai-orchestra/trabajo/.gitignore")).unwrap(), "*\n");

    assert!(add_card(&w.p, &w.me, &NewCard { kind: WorkKind::Bug, title: " \n ".into(), state: None, epic: None }).is_err());
    assert!(add_card(&w.p, &w.me, &NewCard { kind: WorkKind::Bug, title: "x".into(), state: Some("no-hay".into()), epic: None }).is_err());
    assert_eq!(w.view().cards.len(), 1);
}

#[test]
fn everything_that_is_written_comes_back() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let id = w.add("Pagar", None);
    let epic = add_epic(&w.p, &w.me, "Cobro en línea").unwrap().0;
    let full = WorkText {
        kind: WorkKind::Bug,
        title: "Pagar con \"tarjeta\"".into(),
        epic: Some(epic),
        priority: Some(WorkPriority::High),
        points: Some(8),
        tags: vec!["pagos".into(), "letra ñ".into()],
        blocked: Some(String::new()),
        note: Some("Falta \"probar\".".into()),
        about: "**Como** cliente…\n\n## Tareas\n\nEsto es texto.\n\n```\n## Tareas".into(),
        criteria: vec![item("El pago aparece.", true), item("Si falla, lo dice.", false)],
        tasks: vec![item("Pedir la cuenta", false)],
        links: vec![
            WorkLink { kind: WorkLinkKind::Prompt, to: "cobrar".into() },
            WorkLink { kind: WorkLinkKind::Tdd, to: "4".into() },
            WorkLink { kind: WorkLinkKind::Commit, to: "7be01d4".into() },
        ],
    };
    assert_eq!(w.edit(&id, |t| *t = full.clone()), WorkEdit::Saved);
    assert_eq!(w.card(&id).text, full);
    let text = file(&d, &id);
    assert!(text.contains("\ntdd = [4]\n") && text.contains("\nbloqueada = \"\"\n") && text.contains("\nprioridad = \"alta\"\n"), "{text}");
    assert!(
        text.ends_with(
            "## Criterios de aceptación\n\n- [x] El pago aparece.\n- [ ] Si falla, lo dice.\n\n## Tareas\n\n- [ ] Pedir la cuenta\n"
        ),
        "{text}"
    );
    // What says nothing isn't kept, and neither is what is repeated.
    w.edit(&id, |t| {
        t.criteria.push(item("  ", false));
        t.tags.push("Pagos".into());
        t.points = Some(0);
        t.links.push(t.links[0].clone());
        t.blocked = None;
        t.note = Some(" ".into());
    });
    assert_eq!(w.card(&id).text, WorkText { points: None, blocked: None, note: None, ..full });
}

#[test]
fn what_is_not_known_stays() {
    let by_hand = "+++\nformato = 1\nnumero = 7\n# lo pidió Lupe\ntitulo = \"A mano\" # corto\ncolor_nuevo = \"rojo\"\nestado = \"en-curso\"\n\n[despues]\nx = 1\n+++\n\nTexto  con   espacios.\n\n## Acceptance criteria\n* [X] Uno\n  que sigue\n+ [ ] Dos\n";
    let (d, me) = with(&[(".ai-orchestra/trabajo/tarjetas/a-mano.md", by_hand)]);
    let w = Work::of(&d, &me);
    let card = w.card("a-mano");
    assert_eq!((card.number, card.text.kind, card.text.about.as_str()), (7, WorkKind::Story, "Texto  con   espacios."));
    assert_eq!(card.text.criteria, [item("Uno que sigue", true), item("Dos", false)]);
    w.go("a-mano", "por-revisar", WorkSpot::Usual);
    let text = file(&d, "a-mano");
    for kept in [
        "# lo pidió Lupe\ntitulo = \"A mano\" # corto\n",
        "color_nuevo = \"rojo\"\n",
        "[despues]\nx = 1\n",
        "\n\nTexto  con   espacios.\n\n## Acceptance criteria\n* [X] Uno\n  que sigue\n+ [ ] Dos\n",
    ] {
        assert!(text.contains(kept), "{kept}\n---\n{text}");
    }
    assert_eq!(w.card("a-mano").text, card.text);
}

#[test]
fn one_that_is_broken_is_said_and_the_others_are_seen() {
    let (d, me) = with(&[
        (".ai-orchestra/trabajo/tarjetas/5-rota.md", "sin encabezado"),
        (".ai-orchestra/trabajo/tarjetas/6-otra.md", "+++\nformato = 1\nnumero = 6\ntipo = \"cosa\"\ntitulo = \"x\"\n+++\n"),
        (".ai-orchestra/trabajo/tarjetas/Con Espacios.md", "+++\nformato = 1\nnumero = 9\ntitulo = \"x\"\n+++\n"),
        (".ai-orchestra/trabajo/epicas/1-rota.md", "+++\nformato = 1\nnumero = \"uno\"\n+++\n"),
    ]);
    let w = Work::of(&d, &me);
    // It doesn't take the number of one that can't be read.
    assert_eq!(w.add("Buena", None), "7-buena");
    let v = w.view();
    assert_eq!(v.cards.len(), 1);
    let said: Vec<String> = v.problems.iter().map(|x| format!("{}: {}", x.path, x.why)).collect();
    assert_eq!(said.len(), 4, "{said:?}");
    assert!(said.iter().any(|x| x.starts_with(".ai-orchestra/trabajo/tarjetas/6-otra.md: No hay un tipo `cosa`")), "{said:?}");
    let found = check(&w.p, &Notebooks::open(w.me.clone(), Some(w.p.root()))).unwrap();
    assert_eq!(found.findings.iter().filter(|f| f.path.contains("/trabajo/")).count(), 4);
    assert!(!found.is_right());
    // A board that can't be read is never written over.
    write_files(
        d.path(),
        &[(".ai-orchestra/trabajo/tablero.toml", "formato = 1\nagente = \"hecho\"\n[[estados]]\nclave = \"hecho\"\nnombre = \"Hecho\"\n")],
    );
    assert_eq!(w.view().problems.len(), 5);
    let new = NewCard { kind: WorkKind::Story, title: "x".into(), state: None, epic: None };
    assert!(add_card(&w.p, &w.me, &new).unwrap_err().to_string().contains("al menos dos estados"));
}

#[test]
fn moving_leaves_it_where_it_was_dropped() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let ids: Vec<String> = ["a", "b", "c", "e"].iter().map(|t| w.add(t, Some("por-hacer"))).collect();
    assert_eq!(w.titles("por-hacer"), "a b c e");
    let before = |i: usize| WorkSpot::Before(ids[i].clone());
    w.go(&ids[3], "por-hacer", before(1));
    assert_eq!(w.titles("por-hacer"), "a e b c");
    w.go(&ids[0], "por-hacer", WorkSpot::After(ids[2].clone()));
    assert_eq!(w.titles("por-hacer"), "e b c a");
    // Only its own file changed.
    assert!(file(&d, &ids[1]).contains("lugar = 2.0"));
    // To the end where work is waiting, first where it is reviewed or finished.
    for state in ["en-curso", "por-revisar", "hecho"] {
        w.go(&ids[1], state, WorkSpot::Usual);
        w.go(&ids[2], state, WorkSpot::Usual);
        assert_eq!(w.titles(state), if state == "en-curso" { "b c" } else { "c b" });
    }
    w.go(&ids[1], "", WorkSpot::Usual);
    assert_eq!((w.titles(""), w.titles("hecho")), ("b".into(), "c".into()));
    // In the same state it only changes its place, not since when it is there.
    let since = w.card(&ids[2]).since;
    std::thread::sleep(std::time::Duration::from_millis(1100));
    w.go(&ids[2], "hecho", WorkSpot::First);
    assert_eq!(w.card(&ids[2]).since, since);
    // As many times as it takes: when there is no room, all of them are placed again.
    let (x, y, z) = (w.add("x", Some("en-curso")), w.add("y", Some("en-curso")), w.add("z", Some("en-curso")));
    for n in 0..60 {
        let (one, title) = if n % 2 == 0 { (&z, "z") } else { (&y, "y") };
        w.go(one, "en-curso", WorkSpot::After(x.clone()));
        assert!(w.titles("en-curso").starts_with(&format!("x {title}")), "{n}: {}", w.titles("en-curso"));
    }
    assert_eq!(w.titles("por-hacer"), "e a");
}

#[test]
fn what_was_done_can_be_undone_unless_something_changed_after() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let (a, b) = (w.add("a", Some("por-hacer")), w.add("b", None));
    let all = || contents(&cards(&d)).into_iter().map(|(k, (bytes, _))| (k, bytes)).collect::<Vec<_>>();
    let start = all();
    let moved = w.go(&a, "hecho", WorkSpot::Usual);
    undo(&moved).unwrap();
    assert_eq!(all(), start);
    let gone = remove_card(&w.p, &w.me, &b).unwrap();
    assert_eq!(w.view().cards.len(), 1);
    undo(&gone).unwrap();
    assert_eq!(all(), start);
    let moved = w.go(&a, "hecho", WorkSpot::Usual);
    w.edit(&a, |t| t.title = "otra".into());
    assert!(undo(&moved).unwrap_err().to_string().contains("cambió después"));
    assert_eq!(w.card(&a).state.as_deref(), Some("hecho"));
}

#[test]
fn two_that_write_at_the_same_time_keep_what_is_theirs() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let id = w.add("a", Some("por-hacer"));
    let seen = w.card(&id).text;
    // While it is open, an agent moves it and somebody changes its title.
    w.agent("1", "En curso").unwrap();
    w.edit(&id, |t| t.title = "por fuera".into());
    let mine = WorkText { about: "mío".into(), ..seen.clone() };
    assert_eq!(edit_card(&w.p, &w.me, &id, &seen, &mine).unwrap().0, WorkEdit::Saved);
    let now = w.card(&id);
    assert_eq!((now.state.as_deref(), now.text.title.as_str(), now.text.about.as_str()), (Some("en-curso"), "por fuera", "mío"));
    // The same thing: nothing is saved, not even the rest.
    let mine = WorkText { title: "mío".into(), tags: vec!["x".into()], ..seen.clone() };
    assert_eq!(edit_card(&w.p, &w.me, &id, &seen, &mine).unwrap().0, WorkEdit::Clash(vec!["title".into()]));
    assert_eq!(w.card(&id), now);
}

#[test]
fn an_agent_gets_as_far_as_the_person_said() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let id = w.add("a", None);
    let card = w.agent("1", "en curso").unwrap();
    assert_eq!((card.state.as_deref(), card.by.as_deref()), (Some("en-curso"), Some("Claude Code")));
    let card = w.agent("#1", "Por revisar").unwrap();
    assert_eq!(w.card(&id).by, card.by);
    let no = w.agent("1", "Hecho").unwrap_err();
    assert_eq!(no, "Un agente llega hasta «Por revisar». A «Hecho» la pasa la persona.");
    assert!(w.agent("1", "Listo").unwrap_err().contains("Puedes usar: \"Por hacer\", \"En curso\", \"Por revisar\"."));
    assert!(w.agent("8", "En curso").is_err());
    // When the person moves it, it is theirs.
    w.go(&id, "hecho", WorkSpot::Usual);
    assert_eq!(w.card(&id).by, None);
    assert!(w.agent("1", "En curso").unwrap_err().contains("La persona ya la pasó"));
    assert_eq!(w.card(&id).state.as_deref(), Some("hecho"));

    // With more states, the two roles stay clear.
    let v = w.view();
    let mut board = v.board.clone();
    board.states.insert(3, WorkState { id: String::new(), name: "Publicando".into(), limit: None });
    save_board(&w.p, &w.me, &board, &v.board_hash).unwrap();
    let other = w.add("b", Some("publicando"));
    assert!(w.agent(&other, "Por revisar").unwrap_err().contains("ya la pasó de «Por revisar»"));
    let third = w.add("c", None);
    assert!(w.agent(&third, "Publicando").unwrap_err().starts_with("Un agente llega hasta «Por revisar». A «Publicando»"));
}

#[test]
fn how_far_it_got_waits_for_whoever_goes_on() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let id = w.add("a", Some("por-hacer"));
    let note = || w.card(&id).text.note;
    let said = "Ya guarda. Falta avisar. Sigue: probar sin conexión.";
    assert_eq!(w.agent_says("En curso", "Ya guarda.\n  Falta avisar.\nSigue: probar sin conexión.\n").unwrap().as_deref(), Some(said));
    assert!(file(&d, &id).contains(&format!("\n\nquedo = \"{said}\"\n")), "{}", file(&d, &id));
    // Another one that starts, or the person when they move it, don't lose it.
    w.agent("1", "En curso").unwrap();
    w.go(&id, "por-hacer", WorkSpot::Usual);
    assert_eq!(note().as_deref(), Some(said));
    for (bad, why) in [(" \n ".to_string(), "Falta decir en qué quedó."), ("x".repeat(1001), "pasa de 1000 letras")] {
        assert!(w.agent_says("En curso", &bad).unwrap_err().contains(why));
    }
    assert_eq!((note().as_deref(), w.card(&id).state.as_deref()), (Some(said), Some("por-hacer")));
    // Once it is ready, what was left is no longer true, unless the agent says something else.
    w.agent("1", "Por revisar").unwrap();
    assert_eq!(note(), None);
    assert_eq!(w.agent_says("Por revisar", "Falta probarla en Mac.").unwrap().as_deref(), Some("Falta probarla en Mac."));
    assert_eq!(w.edit(&id, |t| t.note = None), WorkEdit::Saved);
    assert_eq!(note(), None);
}

#[test]
fn a_proposal_is_not_work_until_it_is_accepted() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    w.add("a", None);
    let epic = add_epic(&w.p, &w.me, "Avisos al cliente").unwrap().0;
    let asked = NewCardProposal {
        title: "Avisar de noche no".into(),
        epic: Some("avisos al cliente".into()),
        criteria: vec!["Espera a las 8.".into()],
        by: "Claude Code".into(),
        why: "Un cliente se quejó.".into(),
        ..NewCardProposal::default()
    };
    let made = propose_card(&w.p, &w.me, &asked).unwrap();
    assert_eq!((made.number, made.text.epic.as_ref()), (2, Some(&epic)));
    for bad in [
        NewCardProposal { by: String::new(), ..asked.clone() },
        NewCardProposal { why: " ".into(), ..asked.clone() },
        NewCardProposal { epic: Some("9".into()), ..asked.clone() },
    ] {
        assert!(propose_card(&w.p, &w.me, &bad).is_err());
    }
    let seen = w.card(&made.id);
    assert_eq!((seen.state, seen.proposal.unwrap().why.as_str()), (None, "Un cliente se quejó."));
    assert!(w.agent("2", "En curso").unwrap_err().contains("nadie ha aceptado"));
    let to = WorkMove { to: Some(WorkTo::State("hecho".into())), epic: None, spot: WorkSpot::Usual };
    assert!(move_card(&w.p, &w.me, &made.id, &to).is_err());
    let library = Notebooks::open(w.me.clone(), None).library();
    assert!(prepare(&w.p, &w.me, &library, "2").is_err());

    let accepted = accept_card(&w.p, &w.me, &made.id).unwrap();
    assert_eq!(w.titles(""), "Avisar de noche no a");
    assert!(!file(&d, &made.id).contains("propuesta"));
    undo(&accepted).unwrap();
    assert!(w.card(&made.id).proposal.is_some());
}

#[test]
fn a_state_that_goes_leaves_its_cards_in_the_one_before() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let (a, b) = (w.add("a", Some("en-curso")), w.add("b", Some("por-hacer")));
    let v = w.view();
    let save = |change: &dyn Fn(&mut WorkBoard)| {
        let v = w.view();
        let mut board = v.board.clone();
        change(&mut board);
        save_board(&w.p, &w.me, &board, &v.board_hash).map_err(|e| e.to_string())
    };
    let gone = save(&|b| drop(b.states.remove(1))).unwrap();
    assert_eq!(w.titles("por-hacer"), "a b");
    undo(&gone).unwrap();
    assert_eq!((w.view().board, w.card(&a).state.as_deref()), (v.board.clone(), Some("en-curso")));
    // Without one before, to the first that there is.
    save(&|b| drop(b.states.remove(0))).unwrap();
    assert_eq!(w.card(&b).state.as_deref(), Some("en-curso"));

    // The two roles always have somebody.
    assert!(save(&|b| drop(b.states.pop())).is_err());
    assert!(save(&|b| b.states.retain(|s| s.id != "por-revisar")).is_err());
    assert!(save(&|b| b.states.swap(1, 2)).is_err());
    assert!(save(&|b| b.reach = "hecho".into()).unwrap_err().contains("anterior al último"));
    assert!(save(&|b| b.states[0].name = "HECHO".into()).unwrap_err().contains("se llaman igual"));
    assert!(save(&|b| b.states[0].name = "  ".into()).is_err());
    // Its name changes and its cards don't. A new one gets its own key.
    save(&|b| {
        b.states[0] = WorkState { name: "  Haciendo ".into(), limit: Some(4), ..b.states[0].clone() };
        b.states.insert(0, WorkState { id: String::new(), name: "Backlog".into(), limit: Some(0) });
        b.reach = "en-curso".into();
        b.options = WorkOptions { points: true, ..b.options };
    })
    .unwrap();
    let v = w.view();
    let states: Vec<_> = v.board.states.iter().map(|s| (s.id.as_str(), s.name.as_str(), s.limit)).collect();
    assert_eq!(
        states,
        [("backlog-2", "Backlog", None), ("en-curso", "Haciendo", Some(4)), ("por-revisar", "Por revisar", None), ("hecho", "Hecho", None)]
    );
    assert!(v.board.options.points && v.board.reach == "en-curso");
    // Someone else changed it in the meantime.
    assert!(save_board(&w.p, &w.me, &v.board, "otra").unwrap_err().to_string().contains("cambiaron por fuera"));
    // In a state that nobody has here, it is seen in the first one and its file says the same.
    let text = file(&d, &a).replace("estado = \"en-curso\"", "estado = \"de-otra\"");
    write_files(d.path(), &[(&format!(".ai-orchestra/trabajo/tarjetas/{a}.md"), &text)]);
    assert_eq!(w.card(&a).state.as_deref(), Some("backlog-2"));
    w.edit(&a, |t| t.about = "x".into());
    assert!(file(&d, &a).contains("estado = \"de-otra\""));
}

#[test]
fn an_epic_that_goes_leaves_its_cards() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let id = w.add("a", Some("por-hacer"));
    let epic = add_epic(&w.p, &w.me, "Cobro en línea").unwrap().0;
    let to = WorkMove { to: None, epic: Some(epic.clone()), spot: WorkSpot::Usual };
    move_card(&w.p, &w.me, &id, &to).unwrap();
    let card = w.card(&id);
    assert_eq!((card.text.epic.as_ref(), card.state.as_deref(), card.place), (Some(&epic), Some("por-hacer"), 1.0));
    let seen = w.view().epics[0].text.clone();
    let after = EpicText { goal: "Que se pueda pagar antes.".into(), tone: "verde".into(), ..seen.clone() };
    assert_eq!(edit_epic(&w.p, &w.me, &epic, &seen, &after).unwrap().0, WorkEdit::Saved);
    assert_eq!(w.view().epics[0].text, after);
    let clash = EpicText { goal: "Otra cosa.".into(), ..seen.clone() };
    assert_eq!(edit_epic(&w.p, &w.me, &epic, &seen, &clash).unwrap().0, WorkEdit::Clash(vec!["goal".into()]));
    let gone = remove_epic(&w.p, &w.me, &epic).unwrap();
    assert!(w.view().epics.is_empty() && w.card(&id).text.epic.is_none());
    undo(&gone).unwrap();
    assert_eq!(w.card(&id).text.epic, Some(epic));
    assert!(remove_epic(&w.p, &w.me, "../../INDICE").is_err() && remove_card(&w.p, &w.me, "../tablero").is_err());
}

#[test]
fn a_sprint_ends_and_what_is_left_goes_where_the_person_says() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    let (a, b, c) = (w.add("a", Some("en-curso")), w.add("b", Some("por-revisar")), w.add("c", None));
    let new = |name: &str, ends: Option<&str>| NewSprint { name: name.into(), goal: "Que se sepa".into(), ends: ends.map(String::from) };
    assert!(start_sprint(&w.p, &w.me, &new("S1", Some("mañana"))).is_err());
    assert!(end_sprint(&w.p, &w.me, false).is_err());
    start_sprint(&w.p, &w.me, &new("Sprint 1", Some("2027-01-08"))).unwrap();
    assert!(start_sprint(&w.p, &w.me, &new("Sprint 2", None)).is_err());
    let open = w.view().sprint.unwrap();
    assert_eq!((open.name.as_str(), open.ends.as_deref(), open.closed), ("Sprint 1", Some("2027-01-08"), None));
    w.go(&b, "hecho", WorkSpot::Usual);
    assert!(w.card(&b).since.unwrap() >= open.started);
    let ended = end_sprint(&w.p, &w.me, true).unwrap();
    assert_eq!((w.titles(""), w.titles("hecho")), ("a c".into(), "b".into()));
    let v = w.view();
    assert!(v.sprint.is_none() && v.past.len() == 1 && v.past[0].closed.is_some());
    undo(&ended).unwrap();
    assert_eq!(w.card(&a).state.as_deref(), Some("en-curso"));
    end_sprint(&w.p, &w.me, false).unwrap();
    assert_eq!((w.card(&a).state.as_deref(), w.card(&c).state), (Some("en-curso"), None));
}

#[test]
fn two_with_the_same_number_are_told_apart() {
    let same = |t: &str| format!("+++\nformato = 1\nnumero = 3\ntitulo = \"{t}\"\n+++\n");
    let (d, me) =
        with(&[(".ai-orchestra/trabajo/tarjetas/3-ana.md", &same("Ana")), (".ai-orchestra/trabajo/tarjetas/3-beto.md", &same("Beto"))]);
    let w = Work::of(&d, &me);
    assert!(w.view().cards.iter().all(|c| c.repeated));
    let said = w.agent("3", "En curso").unwrap_err();
    assert!(said.contains("`3-ana`, `3-beto`"), "{said}");
    w.agent("3-ana", "En curso").unwrap();
    let found = check(&w.p, &Notebooks::open(w.me.clone(), Some(w.p.root()))).unwrap();
    assert!(found.findings.iter().any(|f| f.message == "Hay más de una tarjeta 3."), "{found:?}");
    let (id, done) = renumber_card(&w.p, &w.me, "3-beto").unwrap();
    assert_eq!(id, "4-beto");
    assert!(w.view().cards.iter().all(|c| !c.repeated));
    undo(&done).unwrap();
    assert_eq!(w.card("3-beto").number, 3);
}

#[test]
fn the_prompt_says_everything_that_is_needed() {
    let sha = |c: char| c.to_string().repeat(40);
    let who = "Ana <ana@example.com> 1798000000 -0800";
    let log = format!(
        "{} {} {who}\tcommit (initial): Inicio\n{} {} {who}\tcommit: Evita guardar dos vecs\n{} {} {who}\tcommit (amend): Evita guardar dos veces\n{} {} {who}\tcheckout: moving from main to x\n",
        sha('0'),
        sha('a'),
        sha('a'),
        sha('b'),
        sha('b'),
        sha('c'),
        sha('c'),
        sha('c'),
    );
    let (d, me) = with(&[
        (".specify/x", ""),
        ("specs/002-avisos/spec.md", "# Feature Specification: Avisos de entrega\n\nTexto.\n"),
        ("specs/002-avisos/plan.md", "# Plan\n\nTexto.\n"),
        ("specs/002-avisos/tasks.md", "## Phase 1: Todo\n\n- [x] T001 Uno\n- [ ] T002 Dos\n- [ ] T003 Tres\n"),
        (".ai-orchestra/cuaderno/prompts/avisar.md", "+++\nformato = 1\ntitulo = \"Avisar\"\n+++\n\nAvisa.\n"),
        (".git/logs/HEAD", &log),
    ]);
    let w = Work::of(&d, &me);
    add_tdd_change(&w.p, &w.me, &NewTddChange { kind: ChangeKind::Bug, text: "Los acentos salen mal\nen el correo".into() }).unwrap();
    let all = targets(&w.p, &w.me).unwrap();
    let said: Vec<String> = all.iter().map(|t| format!("{:?} {} «{}» {:?}", t.kind, t.to, t.title, t.tasks)).collect();
    assert_eq!(
        said,
        [
            "Prompt avisar «Avisar» None",
            "Spec specs/002-avisos «002 Avisos de entrega» Some((1, 3))",
            "Tdd 1 «Los acentos salen mal» None",
            "Commit ccccccc «Evita guardar dos veces» None",
            "Commit aaaaaaa «Inicio» None",
        ]
    );

    let library = Notebooks::open(w.me.clone(), None).library();
    let text = |which: &str| {
        let made = prepare(&w.p, &w.me, &library, which).unwrap();
        let text = made.preview.text.clone().unwrap_or_else(|| panic!("{:?}", made.preview));
        // Saved in the notebook it is the same, letter by letter.
        let personal = tempdir().unwrap();
        let notebooks = Notebooks::open(personal.path().into(), None);
        let name = notebooks.create_prompt(Origin::Personal, &made.title, None, &made.body).unwrap();
        let saved = std::fs::read_to_string(personal.path().join(format!("prompts/{name}.md"))).unwrap();
        assert_eq!(Prompt::parse(&saved).unwrap().assemble(&library).unwrap().text, text);
        text
    };
    let id = w.add("Avisar", Some("por-hacer"));
    assert_eq!(
        text("1"),
        "<tarea>\nAvisar\n</tarea>\n\n<al-terminar>\nDeja la tarjeta 1 en «Por revisar»:\n\n    ai-orchestra work 1 --to \"Por revisar\" --author \"tu nombre\"\n\nA «Hecho» la paso yo.\n\nSi no la terminas, di qué está hecho, qué falta y el paso siguiente:\n\n    ai-orchestra work 1 --to \"En curso\" --author \"tu nombre\" --note \"…\"\n</al-terminar>\n"
    );
    let epic = add_epic(&w.p, &w.me, "Avisos `al` cliente").unwrap().0;
    let seen = w.view().epics[0].text.clone();
    edit_epic(&w.p, &w.me, &epic, &seen, &EpicText { goal: "Que nadie llame.".into(), ..seen.clone() }).unwrap();
    let link = |kind, to: &str| WorkLink { kind, to: to.into() };
    w.edit(&id, |t| {
        t.kind = WorkKind::Bug;
        t.epic = Some(epic);
        t.about = "No llega.\n\ncontraseña: Taller2026".into();
        t.blocked = Some("Falta la cuenta.".into());
        t.note = Some("Ya sale el texto. Sigue: mandarlo.".into());
        t.criteria = vec![item("Llega una vez.", true)];
        t.tasks = vec![item("Hecha", true), item("Escribir el texto", false)];
        t.links = vec![
            link(WorkLinkKind::Prompt, "avisar"),
            link(WorkLinkKind::Spec, "specs/002-avisos"),
            link(WorkLinkKind::Mockup, "no/esta.html"),
            link(WorkLinkKind::Tdd, "1"),
            link(WorkLinkKind::Commit, "ccccccc"),
            link(WorkLinkKind::Commit, "1234567"),
        ];
    });
    let made = text(&id);
    assert_eq!(
        made.split("\n\n<al-terminar>").next().unwrap(),
        "<tarea>\nCorrige esta falla: Avisar\n\nNo llega.\n\n[oculto: parece un secreto]\n</tarea>\n\n\
<contexto titulo=\"Épica: Avisos 'al' cliente\">\nQue nadie llame.\n</contexto>\n\n\
<contexto titulo=\"Está bloqueada\">\nFalta la cuenta.\n\nSi eso sigue así, dímelo antes de empezar.\n</contexto>\n\n\
<contexto titulo=\"En qué quedó\">\nYa sale el texto. Sigue: mandarlo.\n\nLo anotó un agente. Compruébalo en los archivos antes de seguir.\n</contexto>\n\n\
<contexto titulo=\"Lee antes\">\n- Prompt: `.ai-orchestra/cuaderno/prompts/avisar.md`\n- Spec: `specs/002-avisos`. Van 1 de 3 tareas.\n- Mockup: `no/esta.html` (ya no está)\n- Cambio 1 de TDD: Los acentos salen mal. En qué va: `ai-orchestra tdd 1`\n- Commit: `ccccccc`, Evita guardar dos veces\n- Commit: `1234567`\n</contexto>\n\n\
<instrucciones titulo=\"Tareas que faltan\">\n- Escribir el texto\n</instrucciones>\n\n\
<terminado-cuando>\n- Llega una vez.\n</terminado-cuando>"
    );
    // One that is finished has nowhere to be left.
    w.go(&id, "hecho", WorkSpot::Usual);
    assert!(!text("1").contains("al-terminar"));
}

#[test]
fn another_worktree_shares_the_work_of_its_project() {
    let (d, me) = with(&[]);
    let main = d.path().canonicalize().unwrap();
    let other = tempdir().unwrap();
    let place = main.join(".git/worktrees/otra");
    write_files(&main, &[(".git/worktrees/otra/gitdir", &format!("{}/.git\n", other.path().canonicalize().unwrap().display()))]);
    write_files(other.path(), &[(".git", &format!("gitdir: {}\n", place.display())), (".ai-orchestra/INDICE.md", "# Índice\n")]);
    let w = Work::of(&d, &me);
    let id = w.add("a", Some("por-hacer"));
    let there = Work { p: Project::open(other.path()).unwrap(), me: me.path().into() };
    there.agent("1", "En curso").unwrap();
    assert_eq!(w.card(&id).by.as_deref(), Some("Claude Code"));
    assert!(!other.path().join(".ai-orchestra/trabajo").exists());
}

#[test]
fn without_where_to_keep_them_they_wait_in_the_personal_folder() {
    let d = temp_project(&[("a.txt", "x")]);
    let me = tempdir().unwrap();
    let w = Work::of(&d, &me);
    let id = w.add("a", Some("por-hacer"));
    assert!(!w.view().travels && !d.path().join(".ai-orchestra").exists());
    write_files(d.path(), &[(".ai-orchestra/INDICE.md", "# Índice\n")]);
    app_core::bring_home(&w.p, me.path());
    let v = w.view();
    assert!(v.travels && v.cards.len() == 1);
    assert!(file(&d, &id).contains("por-hacer"));
    // Once, and nothing is deleted.
    app_core::bring_home(&w.p, me.path());
    let left: Vec<_> =
        std::fs::read_dir(me.path().join("trabajo")).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
    assert!(left.len() == 1 && left[0].ends_with(".mudado"), "{left:?}");
}

#[test]
fn what_waits_is_what_is_proposed_and_what_is_to_be_reviewed() {
    let (d, me) = with(&[]);
    let w = Work::of(&d, &me);
    assert_eq!(app_core::Pending::of(&w.p, &w.me).work, 0);
    w.add("a", Some("por-revisar"));
    w.add("b", Some("en-curso"));
    let new = NewCardProposal { title: "c".into(), by: "x".into(), why: "y".into(), ..NewCardProposal::default() };
    propose_card(&w.p, &w.me, &new).unwrap();
    assert_eq!(app_core::Pending::of(&w.p, &w.me).work, 2);
}

#[test]
fn many_cards_open_soon() {
    let (d, me) = with(&[]);
    for n in 1..=500 {
        let text = format!(
            "+++\nformato = 1\nnumero = {n}\ntitulo = \"Tarjeta {n}\"\nestado = \"por-hacer\"\nlugar = {n}\n+++\n\nTexto.\n\n## Criterios de aceptación\n\n- [ ] Uno\n"
        );
        write_files(d.path(), &[(&format!(".ai-orchestra/trabajo/tarjetas/{n}-tarjeta.md"), &text)]);
    }
    let w = Work::of(&d, &me);
    let start = std::time::Instant::now();
    assert_eq!(w.view().cards.len(), 500);
    let took = start.elapsed();
    // Without optimizing, and with other tests running at the same time.
    assert!(took.as_millis() < 2000, "{took:?}");
}
