//! The index: where to work, by task. It is a short Markdown file that people and agents write too,
//! so whatever is not understood stays as it is.

use crate::detect::{Place, Rules};
use crate::files;
use crate::language::{Language, say};
use crate::model::*;
use crate::notebook::{Diagnostic, SaveResult};
use crate::paths;
use crate::places::INDEX;
use crate::project::{Project, read_text};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// What the file says instead of tasks while there are none, in each language.
const NO_ZONES: [&str; 2] = ["Todavía no hay tareas anotadas.", "No tasks yet."];

pub(crate) fn head(l: Language) -> String {
    let text = l.of(
        "# Dónde trabajar\n\nBusca tu tarea y empieza por ahí. Para ver una carpeta por dentro: ai-orchestra map carpeta",
        "# Where to work\n\nFind your task and start there. To see what a folder holds: ai-orchestra map folder",
    );
    text.into()
}

fn no_zones(l: Language) -> &'static str {
    l.of(NO_ZONES[0], NO_ZONES[1])
}

/// How the lines of a task start: where to go, what to read, how to test and the limit.
fn labels(l: Language) -> [&'static str; 4] {
    l.of(["Entra a", "Lee antes", "Prueba", "Límite"], ["Go to", "Read first", "Test", "Limit"])
}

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
    pub(crate) fn written(&self, l: Language) -> String {
        if !self.raw.is_empty() && self.same(&section(&self.raw)) {
            return self.raw.clone();
        }
        let read = self.read.iter().map(|r| line(r)).filter(|r| !r.is_empty()).collect::<Vec<_>>().join(", ");
        let [enter, before, test, limit] = labels(l);
        let mut t = format!("## {}\n- {enter}: {}", line(&self.task), line(&self.enter));
        for (label, value) in [(before, read), (test, line(&self.test)), (limit, line(&self.limit))] {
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

/// Where the specs are, if the project uses Spec Kit and no task leads there. They stay in their place: it is only a way in.
pub(crate) fn specs_zone(p: &Project, zones: &[Zone], l: Language) -> Option<Zone> {
    let (folder, constitution) = crate::specs::to_follow(p)?;
    let leads = |path: String| path == folder || paths::inside(&path, folder);
    (!zones.iter().flat_map(Zone::enters).any(leads)).then(|| Zone {
        task: l.of("Seguir una spec", "Follow a spec").into(),
        enter: format!("{folder}/"),
        read: constitution.into_iter().collect(),
        detected: true,
        ..Zone::default()
    })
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
    let head = NO_ZONES.iter().fold(texts.next().unwrap_or_default(), |t, none| t.replace(none, "")).trim_end().to_string();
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
            Some(("entra a" | "go to", v)) => z.enter = v.clone(),
            Some(("lee antes" | "lee" | "read first" | "read", v)) => {
                z.read = v.split(',').map(|r| clean(r).to_string()).filter(|r| !r.is_empty()).collect()
            }
            Some(("prueba" | "test", v)) => z.test = v.clone(),
            Some(("límite" | "limite" | "limit", v)) => z.limit = v.clone(),
            _ if l.trim().is_empty() && extra.is_empty() => {}
            _ => extra.push(l),
        }
    }
    z.extra = extra.join("\n");
    z
}

impl Index {
    pub fn written(&self, l: Language) -> String {
        let head = self.head.clone();
        let zones = self.zones.iter().map(|z| z.written(l));
        let none = self.zones.is_empty().then(|| no_zones(l).to_string());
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
    let mut found = rules.zones(p, &places, p.language());
    found.extend(specs_zone(p, &[], p.language()));
    for z in &mut index.zones {
        z.detected = z.extra.is_empty() && found.iter().any(|f| f.same(z));
    }
    let new = index.unlisted(p, places);
    let zones = rules.zones(p, &new, p.language());
    let mut unlisted: Vec<Unlisted> =
        new.into_iter().zip(zones).map(|(x, zone)| Unlisted { folder: x.folder, files: x.files, zone }).collect();
    let known: Vec<Zone> = index.zones.iter().chain(unlisted.iter().map(|u| &u.zone)).cloned().collect();
    if let Some(zone) = specs_zone(p, &known, p.language()) {
        let folder = zone.enter.trim_end_matches('/').to_string();
        unlisted.push(Unlisted { files: p.files.keys().filter(|f| paths::inside(f, &folder)).count(), folder, zone });
    }
    let linked = |c: &&Connection| c.to == INDEX && crate::claude::guided_folder(&c.from).is_some_and(|f| f.is_empty());
    Ok(Some(IndexView {
        path: INDEX.into(),
        head: index.head.clone(),
        when_empty: no_zones(p.language()).into(),
        reviews: review(p, &index.zones),
        zones: index.zones,
        unlisted,
        linked_from: p.connections.iter().find(linked).map(|c| c.from.clone()),
        hash,
    }))
}

pub fn review(p: &Project, zones: &[Zone]) -> Vec<ZoneReview> {
    zones.iter().map(|z| ZoneReview { text: z.written(p.language()), missing: z.missing(p) }).collect()
}

/// Saves the tasks the user saw and accepted over the version they were read from.
pub fn save(p: &Project, zones: &[Zone], expected: &str) -> Result<SaveResult, Error> {
    if zones.iter().any(|z| z.written(p.language()) != z.raw && (z.task.trim().is_empty() || z.enter.trim().is_empty())) {
        return Err(Error::Prepare(say!(
            "A una tarea le falta decir para qué es o a dónde entra.",
            "A task is missing what it's for or where it goes."
        )));
    }
    let path = p.root().join(INDEX);
    if !files::stays_inside(p.root(), &path) {
        return Err(Error::Unavailable(INDEX.into()));
    }
    let Some(current) = read_text(&path).filter(|l| l.hash == expected) else { return Ok(SaveResult::ChangedOutside) };
    let text = Index { head: parse(&current.text).head, zones: zones.to_vec() }.written(p.language());
    let text = if current.text.contains("\r\n") { text.replace('\n', "\r\n") } else { text };
    files::edit(&path, &text).map_err(|e| Error::Prepare(say!("No pude guardar el índice: {e}", "Couldn't save the index: {e}")))?;
    Ok(SaveResult::Saved(files::fingerprint(text.as_bytes())))
}

/// What is wrong with a whole index someone else wrote.
pub(crate) fn check(p: &Project, text: &str) -> Vec<Diagnostic> {
    let index = parse(text);
    let [enter, ..] = labels(p.language());
    let line = |part: &str| text.lines().position(|l| l.contains(part)).map_or(1, |n| n as u32 + 1);
    let mut errors = vec![];
    if index.zones.is_empty() {
        errors.push(Diagnostic::error(
            1,
            say!("No tiene ninguna tarea.", "It has no tasks."),
            say!(
                "Cada una empieza con `## Para qué tarea` y sigue con `- {enter}: carpeta/`.",
                "Each one starts with `## What the task is` and goes on with `- {enter}: folder/`."
            ),
        ));
    }
    for z in &index.zones {
        if z.task.is_empty() || z.enter.is_empty() {
            let first = z.raw.lines().next().unwrap_or_default();
            errors.push(Diagnostic::error(
                line(first),
                say!("A «{}» le falta decir para qué es o a dónde entra.", "\"{}\" is missing what it's for or where it goes.", z.task),
                say!("Agrega `- {enter}: carpeta/`.", "Add `- {enter}: folder/`."),
            ));
        }
        errors.extend(z.missing(p).iter().map(|path| {
            Diagnostic::error(line(path), say!("`{path}` no existe.", "`{path}` doesn't exist."), say!("Corrige la ruta.", "Fix the path."))
        }));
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
            message: say!("El índice lleva a `{path}`, que ya no existe.", "The index leads to `{path}`, which no longer exists."),
            fix: say!("Corrige o quita esa tarea en Índice.", "Fix or remove that task in the index."),
        });
    }
    for x in index.unlisted(p, rules.places(p).list).into_iter().filter(|_| !index.zones.is_empty()) {
        v.push(Issue {
            kind: IssueKind::UnlistedFolder,
            severity: Severity::Warning,
            message: say!(
                "Tiene {} y no está en el índice.",
                "It has {} and isn't in the index.",
                if x.files == 1 { say!("1 archivo", "1 file") } else { say!("{} archivos", "{} files", x.files) }
            ),
            fix: say!("Anótala en Índice, o con `ai-orchestra init`.", "Add it to the index, or use `ai-orchestra init`."),
            path: x.folder,
            line: None,
        });
    }
}
