//! A network, for an agent or a person: what was written down and what this computer knows of it. It never connects.

use super::tests::here;
use super::{Answer, Args, Failure, personal_folder};
use app_core::Project;
use app_core::network::{self, NetworkView, Wanted};
use app_core::personal::Personal;
use serde_json::json;
use std::path::PathBuf;

fn seen(args: &Args) -> Result<(Project, NetworkView), Failure> {
    let (project, _) = here(args)?;
    if !network::is_network(project.root()) {
        return Err(Failure::Other("This project isn't a network. A person starts one in the window, in the first screen: «Red».".into()));
    }
    let personal = Personal::open(personal_folder()?);
    let others: Vec<PathBuf> = personal.recent().into_iter().map(|r| r.path.into()).collect();
    let view = network::view(&project, personal.folder(), &others)?;
    Ok((project, view))
}

pub fn show(args: &Args) -> Result<Answer, Failure> {
    let (_, view) = seen(args)?;
    let text = network::written(&view)
        + "\nIt doesn't connect to any machine: only a person does it, in the window. To propose a change, write the whole file in\n`.ai-orchestra/borradores/red.toml` and run:\n  ai-orchestra propose .ai-orchestra/borradores/red.toml --author \"your name\" --reason \"why\"\n";
    Ok(Answer { text, ok: view.issues.iter().all(|i| !i.written), data: json!(view) })
}

/// Leaves something for the person to run in a machine. Nothing runs from here, and never by itself.
pub fn want(args: &Args, script: Option<&str>) -> Result<Answer, Failure> {
    let how = "ai-orchestra run script --on machine --author \"your name\" --reason \"why\"`, or `ai-orchestra network --restart service --on machine …";
    let (Some(by), Some(why), false) = (args.author.clone(), args.reason.clone(), args.on.is_empty()) else {
        return Err(Failure::Usage(format!("It needs the machine, who asks and why: `{how}`.")));
    };
    let (project, view) = seen(args)?;
    let new =
        Wanted { by, why, machines: args.on.clone(), script: script.map(Into::into), restart: args.restart.clone(), ..Wanted::default() };
    let id = network::want(&project, &personal_folder()?, &view.network, new)?;
    Ok(Answer {
        text: "It waits for the person, who sees it whole in the window and accepts it or not. Nothing ran. How it ended will be in\n`ai-orchestra network`.\n".into(),
        data: json!({ "id": id, "ran": false }),
        ok: true,
    })
}
