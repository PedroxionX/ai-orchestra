//! What an agent asks for with `ai-orchestra run`. It runs in a tab in front of the person, who can stop it, and the agent only gets what
//! that script wrote. It can't write in a terminal nor read another.

use super::AppState;
use super::terminal;
use ::terminal::What;
use app_core::scripts::door::Door;
use app_core::scripts::{Ask, Heard, Outcome, Refusal, ScriptMark, Told, some_allowed};
use app_requests::{Reply, lock};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

/// The screen has this long to open its tab.
const TO_OPEN: Duration = Duration::from_secs(20);
/// One that stays open doesn't end: the agent gets what it wrote until then.
const TO_SETTLE: Duration = Duration::from_secs(5);

#[derive(Default)]
pub struct Agents {
    /// Open only while somebody is allowed.
    door: Mutex<Option<Door>>,
    asked: Mutex<Asked>,
}

#[derive(Default)]
struct Asked {
    last: u32,
    /// The ones that the screen hasn't taken yet.
    waiting: HashMap<u32, Waiting>,
}

struct Waiting {
    project: PathBuf,
    id: String,
    caller: Caller,
}

/// The agent that waits for a script.
#[derive(Clone)]
pub struct Caller {
    tell: Sender<Step>,
    /// `None` when nobody waits for it anymore.
    heard: Arc<Mutex<Option<Heard>>>,
}

enum Step {
    Told(Told),
    Ended { how: Outcome, runs: usize },
}

impl Caller {
    pub fn hear(&self, wrote: &[u8]) {
        if let Some(h) = lock(&self.heard).as_mut() {
            h.hear(wrote);
        }
    }

    pub fn told(&self, told: Told) {
        let _ = self.tell.send(Step::Told(told));
    }

    pub fn ended(&self, how: Outcome, runs: usize) {
        let _ = self.tell.send(Step::Ended { how, runs });
    }
}

/// So that the screen opens its tab.
#[derive(Clone, Serialize)]
struct AgentAsks {
    ask: u32,
    project: String,
    id: String,
    title: String,
    stays: bool,
    tests: bool,
}

/// Listens if somebody is allowed, and stops if nobody is.
pub fn refresh(app: &AppHandle) -> Reply<()> {
    let state = app.state::<AppState>();
    let personal = state.app.personal_folder();
    let mut door = lock(&state.agents.door);
    if !some_allowed(&personal) {
        *door = None;
    } else if door.is_none() {
        let window = app.clone();
        let opened = Door::open(&personal, move |ask, tell| attend(&window, &ask, tell));
        *door = Some(opened.map_err(|e| format!("No pude escuchar a los agentes: {e}"))?);
    }
    Ok(())
}

pub fn close(app: &AppHandle) {
    *lock(&app.state::<AppState>().agents.door) = None;
}

fn attend(app: &AppHandle, ask: &Ask, tell: &mut dyn FnMut(Told)) {
    let state = app.state::<AppState>();
    let (project, allowed) = match state.app.asked_to_run(&ask.project, &ask.id) {
        Ok((project, Ok(allowed))) => (project, allowed),
        Ok((_, Err(why))) => return tell(Told::Refused(why)),
        Err(e) => return tell(Told::Failed(e)),
    };
    if is_running(&state, &project, &ask.id) {
        return tell(Told::Refused(Refusal::AlreadyRunning));
    }
    let stays = allowed.marks.contains(&ScriptMark::StaysOpen);
    let (send, steps) = channel();
    let heard = Arc::new(Mutex::new(Some(Heard::default())));
    let number = {
        let mut asked = lock(&state.agents.asked);
        asked.last += 1;
        let number = asked.last;
        let caller = Caller { tell: send, heard: heard.clone() };
        asked.waiting.insert(number, Waiting { project: project.clone(), id: ask.id.clone(), caller });
        number
    };
    let asks = AgentAsks {
        ask: number,
        project: project.display().to_string(),
        id: ask.id.clone(),
        title: allowed.title,
        stays,
        tests: allowed.marks.contains(&ScriptMark::Tests),
    };
    let _ = app.emit("agent-asks", asks);

    let mut until = Some(Instant::now() + TO_OPEN);
    let mut started = false;
    loop {
        let step = match until {
            Some(at) => steps.recv_timeout(at.saturating_duration_since(Instant::now())),
            None => steps.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        let (how, runs) = match step {
            Ok(Step::Told(told)) => {
                if told == Told::Started {
                    started = true;
                    until = stays.then(|| Instant::now() + TO_SETTLE);
                }
                let goes_on = matches!(told, Told::Started | Told::Waits);
                tell(told);
                if goes_on {
                    continue;
                }
                break;
            }
            Ok(Step::Ended { how, runs }) => (how, runs),
            Err(RecvTimeoutError::Timeout) if started => (Outcome::Running, 0),
            Err(RecvTimeoutError::Timeout) => {
                if lock(&state.agents.asked).waiting.remove(&number).is_none() {
                    // It was taken, and it is still getting ready.
                    until = None;
                    continue;
                }
                tell(Told::Failed("La ventana no contestó. No corrí nada.".into()));
                break;
            }
            Err(RecvTimeoutError::Disconnected) => {
                tell(Told::Closed);
                break;
            }
        };
        let text = lock(&heard).as_ref().map(Heard::told).unwrap_or_default();
        tell(Told::Wrote { how, text, runs });
        break;
    }
    // Nobody waits for the rest of what it writes.
    *lock(&heard) = None;
}

fn is_running(state: &AppState, project: &Path, id: &str) -> bool {
    state.terminals.running(Some(project)).iter().any(|r| matches!(&r.what, What::Script(one) if one == id))
}

/// The person says so in the window, for a project and only in this computer.
#[tauri::command(async)]
pub fn let_agents(project: PathBuf, allowed: bool, app: AppHandle) -> Reply<()> {
    let state = app.state::<AppState>();
    state.app.allow_agents(&project, allowed)?;
    refresh(&app).inspect_err(|_| {
        // It must not say that they can when nobody listens.
        let _ = state.app.allow_agents(&project, false);
    })
}

/// The screen has its tab ready. It only says which request it is: what runs is seen again now, with the same rules.
#[tauri::command(async)]
pub fn run_asked(ask: u32, cols: u16, rows: u16, out: Channel<InvokeResponseBody>, app: AppHandle) -> Reply<(u32, bool)> {
    let state = app.state::<AppState>();
    let taken = lock(&state.agents.asked).waiting.remove(&ask);
    let Waiting { project, id, caller } = taken.ok_or("El agente ya no espera ese script.")?;
    let order = match state.app.asked_to_run(&project, &id) {
        Ok((_, Ok(allowed))) => state.app.script_to_run(&project, &id, &allowed.seal, false),
        Ok((_, Err(why))) => {
            caller.told(Told::Refused(why));
            return Err("Ese script ya no lo puede correr un agente.".into());
        }
        Err(e) => Err(e),
    };
    let ran =
        order.and_then(|order| terminal::started(app.clone(), project, id, order, terminal::sized(cols, rows), out, Some(caller.clone())));
    caller.told(ran.as_ref().map_or_else(|e| Told::Failed(e.clone()), |_| Told::Started));
    ran
}

/// This window doesn't have that project in front of anybody.
#[tauri::command(async)]
pub fn refuse_asked(ask: u32, state: State<AppState>) {
    if let Some(w) = lock(&state.agents.asked).waiting.remove(&ask) {
        w.caller.told(Told::Refused(Refusal::NotOpen));
    }
}
