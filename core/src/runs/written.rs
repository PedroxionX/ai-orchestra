//! A run as a document. The app never reads it: changing it by hand changes nothing.

use super::{Run, RunResult, clock};
use crate::language::{Language, write_in};
use crate::project::Project;

pub(super) fn document(p: &Project, r: &Run) -> String {
    let l = p.language();
    let place = if r.folder.is_empty() { p.name() } else { r.folder.clone() };
    let mut text = write_in!(l, "# Pruebas de {}\n\n", "# Tests of {}\n\n", place);
    text += &format!("{}. {}\n\n", clock(r.at), summary(r, l));
    let mut note = |spanish: &str, english: &str, value: &str| text += &format!("- {} {value}\n", l.of(spanish, english));
    if let Some(c) = &r.command {
        note("Se prueba con:", "Tested with:", &format!("`{c}`"));
    }
    if let Some(v) = &r.revision {
        note("Versión del código:", "Version of the code:", v);
    }
    let changed = r.changed.as_ref().map(|c| c.iter().map(|f| format!("`{f}`")).collect::<Vec<_>>().join(", "));
    note(
        "Cambió desde la corrida anterior:",
        "Changed since the run before:",
        &match changed {
            None => l.of("es la primera", "this is the first one").into(),
            Some(c) if c.is_empty() => l.of("nada", "nothing").into(),
            Some(c) => c,
        },
    );
    if r.left_out > 0 {
        note("No se corrieron, porque se pidió solo una parte:", "Not run, because only some were asked for:", &r.left_out.to_string());
    }
    if r.cut {
        note("Ojo:", "Note:", l.of("el reporte está incompleto.", "the report isn't complete."));
    }

    if r.failed() > 0 {
        text += l.of("\n## Fallan\n", "\n## They fail\n");
        for (file, t) in r.files.iter().flat_map(|f| f.failed.iter().map(move |t| (f, t))) {
            text += &format!("\n### {}\n\n", t.name.replace('\n', " "));
            if let Some(path) = &file.path {
                text += &format!("`{path}{}`\n\n", t.line.map(|n| format!(":{n}")).unwrap_or_default());
            }
            text += &fenced(if t.detail.is_empty() { &t.message } else { &t.detail });
        }
    }
    if !r.broken.is_empty() {
        text += l.of("\n## No se pudo compilar o cargar\n", "\n## Couldn't be compiled or loaded\n");
        for b in &r.broken {
            let line = b.line.map(|n| format!(":{n}")).unwrap_or_default();
            text += &if b.file.is_empty() { "\n".into() } else { format!("\n`{}{line}`\n\n", b.file) };
            text += &fenced(&b.message);
        }
    }
    if let Some(all) = &r.unread {
        text += l.of("\n## Lo que escribió la herramienta\n\n", "\n## What the tool wrote\n\n");
        text += &fenced(all);
    }
    text
}

fn summary(r: &Run, l: Language) -> String {
    let (failed, passed, skipped) = (r.failed(), r.passed(), r.skipped());
    let mut said = match r.result() {
        RunResult::NotCompiled => {
            return l.of("No compiló o no se pudo cargar: no se corrió ninguna prueba.", "It didn't compile or load: no test ran.").into();
        }
        RunResult::Unclear if r.unread.is_some() => {
            return l.of("No se entendió lo que escribió la herramienta.", "What the tool wrote couldn't be understood.").into();
        }
        _ if failed > 0 => {
            let all = failed + passed;
            write_in!(l, "Fallan {} de {}.", "{} of {} fail.", failed, all)
        }
        _ => write_in!(l, "Pasan {}.", "{} pass.", passed),
    };
    if skipped > 0 {
        said += &write_in!(l, " Se saltaron {}.", " Skipped: {}.", skipped);
    }
    said
}

/// Nothing that a tool wrote can close it.
fn fenced(text: &str) -> String {
    let longest = text.split(|c| c != '`').map(str::len).max().unwrap_or(0);
    let fence = "`".repeat(longest.max(2) + 1);
    format!("{fence}text\n{}\n{fence}\n", text.trim_end())
}
