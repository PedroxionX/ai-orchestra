//! The index: where to work, by task. It is a short Markdown file that people and agents write too,
//! so whatever is not understood stays as it is.

use crate::detect::{Place, Rules};
use crate::files;
use crate::model::*;
use crate::notebook::{Diagnostic, SaveResult};
use crate::paths;
use crate::places::INDEX;
use crate::project::{Project, read_text};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub(crate) const HEAD: &str =
    "# Dónde trabajar\n\nBusca tu tarea y empieza por ahí. Para ver una carpeta por dentro: ai-orchestra mapa carpeta";
const NO_ZONES: &str = "Todavía no hay tareas anotadas.";

/// A task and where to go for it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Zone {
    pub task: String,
    /// A folder or a file; if there are several, separated by commas.
    pub enter: String,
    pub read: Vec<String>,
    pub test: String,
    pub limit: String,
    /// Other lines someone wrote under the task.
    pub extra: String,
    /// The task exactly as it is in the file. Empty if it is new.
    pub raw: String,
    /// It says exactly what the app found by itself.
    pub detected: bool,
    /// An agent proposed it and the user accepted it as it is.
    pub from_agent: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Index {
    /// What goes before the first task.
    pub head: String,
    pub zones: Vec<Zone>,
}

/// How a task would be written, and what is wrong with it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ZoneReview {
    pub text: String,
    /// Paths that do not exist.
    pub missing: Vec<String>,
}

/// An important folder that no task leads to, and the task that would.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Unlisted {
    pub folder: String,
    pub files: usize,
    pub zone: Zone,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct IndexView {
    pub path: String,
    pub head: String,
    pub zones: Vec<Zone>,
    /// One for each task, in the same order.
    pub reviews: Vec<ZoneReview>,
    pub unlisted: Vec<Unlisted>,
    /// What the file says instead of tasks while there are none.
    pub when_empty: String,
    /// The instruction file that leads an agent here.
    pub linked_from: Option<String>,
    pub hash: String,
}

impl Zone {
    pub(crate) fn written(&self) -> String {
        if !self.raw.is_empty() && self.same(&section(&self.raw)) {
            return self.raw.clone();
        }
        let read = self.read.iter().map(|r| line(r)).filter(|r| !r.is_empty()).collect::<Vec<_>>().join(", ");
        let mut t = format!("## {}\n- Entra a: {}", line(&self.task), line(&self.enter));
        for (label, value) in [("Lee antes", read), ("Prueba", line(&self.test)), ("Límite", line(&self.limit))] {
            if !value.is_empty() {
                t.push_str(&format!("\n- {label}: {value}"));
            }
        }
        if !self.extra.trim().is_empty() {
            t.push_str(&format!("\n{}", self.extra.trim_end()));
        }
        t
    }

    fn same(&self, other: &Zone) -> bool {
        let fields = |z: &Zone| (z.task.clone(), z.enter.clone(), z.read.clone(), z.test.clone(), z.limit.clone());
        fields(self) == fields(other)
    }

    /// Where it sends the agent, as paths of the project.
    fn enters(&self) -> impl Iterator<Item = String> {
        self.enter.split(',').filter_map(|r| paths::join("", clean(r)))
    }

    fn missing(&self, p: &Project) -> Vec<String> {
        let all = self.enter.split(',').chain(self.read.iter().map(String::as_str)).map(clean);
        // Something like «la hoja de cálculo», a pattern or a Markdown link is not a path, so it is not missing.
        let like_a_path =
            |r: &&str| ![" ", "*", "]("].iter().any(|x| r.contains(x)) && (r.contains('/') || crate::config::extension(r).is_some());
        let gone = |r: &&str| paths::join("", r).is_some_and(|r| p.status(&r) == TargetStatus::Missing);
        all.filter(like_a_path).filter(gone).map(String::from).collect()
    }
}

/// Everything a person writes fits in one line.
fn line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn clean(path: &str) -> &str {
    path.trim().trim_matches('`')
}

pub(crate) fn parse(text: &str) -> Index {
    let mut sections: Vec<Vec<&str>> = vec![vec![]];
    let mut in_code = false;
    for l in text.trim_start_matches('\u{feff}').lines() {
        in_code ^= l.trim_start().starts_with("```");
        if l.starts_with("## ") && !in_code {
            sections.push(vec![]);
        }
        sections.last_mut().expect("there is always one").push(l);
    }
    let mut texts = sections.into_iter().map(|s| s.join("\n").trim_end().to_string());
    let head = texts.next().unwrap_or_default().replace(NO_ZONES, "").trim_end().to_string();
    Index { head, zones: texts.map(|t| Zone { raw: t.clone(), ..section(&t) }).collect() }
}

fn section(text: &str) -> Zone {
    let mut z = Zone::default();
    let mut extra: Vec<&str> = vec![];
    for (i, l) in text.lines().enumerate() {
        if i == 0 {
            z.task = line(l.trim_start_matches('#'));
            continue;
        }
        let item = l.strip_prefix("- ").or(l.strip_prefix("* ")).filter(|_| extra.is_empty());
        let field = item.and_then(|x| x.split_once(':')).map(|(k, v)| (k.trim().trim_matches('*').to_lowercase(), line(v)));
        match field.as_ref().map(|(k, v)| (k.as_str(), v)) {
            Some(("entra a", v)) => z.enter = v.clone(),
            Some(("lee antes" | "lee", v)) => z.read = v.split(',').map(|r| clean(r).to_string()).filter(|r| !r.is_empty()).collect(),
            Some(("prueba", v)) => z.test = v.clone(),
            Some(("límite" | "limite", v)) => z.limit = v.clone(),
            _ if l.trim().is_empty() && extra.is_empty() => {}
            _ => extra.push(l),
        }
    }
    z.extra = extra.join("\n");
    z
}

impl Index {
    pub fn written(&self) -> String {
        let head = self.head.clone();
        let zones = self.zones.iter().map(Zone::written);
        let none = self.zones.is_empty().then(|| NO_ZONES.to_string());
        [head].into_iter().filter(|h| !h.is_empty()).chain(zones).chain(none).collect::<Vec<_>>().join("\n\n") + "\n"
    }

    /// Places that matter and that no task leads to.
    pub fn unlisted(&self, p: &Project, places: Vec<Place>) -> Vec<Place> {
        let listed: Vec<String> = self.zones.iter().flat_map(Zone::enters).collect();
        let covers = |l: &String, path: &str| l == path || paths::inside(path, l);
        let mut list = places;
        // With no tasks yet, every place is worth one.
        list.retain(|x| {
            let rest = || p.files.keys().filter(|r| paths::inside(r, &x.folder) && !listed.iter().any(|l| covers(l, r))).count();
            self.zones.is_empty()
                || !x.folder.is_empty()
                    && !listed.iter().any(|l| covers(l, &x.folder))
                    && (x.anchored || rest() > p.config.unguided_code_limit)
        });
        list
    }
}

/// `None` if the project has no index yet.
pub(crate) fn read(p: &Project) -> Option<(Index, String)> {
    let l = p.read(INDEX).ok()?;
    Some((parse(&l.text), l.hash))
}

pub fn view(p: &Project) -> Result<Option<IndexView>, Error> {
    let Some((mut index, hash)) = read(p) else { return Ok(None) };
    let rules = Rules::load()?;
    let places = rules.places(p).list;
    let found = rules.zones(p, &places);
    for z in &mut index.zones {
        z.detected = z.extra.is_empty() && found.iter().any(|f| f.same(z));
    }
    let new = index.unlisted(p, places);
    let zones = rules.zones(p, &new);
    let linked = |c: &&Connection| c.to == INDEX && crate::claude::guided_folder(&c.from).is_some_and(|f| f.is_empty());
    Ok(Some(IndexView {
        path: INDEX.into(),
        head: index.head.clone(),
        when_empty: NO_ZONES.into(),
        reviews: review(p, &index.zones),
        zones: index.zones,
        unlisted: new.into_iter().zip(zones).map(|(x, zone)| Unlisted { folder: x.folder, files: x.files, zone }).collect(),
        linked_from: p.connections.iter().find(linked).map(|c| c.from.clone()),
        hash,
    }))
}

pub fn review(p: &Project, zones: &[Zone]) -> Vec<ZoneReview> {
    zones.iter().map(|z| ZoneReview { text: z.written(), missing: z.missing(p) }).collect()
}

/// Saves the tasks the user saw and accepted over the version they were read from.
pub fn save(p: &Project, zones: &[Zone], expected: &str) -> Result<SaveResult, Error> {
    if zones.iter().any(|z| z.written() != z.raw && (z.task.trim().is_empty() || z.enter.trim().is_empty())) {
        return Err(Error::Prepare("A una tarea le falta decir para qué es o a dónde entra.".into()));
    }
    let path = p.root().join(INDEX);
    if !files::stays_inside(p.root(), &path) {
        return Err(Error::Unavailable(INDEX.into()));
    }
    let Some(current) = read_text(&path).filter(|l| l.hash == expected) else { return Ok(SaveResult::ChangedOutside) };
    let text = Index { head: parse(&current.text).head, zones: zones.to_vec() }.written();
    let text = if current.text.contains("\r\n") { text.replace('\n', "\r\n") } else { text };
    files::edit(&path, &text).map_err(|e| Error::Prepare(format!("No pude guardar el índice: {e}")))?;
    Ok(SaveResult::Saved(files::fingerprint(text.as_bytes())))
}

/// What is wrong with a whole index someone else wrote.
pub(crate) fn check(p: &Project, text: &str) -> Vec<Diagnostic> {
    let index = parse(text);
    let line = |part: &str| text.lines().position(|l| l.contains(part)).map_or(1, |n| n as u32 + 1);
    let mut errors = vec![];
    if index.zones.is_empty() {
        errors.push(Diagnostic::error(
            1,
            "No tiene ninguna tarea.",
            "Cada una empieza con `## Para qué tarea` y sigue con `- Entra a: carpeta/`.",
        ));
    }
    for z in &index.zones {
        if z.task.is_empty() || z.enter.is_empty() {
            let first = z.raw.lines().next().unwrap_or_default();
            errors.push(Diagnostic::error(
                line(first),
                format!("A «{}» le falta decir para qué es o a dónde entra.", z.task),
                "Agrega `- Entra a: carpeta/`.",
            ));
        }
        errors.extend(z.missing(p).iter().map(|path| Diagnostic::error(line(path), format!("`{path}` no existe."), "Corrige la ruta.")));
    }
    errors
}

/// Fingerprints of the tasks that were not in the earlier version.
pub(crate) fn new_tasks(before: &str, after: &str) -> Vec<String> {
    let old = parse(before).zones;
    let new = parse(after).zones.into_iter().filter(|z| !old.iter().any(|o| o.raw == z.raw));
    new.map(|z| files::fingerprint(z.raw.as_bytes())).collect()
}

/// The index must not grow old in silence.
pub(crate) fn find_issues(p: &Project, v: &mut Vec<Issue>) {
    let (Some((index, _)), Ok(rules)) = (read(p), Rules::load()) else { return };
    let text = p.read(INDEX).map(|l| l.text).unwrap_or_default();
    for path in index.zones.iter().flat_map(|z| z.missing(p)) {
        v.push(Issue {
            kind: IssueKind::StaleIndex,
            severity: Severity::Warning,
            path: INDEX.into(),
            line: text.lines().position(|l| l.contains(&path)).map(|n| n + 1),
            message: format!("El índice lleva a `{path}`, que ya no existe."),
            fix: "Corrige o quita esa tarea en Índice.".into(),
        });
    }
    for x in index.unlisted(p, rules.places(p).list).into_iter().filter(|_| !index.zones.is_empty()) {
        v.push(Issue {
            kind: IssueKind::UnlistedFolder,
            severity: Severity::Warning,
            message: format!(
                "Tiene {} y no está en el índice.",
                if x.files == 1 { "1 archivo".into() } else { format!("{} archivos", x.files) }
            ),
            fix: "Anótala en Índice, o con `ai-orchestra init`.".into(),
            path: x.folder,
            line: None,
        });
    }
}
