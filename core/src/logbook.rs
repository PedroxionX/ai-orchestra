//! The project's `BITACORA.md`: what was asked and what was done, one row at a time. People and agents write
//! it; the app reads it and changes a single row, only after showing it.

use crate::files;
use crate::language::say;
use crate::model::Error;
use crate::notebook::{Notebooks, Origin, is_name, name_from};
use crate::project::Project;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use ts_rs::TS;

const FILE: &str = "BITACORA.md";
const NEW_SPANISH: &str = "# Bitácora

Qué se pidió y qué se hizo. Lo más nuevo va al final.

| N.º | Fecha | Qué pidió | Qué se hizo | Commit | Notas |
|---|---|---|---|---|---|
";
const NEW_ENGLISH: &str = "# Logbook

What was asked and what was done. The newest goes last.

| No. | Date | What was asked | What was done | Commit | Notes |
|---|---|---|---|---|---|
";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum LogField {
    Number,
    Date,
    Asked,
    Done,
    Commit,
    Notes,
}

/// What a column may be called, written the way `name_from` leaves it.
const TITLES: [(LogField, &[&str]); 6] = [
    (LogField::Number, &["n-o", "n", "no", "num", "numero", "number"]),
    (LogField::Date, &["fecha", "dia", "date", "day"]),
    (LogField::Asked, &["que-pidio", "que-se-pidio", "prompt", "encargo", "what-was-asked", "asked", "request"]),
    (LogField::Done, &["que-se-hizo", "que-hizo", "resultado", "what-was-done", "done", "result"]),
    (LogField::Commit, &["commit", "commits"]),
    (LogField::Notes, &["notas", "nota", "notes", "note"]),
];

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LogbookView {
    pub path: String,
    /// If not, it is created with the first row.
    pub exists: bool,
    /// `None` if there is a file, but not a table the app understands. Then it is only shown.
    pub table: Option<LogTable>,
    /// Why there is no table.
    pub problem: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LogTable {
    pub columns: Vec<LogColumn>,
    /// The newest one goes first, whatever the order in the file.
    pub rows: Vec<LogRow>,
    /// The number of the next one.
    pub next: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LogColumn {
    pub field: LogField,
    /// What the person called it.
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LogRow {
    /// The whole line. It says which row is meant, even if others were added meanwhile.
    pub raw: String,
    pub cells: BTreeMap<LogField, String>,
    pub prompts: Vec<PromptRef>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PromptRef {
    pub origin: Origin,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[ts(export)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LogChange {
    /// `date` comes from whoever knows the user's clock.
    Add {
        prompt: PromptRef,
        date: String,
        done: String,
    },
    /// The prompt goes in a row somebody already wrote.
    Link {
        prompt: PromptRef,
        row: String,
    },
    Edit {
        row: String,
        cells: BTreeMap<LogField, String>,
    },
}

/// What would be written, to see it before accepting.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LogPlan {
    pub path: String,
    /// The row as it is now, if it changes one.
    pub before: Option<String>,
    pub row: String,
    pub number: Option<String>,
    /// The whole file, if there was none.
    pub whole: Option<String>,
}

/// A logbook that cannot be read is not a failure: it says why.
pub fn view(p: &Project, n: &Notebooks) -> LogbookView {
    let (path, text) = match find(p) {
        Ok(found) => found,
        Err(e) => return LogbookView { path: FILE.into(), exists: true, table: None, problem: Some(e.to_string()) },
    };
    let text_now = text.as_deref().unwrap_or(new(p));
    let table = Table::find(text_now).map(|t| {
        let known: Vec<(PromptRef, String)> = prompts(n);
        let mut rows: Vec<LogRow> = t.rows.iter().map(|&at| t.row(at, &known)).collect();
        if !t.newest_first() {
            rows.reverse();
        }
        LogTable { columns: t.columns(), rows, next: t.next() }
    });
    let problem = table.is_none().then(|| not_understood(&path));
    LogbookView { path, exists: text.is_some(), table, problem }
}

pub fn plan(p: &Project, n: &Notebooks, change: &LogChange) -> Result<LogPlan, Error> {
    work_out(p, n, change).map(|(plan, _)| plan)
}

/// Only what was seen is written. If the row or its place changed meanwhile, nothing is.
pub fn save(p: &Project, n: &Notebooks, change: &LogChange, seen: &LogPlan) -> Result<(), Error> {
    let (now, text) = work_out(p, n, change)?;
    if now != *seen {
        return Err(Error::ChangedOutside(now.path));
    }
    let path = p.root().join(&now.path);
    if !files::stays_inside(p.root(), &path) {
        return Err(Error::Unavailable(now.path));
    }
    let written = if now.whole.is_some() { files::create(&path, &text) } else { files::edit(&path, &text) };
    written.map_err(|e| Error::Logbook(say!("No pude guardar `{}`: {e}", "Couldn't save `{}`: {e}", now.path)))
}

/// Marks a prompt as used: its exact text is kept in the notebook, and its row in the logbook.
pub fn mark(p: &Project, n: &Notebooks, change: &LogChange, seen: &LogPlan, text: &str, when: &str) -> Result<(), Error> {
    let (LogChange::Add { prompt, .. } | LogChange::Link { prompt, .. }) = change else {
        return Err(Error::Logbook(say!("Ese cambio no usa un prompt.", "That change doesn't use a prompt.")));
    };
    if plan(p, n, change)? != *seen {
        return Err(Error::ChangedOutside(seen.path.clone()));
    }
    let copy = n.mark_used(prompt.origin, &prompt.name, text, when)?;
    save(p, n, change, seen).inspect_err(|_| n.forget_used(prompt.origin, &copy))
}

/// What it starts with.
fn new(p: &Project) -> &'static str {
    p.language().of(NEW_SPANISH, NEW_ENGLISH)
}

/// The file and its text. `None` if there is none yet.
fn find(p: &Project) -> Result<(String, Option<String>), Error> {
    let names = std::fs::read_dir(p.root()).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok());
    let Some(name) = names.filter(|f| f.strip_suffix(".md").is_some_and(|f| name_from(f) == "bitacora")).min() else {
        return Ok((FILE.into(), None));
    };
    // Through a symlink, what changes is the file it leads to.
    let real = p.files.get(&name).and_then(|f| f.points_to.clone()).unwrap_or(name);
    let content = p.read(&real)?;
    if files::fingerprint(content.text.as_bytes()) != content.hash {
        return Err(Error::NotText(real));
    }
    Ok((real, Some(content.text)))
}

fn work_out(p: &Project, n: &Notebooks, change: &LogChange) -> Result<(LogPlan, String), Error> {
    let (path, current) = find(p)?;
    let text = current.as_deref().unwrap_or(new(p));
    let table = Table::find(text).ok_or_else(|| Error::Logbook(not_understood(&path)))?;
    let mut lines: Vec<String> = table.lines.iter().map(|l| l.to_string()).collect();
    let place = |row: &str| table.rows.iter().copied().find(|&at| bare(table.lines[at]) == row).ok_or(Error::ChangedOutside(path.clone()));
    let (at, before, row) = match change {
        LogChange::Add { prompt, date, done } => {
            let mut cells =
                BTreeMap::from([(LogField::Date, date.clone()), (LogField::Asked, mention(p, n, prompt)?), (LogField::Done, done.clone())]);
            if let Some(next) = table.next() {
                cells.insert(LogField::Number, next.to_string());
            }
            let last = table.rows.last().copied().unwrap_or(table.head + 1);
            (if table.newest_first() { table.head + 2 } else { last + 1 }, None, table.write(None, &cells))
        }
        LogChange::Link { prompt, row } => {
            let at = place(row)?;
            // Without a column for notes, it goes with what was asked.
            let field = if table.fields.contains(&Some(LogField::Notes)) { LogField::Notes } else { LogField::Asked };
            let now = table.cell(at, field);
            let link = format!("{now} Prompt: {}.", mention(p, n, prompt)?);
            (at, Some(row.clone()), table.write(Some(at), &BTreeMap::from([(field, link)])))
        }
        LogChange::Edit { row, cells } => {
            let at = place(row)?;
            (at, Some(row.clone()), table.write(Some(at), cells))
        }
    };
    let ending = if table.lines[table.head].ends_with("\r\n") { "\r\n" } else { "\n" };
    if before.is_some() {
        let ending = &table.lines[at][bare(table.lines[at]).len()..];
        lines[at] = format!("{row}{ending}");
    } else {
        // The file may end without a line break.
        if !lines[at - 1].ends_with('\n') {
            lines[at - 1].push_str(ending);
        }
        lines.insert(at, format!("{row}{ending}"));
    }
    let whole = lines.concat();
    let number = Table::find(&whole).filter(|t| t.fields.contains(&Some(LogField::Number))).map(|t| t.cell(at, LogField::Number));
    Ok((LogPlan { path, before, row, number, whole: current.is_none().then(|| whole.clone()) }, whole))
}

/// How a row names a prompt. A personal one has no link: nobody else could open it.
fn mention(p: &Project, n: &Notebooks, prompt: &PromptRef) -> Result<String, Error> {
    if !is_name(&prompt.name) {
        return Err(Error::BadName(prompt.name.clone()));
    }
    let title = n.prompt(prompt.origin, &prompt.name)?.title;
    let folder = n.base(prompt.origin).and_then(|b| b.strip_prefix(p.root()).ok().map(|b| b.to_string_lossy().replace('\\', "/")));
    Ok(match folder {
        Some(folder) if prompt.origin == Origin::Project => {
            format!("[{}]({folder}/prompts/{}.md)", title.replace(['[', ']'], ""), prompt.name)
        }
        _ => title,
    })
}

/// Every prompt, with the text that shows it was used in a row.
fn prompts(n: &Notebooks) -> Vec<(PromptRef, String)> {
    let all = n.prompts().into_iter().filter_map(|s| {
        let sign = match s.origin {
            // Also with the folder's earlier name.
            Origin::Project => format!("cuaderno/prompts/{}.md)", s.name),
            Origin::Personal => n.prompt(s.origin, &s.name).ok()?.title,
        };
        Some((PromptRef { origin: s.origin, name: s.name }, sign))
    });
    all.collect()
}

struct Table<'a> {
    lines: Vec<&'a str>,
    /// Which line has the titles. The rows start two below.
    head: usize,
    fields: Vec<Option<LogField>>,
    rows: Vec<usize>,
}

impl<'a> Table<'a> {
    /// The first one that says when, what was asked and what was done.
    fn find(text: &'a str) -> Option<Self> {
        let lines: Vec<&str> = text.split_inclusive('\n').collect();
        let mut fenced = false;
        for head in 0..lines.len().saturating_sub(1) {
            if lines[head].trim_start().starts_with("```") {
                fenced = !fenced;
            }
            let ruler = split(lines[head + 1]);
            let is_ruler = lines[head + 1].contains('|')
                && ruler.iter().all(|c| c.contains('-') && c.trim().trim_matches(':').trim_matches('-').is_empty());
            if fenced || !is_ruler {
                continue;
            }
            let mut fields: Vec<Option<LogField>> = vec![];
            for title in split(lines[head]) {
                let title = name_from(title);
                let field = TITLES.iter().find(|(_, names)| names.contains(&title.as_str())).map(|(f, _)| *f);
                fields.push(field.filter(|f| !fields.contains(&Some(*f))));
            }
            if [LogField::Date, LogField::Asked, LogField::Done].iter().all(|f| fields.contains(&Some(*f))) {
                let rows = (head + 2..lines.len()).take_while(|&at| lines[at].contains('|')).collect();
                return Some(Self { lines, head, fields, rows });
            }
        }
        None
    }

    fn columns(&self) -> Vec<LogColumn> {
        let titles = split(self.lines[self.head]);
        self.fields.iter().zip(titles).filter_map(|(f, t)| Some(LogColumn { field: (*f)?, title: read(t) })).collect()
    }

    fn cell(&self, at: usize, field: LogField) -> String {
        let column = self.fields.iter().position(|f| *f == Some(field));
        column.and_then(|c| split(self.lines[at]).get(c).map(|c| read(c))).unwrap_or_default()
    }

    fn row(&self, at: usize, known: &[(PromptRef, String)]) -> LogRow {
        let raw = bare(self.lines[at]).to_string();
        let cells: BTreeMap<LogField, String> = self.fields.iter().flatten().map(|f| (*f, self.cell(at, *f))).collect();
        let used = |(prompt, sign): &&(PromptRef, String)| match prompt.origin {
            Origin::Project => raw.contains(sign.as_str()),
            Origin::Personal => cells[&LogField::Asked] == *sign || cells.values().any(|c| c.ends_with(&format!("Prompt: {sign}."))),
        };
        let prompts = known.iter().filter(used).map(|(prompt, _)| prompt.clone()).collect();
        LogRow { raw, cells, prompts }
    }

    /// The row with these cells changed and the rest as they are, letter by letter.
    fn write(&self, at: Option<usize>, cells: &BTreeMap<LogField, String>) -> String {
        let now = at.map(|at| split(self.lines[at])).unwrap_or_default();
        let mut row = String::from("|");
        for column in 0..self.fields.len().max(now.len()) {
            let new = self.fields.get(column).copied().flatten().and_then(|f| cells.get(&f));
            let old = now.get(column).copied();
            match (new, old) {
                (Some(new), old) if old.is_none_or(|old| read(old) != new.trim()) => row.push_str(&format!(" {} ", clean(new))),
                (_, Some(old)) => row.push_str(old),
                _ => row.push_str("  "),
            }
            row.push('|');
        }
        row
    }

    fn next(&self) -> Option<u32> {
        let numbered = self.fields.contains(&Some(LogField::Number));
        numbered.then(|| self.rows.iter().filter_map(|&at| self.cell(at, LogField::Number).parse::<u32>().ok()).max().unwrap_or(0) + 1)
    }

    fn newest_first(&self) -> bool {
        let (Some(&first), Some(&last)) = (self.rows.first(), self.rows.last()) else { return false };
        let number = |at| self.cell(at, LogField::Number).parse::<u32>().ok();
        match (number(first), number(last)) {
            (Some(a), Some(b)) => a > b,
            _ => self.cell(first, LogField::Date) > self.cell(last, LogField::Date),
        }
    }
}

fn not_understood(path: &str) -> String {
    say!(
        "No entiendo la tabla de `{path}`: necesito columnas de fecha, qué pidió y qué se hizo.",
        "Can't understand the table in `{path}`: it needs columns for the date, what was asked and what was done."
    )
}

fn bare(line: &str) -> &str {
    line.trim_end_matches(['\n', '\r'])
}

/// The cells between the bars, with their spaces. `\|` is not a bar.
fn split(line: &str) -> Vec<&str> {
    let line = line.trim();
    let line = line.strip_prefix('|').unwrap_or(line);
    let (mut cells, mut start, mut escaped) = (vec![], 0, false);
    for (i, c) in line.char_indices() {
        if c == '|' && !escaped {
            cells.push(&line[start..i]);
            start = i + 1;
        }
        escaped = c == '\\' && !escaped;
    }
    if !line[start..].trim().is_empty() {
        cells.push(&line[start..]);
    }
    cells
}

fn read(cell: &str) -> String {
    cell.trim().replace("\\|", "|")
}

/// A cell is a single line and has no bars of its own.
fn clean(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ").replace('|', "\\|")
}
