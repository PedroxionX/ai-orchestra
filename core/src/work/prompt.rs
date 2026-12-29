//! A card as a prompt: what it asks for, what has to be read before and how it is left when it is done. The window and the
//! terminal both use this, so they give the same text.

use super::store::Shelf;
use super::{WorkBoard, WorkItem, WorkKind, WorkLink, WorkLinkKind, WorkTarget, change, targets};
use crate::language::{Language, say, write_in};
use crate::model::Error;
use crate::notebook::Library;
use crate::project::Project;
use crate::secrets;
use crate::specs::{PreparedStep, own_piece, with_pieces};
use std::path::Path;

/// `which` is its number or its file.
pub fn prepare(p: &Project, personal: &Path, library: &Library, which: &str) -> Result<PreparedStep, Error> {
    let shelf = Shelf::of(p, personal);
    let v = super::view(p, personal)?;
    let card = change::one(&v.cards, which)?;
    if card.proposal.is_some() {
        return Err(Error::Work(say!(
            "Primero hay que aceptar la {}: nadie ha dicho que se haga.",
            "Card {} has to be accepted first: nobody has said that it will be done.",
            card.number
        )));
    }
    let (l, t) = (shelf.language, &card.text);
    let title = match t.kind {
        WorkKind::Bug => write_in!(l, "Corrige esta falla: {}", "Fix this bug: {}", t.title),
        _ => t.title.clone(),
    };
    let mut pieces: Vec<String> = vec![];
    let mut add = |purpose: &str, title: &str, text: String| pieces.push(own_piece(purpose, title, &text));
    if let Some(e) = t.epic.as_ref().and_then(|id| v.epics.iter().find(|e| e.id == *id)).filter(|e| !e.text.goal.is_empty()) {
        add("contexto", &write_in!(l, "Épica: {}", "Epic: {}", e.text.title), e.text.goal.clone());
    }
    if let Some(why) = &t.blocked {
        let none = l.of("No se anotó por qué.", "Nobody wrote why.");
        let ask = l.of("Si eso sigue así, dímelo antes de empezar.", "If that is still the case, tell me before you start.");
        add("contexto", l.of("Está bloqueada", "It is blocked"), format!("{}\n\n{ask}", if why.is_empty() { none } else { why }));
    }
    if let Some(note) = &t.note {
        let check = l.of(
            "Lo anotó un agente. Compruébalo en los archivos antes de seguir.",
            "An agent wrote this. Check it in the files before you go on.",
        );
        add("contexto", l.of("En qué quedó", "How far it got"), format!("{note}\n\n{check}"));
    }
    if !t.links.is_empty() {
        let known = targets(p, personal)?;
        let lines: Vec<String> = t.links.iter().map(|x| format!("- {}", linked(x, &known, l))).collect();
        add("contexto", l.of("Lee antes", "Read first"), lines.join("\n"));
    }
    let left: Vec<&WorkItem> = t.tasks.iter().filter(|i| !i.done).collect();
    if !left.is_empty() {
        add("instrucciones", l.of("Tareas que faltan", "Tasks that are left"), listed(&left));
    }
    if !t.criteria.is_empty() {
        add("terminado-cuando", "", listed(&t.criteria.iter().collect::<Vec<_>>()));
    }
    if card.state.as_deref() != Some(v.board.done()) {
        add("al-terminar", "", at_the_end(card.number, card.repeated.then_some(&card.id), &v.board, l));
    }
    let own = pieces.len();
    let start = if t.about.is_empty() { title } else { format!("{title}\n\n{}", t.about) };
    // What a person wrote may have a password in it, and this goes to an agent.
    let parts = [vec![start], pieces].concat().iter().map(|x| secrets::cover(x)).collect();
    let (body, preview) = with_pieces(None, parts, own, &[], library)?;
    Ok(PreparedStep { title: t.title.clone(), command: None, body, preview })
}

fn listed(items: &[&WorkItem]) -> String {
    items.iter().map(|i| format!("- {}", i.text)).collect::<Vec<_>>().join("\n")
}

fn linked(x: &WorkLink, known: &[WorkTarget], l: Language) -> String {
    let target = known.iter().find(|t| t.kind == x.kind && t.to == x.to);
    let title = target.map(|t| t.title.as_str()).unwrap_or_default();
    let path = target.and_then(|t| t.path.as_deref()).unwrap_or(&x.to);
    let gone = if target.is_some() { "" } else { l.of(" (ya no está)", " (it is no longer there)") };
    match x.kind {
        WorkLinkKind::Prompt => write_in!(l, "Prompt: `{path}`{gone}", "Prompt: `{path}`{gone}"),
        WorkLinkKind::Spec => match target.and_then(|t| t.tasks) {
            Some((done, all)) => {
                write_in!(l, "Spec: `{path}`. Van {done} de {all} tareas.", "Spec: `{path}`. {done} of {all} tasks are done.")
            }
            None => write_in!(l, "Spec: `{path}`{gone}", "Spec: `{path}`{gone}"),
        },
        WorkLinkKind::Mockup => write_in!(l, "Mockup: `{path}`{gone}", "Mockup: `{path}`{gone}"),
        WorkLinkKind::Tdd if target.is_some() => write_in!(
            l,
            "Cambio {} de TDD: {title}. En qué va: `ai-orchestra tdd {}`",
            "TDD change {}: {title}. How far it is: `ai-orchestra tdd {}`",
            x.to,
            x.to
        ),
        WorkLinkKind::Tdd => write_in!(l, "Cambio {} de TDD{gone}", "TDD change {}{gone}", x.to),
        // It may be from another computer.
        WorkLinkKind::Commit if title.is_empty() => format!("Commit: `{}`", x.to),
        WorkLinkKind::Commit => format!("Commit: `{}`, {title}", x.to),
    }
}

fn at_the_end(number: u32, id: Option<&String>, board: &WorkBoard, l: Language) -> String {
    let (reach, done) = (board.name(&board.reach), board.name(board.done()));
    let which = id.cloned().unwrap_or_else(|| number.to_string());
    let order = |state: &str| {
        let name = board.name(state);
        // In a terminal, a name with symbols would need more care than its key.
        let plain = name.chars().all(|c| c.is_alphanumeric() || c == ' ');
        let to = if plain { format!("\"{name}\"") } else { state.into() };
        write_in!(
            l,
            "ai-orchestra work {which} --to {to} --author \"tu nombre\"",
            "ai-orchestra work {which} --to {to} --author \"your name\""
        )
    };
    let ready = write_in!(
        l,
        "Deja la tarjeta {number} en «{reach}»:\n\n    {}\n\nA «{done}» la paso yo.",
        "Leave card {number} in \"{reach}\":\n\n    {}\n\nI move it to \"{done}\" myself.",
        order(&board.reach)
    );
    // The state before that one, for what is left halfway.
    let Some(before) = board.position(&board.reach).and_then(|at| board.states[..at].last()) else { return ready };
    let halfway = write_in!(
        l,
        "Si no la terminas, di qué está hecho, qué falta y el paso siguiente:\n\n    {} --note \"…\"",
        "If you don't finish it, say what is done, what is left and the next step:\n\n    {} --note \"…\"",
        order(&before.id)
    );
    format!("{ready}\n\n{halfway}")
}
