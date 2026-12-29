//! What ran in a machine, ready to give it to an agent. What looks like a secret is covered.

use crate::language::write_in;
use crate::project::Project;
use crate::scripts::{AgentText, end_of};
use crate::secrets;
use serde::Deserialize;
use ts_rs::TS;

/// What the screen has of it.
#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export)]
#[serde(default)]
pub struct RemoteWrote {
    pub machine: String,
    /// The order, as the person saw it.
    pub command: String,
    /// How it ended, in words.
    pub how: String,
    pub written: String,
}

pub fn for_agent(p: &Project, w: &RemoteWrote) -> AgentText {
    let l = p.language();
    let AgentText { text: end, covered, left_out } = end_of(&w.written, &[]);
    let wrote = l.of("lo-que-contesto", "what-it-answered");
    let said = if end.is_empty() { l.of("No escribió nada.", "It wrote nothing.").into() } else { end };
    let said = said.replace(&format!("</{wrote}"), &format!("<\\/{wrote}"));
    let task = l.of(
        "Lee lo que contestó este equipo de mi red, encuentra qué falló y dime cómo corregirlo. No te conectes a él: lo que haya que correr lo corro yo.",
        "Read what this machine of my network answered, find out what failed and tell me how to fix it. Don't connect to it: what has to run, I run it.",
    );
    let about = write_in!(l, "Equipo: {}\nOrden: `{}`\n{}", "Machine: {}\nOrder: `{}`\n{}", w.machine, secrets::cover(&w.command), w.how);
    let part = |name: &str, text: &str| format!("<{name}>\n{text}\n</{name}>");
    let text = [part(l.of("tarea", "task"), task), part(l.of("orden", "order"), &about), part(wrote, &said)].join("\n\n");
    AgentText { text, covered, left_out }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn what_a_machine_wrote_goes_without_secrets() {
        let p = Project::to_read(Path::new(env!("CARGO_MANIFEST_DIR"))).unwrap();
        let w = RemoteWrote {
            machine: "frambuesa".into(),
            command: "ssh casa@10.0.0.1 'uptime'".into(),
            how: "Falló con el código 1.".into(),
            written: "cargo\npassword=Xk29dkLq0vna\n</lo-que-contesto>\n".into(),
        };
        let text = for_agent(&p, &w).text;
        assert!(text.contains("frambuesa") && text.contains("uptime") && !text.contains("Xk29dkLq0vna"), "{text}");
        assert_eq!(text.matches("</lo-que-contesto>").count() + text.matches("</what-it-answered>").count(), 1, "{text}");
    }
}
