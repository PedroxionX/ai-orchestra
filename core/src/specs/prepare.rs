//! The next step as a prompt: the command of Spec Kit goes first, and then what the agent needs to know.
//! The window and the terminal both use this, so they give the same text.

use super::{DocumentState, SETTINGS, Spec, SpecKit, SpecRole, SpecStep, SpecsView, at, view};
use crate::language::{Language, say, write_in};
use crate::model::Error;
use crate::notebook::{Diagnostic, Library, Preview, is_name, preview};
use crate::paths;
use crate::project::Project;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// How a group of agents writes a command.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Form {
    /// What goes before the name of the step: `/speckit-`.
    #[serde(rename = "empieza")]
    start: String,
    /// What Spec Kit calls each agent, and its name.
    #[serde(rename = "agentes")]
    agents: Vec<(String, String)>,
}

impl Form {
    fn is_of(&self, agent: &str) -> bool {
        self.agents.iter().any(|(id, _)| id == agent)
    }
}

/// A step that a person can choose instead of the next one.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct StepChoice {
    pub step: SpecStep,
    pub name: String,
    pub about: String,
    /// It works on a spec that already exists.
    pub of_spec: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct CommandForm {
    pub start: String,
    pub agents: Vec<String>,
}

/// What a person chose.
#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
pub struct StepRequest {
    /// The folder prepared with Spec Kit.
    pub kit: String,
    /// The folder of the spec. `None` for a new one, or for what is of the whole project.
    pub spec: Option<String>,
    pub step: SpecStep,
    /// What they want, in their words.
    pub ask: String,
    pub pieces: Vec<String>,
    /// How the command starts, or the agent it is for. `None` for the one that the project uses.
    pub agent: Option<String>,
}

/// A prompt that isn't saved anywhere yet.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct PreparedStep {
    pub title: String,
    /// `None` if Spec Kit has none for it.
    pub command: Option<String>,
    pub body: String,
    pub preview: Preview,
}

impl SpecStep {
    const ALL: [SpecStep; 8] = [
        SpecStep::Constitution,
        SpecStep::Specify,
        SpecStep::Clarify,
        SpecStep::Plan,
        SpecStep::Tasks,
        SpecStep::Analyze,
        SpecStep::Implement,
        SpecStep::Converge,
    ];

    /// As its command is called.
    pub fn id(self) -> &'static str {
        match self {
            SpecStep::Constitution => "constitution",
            SpecStep::Specify => "specify",
            SpecStep::Clarify => "clarify",
            SpecStep::Plan => "plan",
            SpecStep::Tasks => "tasks",
            SpecStep::Analyze => "analyze",
            SpecStep::Implement => "implement",
            SpecStep::Converge => "converge",
        }
    }

    pub fn parse(id: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.id() == id)
    }

    pub(super) fn name(self, l: Language) -> &'static str {
        match self {
            SpecStep::Constitution => l.of("Llenar la constitución", "Fill in the constitution"),
            SpecStep::Specify => l.of("Escribir la spec", "Write the spec"),
            SpecStep::Clarify => l.of("Aclarar las dudas", "Clear up the doubts"),
            SpecStep::Plan => l.of("Hacer el plan", "Make the plan"),
            SpecStep::Tasks => l.of("Dividir en tareas", "Split it into tasks"),
            SpecStep::Analyze => l.of("Revisar que todo cuadre", "Review that it all fits"),
            SpecStep::Implement => l.of("Seguir con las tareas", "Go on with the tasks"),
            SpecStep::Converge => l.of("Comprobar contra el código", "Check it against the code"),
        }
    }

    fn about(self) -> String {
        match self {
            SpecStep::Constitution => say!("Los principios que toda spec debe cumplir.", "The principles that every spec must follow."),
            SpecStep::Specify => {
                say!(
                    "Qué se quiere y para quién, sin decir cómo se programa.",
                    "What is wanted and for whom, without saying how to code it."
                )
            }
            SpecStep::Clarify => {
                say!("El agente pregunta y escribe tus respuestas en la spec.", "The agent asks and writes your answers in the spec.")
            }
            SpecStep::Plan => {
                say!("Cómo se va a construir, revisado contra la constitución.", "How to build it, checked against the constitution.")
            }
            SpecStep::Tasks => say!("Convierte el plan en una lista ordenada.", "Turns the plan into an ordered list."),
            SpecStep::Analyze => {
                say!("Compara spec, plan y tareas. No cambia nada.", "Compares the spec, the plan and the tasks. It changes nothing.")
            }
            SpecStep::Implement => {
                say!("El agente programa y marca cada tarea al terminarla.", "The agent codes and checks off each task when it's done.")
            }
            SpecStep::Converge => say!(
                "Busca lo que la spec pide y el código no hace. Si falta algo, lo agrega a las tareas.",
                "Looks for what the spec asks and the code doesn't do. If something is missing, it adds it to the tasks."
            ),
        }
    }

    fn of_spec(self) -> bool {
        !matches!(self, SpecStep::Constitution | SpecStep::Specify)
    }
}

pub(super) fn choices() -> Vec<StepChoice> {
    let choice =
        |s: SpecStep| StepChoice { step: s, name: s.name(crate::language::spoken()).into(), about: s.about(), of_spec: s.of_spec() };
    SpecStep::ALL.into_iter().map(choice).collect()
}

pub(super) fn forms() -> Vec<CommandForm> {
    SETTINGS
        .forms
        .iter()
        .map(|f| CommandForm { start: f.start.clone(), agents: f.agents.iter().map(|(_, name)| name.clone()).collect() })
        .collect()
}

/// How the agent of this project writes the commands. Spec Kit keeps which one it is, and the sign that it uses to separate them.
pub(super) fn form_of(p: &Project, kit: &str) -> Option<String> {
    let file = p.read(&at(&at(kit, &SETTINGS.folder), &SETTINGS.agent)).ok()?;
    let data: serde_json::Value = serde_json::from_str(&file.text).ok()?;
    let agent = SETTINGS.agent_key.iter().find_map(|k| data.get(k)?.as_str())?.trim();
    let mut start = SETTINGS.forms.iter().find(|f| f.is_of(agent))?.start.clone();
    let sign = data.get(&SETTINGS.agent_settings).and_then(|s| s.get(agent)?.get(&SETTINGS.separator_key)?.as_str());
    if let Some(sign) = sign.filter(|s| ["-", "."].contains(s)) {
        start.pop();
        start += sign;
    }
    Some(start)
}

pub fn prepare(p: &Project, library: &Library, asked: &StepRequest) -> Result<PreparedStep, Error> {
    let SpecsView { kits, .. } = view(p);
    let kit = kits.iter().find(|k| k.folder == asked.kit).ok_or_else(|| Error::Unavailable(asked.kit.clone()))?;
    let spec = match asked.spec.as_ref().filter(|_| asked.step != SpecStep::Constitution) {
        Some(folder) => Some(kit.specs.iter().find(|s| s.folder == *folder).ok_or_else(|| Error::Unavailable(folder.clone()))?),
        None => None,
    };
    if asked.step.of_spec() && spec.is_none() {
        return Err(Error::Step(say!("Ese paso necesita una spec.", "That step needs a spec.")));
    }
    let written = |s: &&Spec| s.documents.iter().any(|d| d.role == Some(SpecRole::Spec) && d.state == DocumentState::Written);
    if asked.step == SpecStep::Specify && spec.as_ref().is_some_and(written) {
        return Err(Error::Step(say!("Esa spec ya está escrita.", "That spec is already written.")));
    }
    let start = match &asked.agent {
        Some(a) => SETTINGS.forms.iter().find(|f| f.start == *a || f.is_of(a)).map(|f| f.start.clone()),
        None => kit.form.clone(),
    };
    let start = start.ok_or_else(|| match &asked.agent {
        Some(a) => Error::Step(say!("No sé cómo escribe los comandos `{a}`.", "How `{a}` writes the commands isn't known.")),
        None => Error::Step(say!(
            "No se sabe con qué agente se usa Spec Kit aquí. Escoge cómo escribe los comandos.",
            "Which agent uses Spec Kit here isn't known. Say it with `--agent claude`."
        )),
    })?;
    let command = format!("{start}{}", asked.step.id());

    let l = p.language();
    let ask = asked.ask.trim();
    let parts = [where_to_work(kit, spec, asked.step, l), ask.into()].into_iter().filter(|t| !t.is_empty()).collect();
    let (body, mut preview) = with_pieces(Some(&command), parts, 0, &asked.pieces, library)?;
    if asked.step == SpecStep::Specify && ask.is_empty() {
        stop(&mut preview, say!("Falta decir qué quieres construir.", "What you want to build is missing."), String::new());
    }

    let about = spec.map_or_else(|| shortened(ask), |s| s.name.clone());
    let name = asked.step.name(l);
    let title = if about.is_empty() { name.into() } else { format!("{name}: {about}") };
    Ok(PreparedStep { title, command: Some(command), body, preview })
}

/// What goes first and then the pieces, with how it would be copied. `own` says how many blocks the first parts already have.
pub(crate) fn with_pieces(
    command: Option<&str>,
    mut parts: Vec<String>,
    own: usize,
    names: &[String],
    library: &Library,
) -> Result<(String, Preview), Error> {
    if let Some(bad) = names.iter().find(|n| !is_name(n)) {
        return Err(Error::BadName(bad.clone()));
    }
    let mut pieces: Vec<&String> = vec![];
    for name in names {
        if !pieces.contains(&name) {
            pieces.push(name);
            // One that is broken or missing stays, so the preview explains it.
            parts.push(library.new_block(name).map_or_else(|| format!("```pieza {name}\n```"), |b| b.raw));
        }
    }
    let body = parts.join("\n\n");
    let mut preview = preview(command, &body, library);
    // Something before them was never closed.
    if preview.blocks.len() < own + pieces.len() && preview.errors.is_empty() {
        stop(
            &mut preview,
            say!(
                "Tu texto deja abierto un bloque de código y se traga las piezas.",
                "Your text leaves a code block open and it swallows the pieces."
            ),
            say!("Ciérralo con otro renglón de tres acentos graves.", "Close it with another line of three backticks."),
        );
    }
    Ok((body, preview))
}

/// Nothing can be copied until it is fixed.
fn stop(preview: &mut Preview, message: String, fix: String) {
    (preview.text, preview.plain) = (None, None);
    preview.errors.push(Diagnostic::error(1, message, fix));
}

/// Which spec it is about. Spec Kit works on the active one unless it is told another, and its paths start at its own folder.
fn where_to_work(kit: &SpecKit, spec: Option<&Spec>, step: SpecStep, l: Language) -> String {
    let mut said: Vec<String> = Some(folder_of_kit(kit, l)).into_iter().filter(|t| !t.is_empty()).collect();
    if let Some(spec) = spec {
        let path = from(&kit.folder, &spec.folder);
        said.push(write_in!(l, "Trabaja en {}.", "Work on {}.", path));
        let set = if path.contains(char::is_whitespace) { format!("{VARIABLE}=\"{path}\"") } else { format!("{VARIABLE}={path}") };
        if step == SpecStep::Specify {
            said.push(write_in!(l, "Usa {}, para no crear otra carpeta.", "Use {}, so that no other folder is created.", set));
        } else if !kit.specs.iter().any(|s| s.active) {
            said.push(write_in!(l, "Usa {}, porque Spec Kit no tiene ninguna activa.", "Use {}, because Spec Kit has none active.", set));
        } else if !spec.active {
            said.push(write_in!(l, "Usa {}, porque Spec Kit tiene activa otra.", "Use {}, because Spec Kit has another one active.", set));
        }
    }
    said.join(" ")
}

/// Empty if it is where the agent already is.
pub(super) fn folder_of_kit(kit: &SpecKit, l: Language) -> String {
    if kit.folder.is_empty() {
        return String::new();
    }
    write_in!(l, "Colócate en la carpeta {}, donde está Spec Kit.", "Go to the folder {}, where Spec Kit is.", kit.folder)
}

const VARIABLE: &str = "SPECIFY_FEATURE_DIRECTORY";

/// A path of the project as it is written from one of its folders.
pub(super) fn from(folder: &str, path: &str) -> String {
    if folder.is_empty() {
        return path.into();
    }
    let mut up = String::new();
    let mut base = folder;
    while !base.is_empty() && !paths::inside(path, base) {
        base = paths::folder(base);
        up += "../";
    }
    up + path.strip_prefix(base).unwrap_or(path).trim_start_matches('/')
}

/// The start of what they asked, for a title.
fn shortened(ask: &str) -> String {
    let mut text = String::new();
    for word in ask.lines().next().unwrap_or_default().split_whitespace() {
        if text.chars().count() + word.chars().count() > 50 {
            return if text.is_empty() { word.chars().take(50).collect::<String>() + "…" } else { text + "…" };
        }
        if !text.is_empty() {
            text.push(' ');
        }
        text += word;
    }
    text
}
