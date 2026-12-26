//! Which tests look after each file of code: the ones named after it, the ones that bring it and the ones written inside
//! it. Nothing is guessed, so a test may use a file without this knowing it.

use super::TestsView;
use super::history::is_test;
use crate::detect::Rules;
use crate::language::say;
use crate::model::{Error, ProjectFile};
use crate::paths;
use crate::project::{Project, family, stem};
use regex::{Regex, RegexBuilder};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use ts_rs::TS;

/// A part of the project with a life of its own or, without any, a folder of the root.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct CareZone {
    /// The root is the empty string.
    pub folder: String,
    pub files: Vec<CaredFile>,
    /// Files with tests that ran and aren't known to be of any file.
    pub apart: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct CaredFile {
    pub path: String,
    /// The files with its tests. It is one of them if it has some inside.
    pub tests: Vec<String>,
}

pub fn care(p: &Project, v: &TestsView) -> Result<Vec<CareZone>, Error> {
    let rules = Rules::load()?;
    // Only what declares something can be tested: a style sheet has no tests.
    let declares = |f: &ProjectFile| f.language.as_ref().is_some_and(|l| p.config.languages[l].grammar.is_some());
    let is_code = |f: &&ProjectFile| f.kind != "configuracion" && !is_test(f) && f.points_to.is_none() && declares(f);
    let mut tests: BTreeMap<&str, BTreeSet<&str>> = rules.own(p).filter(is_code).map(|f| (f.path.as_str(), BTreeSet::new())).collect();

    let imports = Imports::new(p, tests.keys().copied())?;
    let ran: BTreeSet<&str> = v.suites.iter().flat_map(|s| &s.tests).filter_map(|t| t.file.as_deref()).collect();
    let inside = ran.iter().map(|path| (*path, *path));
    let named = p.connections.iter().filter(|c| p.files.get(&c.from).is_some_and(is_test)).map(|c| (c.to.as_str(), c.from.as_str()));
    let brought = p.files.values().filter(|f| is_test(f)).flat_map(|f| imports.of(f).into_iter().map(|path| (path, f.path.as_str())));
    for (path, test) in inside.chain(named).chain(brought) {
        if let Some(its) = tests.get_mut(path) {
            its.insert(test);
        }
    }

    let modules = rules.modules(p);
    let zone_of = |path: &str| {
        let folders = paths::ancestry(paths::folder(path));
        let module = folders.iter().filter(|f| !f.is_empty() && modules.contains(*f)).max_by_key(|f| f.len());
        module.or_else(|| folders.iter().find(|f| !f.is_empty() && !f.contains('/'))).cloned().unwrap_or_default()
    };
    let tied: BTreeSet<&str> = tests.values().flatten().copied().collect();
    let mut zones: BTreeMap<String, CareZone> = BTreeMap::new();
    for (path, its) in &tests {
        let file = CaredFile { path: path.to_string(), tests: its.iter().map(|t| t.to_string()).collect() };
        zones.entry(zone_of(path)).or_default().files.push(file);
    }
    for path in ran.difference(&tied) {
        zones.entry(zone_of(path)).or_default().apart.push(path.to_string());
    }
    Ok(zones
        .into_iter()
        .map(|(folder, z)| CareZone { folder: if modules.contains(&folder) { folder } else { deepest(folder, &z) }, ..z })
        .collect())
}

/// A folder of the root may only be on the way to where the files are.
fn deepest(folder: String, z: &CareZone) -> String {
    let folders = || z.files.iter().map(|f| &f.path).chain(&z.apart).map(|path| paths::folder(path));
    let Some(first) = folders().next().filter(|_| !folder.is_empty()) else { return folder };
    let all = paths::ancestry(first);
    let holds = |f: &&String| folders().all(|x| x == f.as_str() || paths::inside(x, f));
    all.iter().filter(holds).max_by_key(|f| f.len()).cloned().unwrap_or(folder)
}

struct Imports<'a> {
    p: &'a Project,
    code: BTreeSet<&'a str>,
    /// Where each name is, in each family of languages: the one of a file, or of something that it declares.
    names: BTreeMap<(&'a str, &'a str), BTreeSet<&'a str>>,
    patterns: BTreeMap<&'a str, Vec<Regex>>,
}

impl<'a> Imports<'a> {
    fn new(p: &'a Project, code: impl Iterator<Item = &'a str>) -> Result<Self, Error> {
        let mut all = Self { p, code: code.collect(), names: BTreeMap::new(), patterns: BTreeMap::new() };
        for path in &all.code {
            let family = family(p, p.files[*path].language.as_deref().unwrap_or_default());
            let declared = p.classes.get(*path).into_iter().flatten().map(|c| c.name.as_str());
            for name in declared.chain(name_of(path)) {
                all.names.entry((family, name)).or_default().insert(path);
            }
        }
        for (id, l) in &p.config.languages {
            let read = |t: &String| RegexBuilder::new(t).multi_line(true).build();
            let patterns = l.imports.iter().map(read).collect::<Result<Vec<_>, _>>();
            let fail = |e| Error::Config(say!("`importa` de {} no se entiende: {e}", "Can't understand `importa` of {}: {e}", l.name));
            all.patterns.insert(id, patterns.map_err(fail)?);
        }
        Ok(all)
    }

    /// The code that a test brings.
    fn of(&self, test: &'a ProjectFile) -> BTreeSet<&'a str> {
        let language = test.language.as_deref().unwrap_or_default();
        let (Some(patterns), Ok(file)) = (self.patterns.get(language).filter(|x| !x.is_empty()), self.p.read(&test.path)) else {
            return BTreeSet::new();
        };
        let taken = patterns.iter().flat_map(|x| x.captures_iter(&file.text));
        let texts = taken.flat_map(|c| c.iter().skip(1).flatten().map(|m| m.as_str()).collect::<Vec<_>>());
        texts.flat_map(|text| self.brought(text, paths::folder(&test.path), family(self.p, language))).collect()
    }

    fn brought(&self, text: &str, folder: &str, family: &'a str) -> Vec<&'a str> {
        if text.starts_with("./") || text.starts_with("../") {
            return self.beside(text, folder).into_iter().collect();
        }
        let words = |t: &str| t.split(|c: char| !c.is_alphanumeric() && c != '_' && c != '-').map(String::from).collect::<Vec<_>>();
        let around = words(text);
        // In a path, what goes before is only where it is.
        let wanted = if text.contains('/') { vec![stem(text).to_string()] } else { around.clone() };
        let find = |w: &String| self.names.get(&(family, w.as_str())).map(|found| one_of(found, &around));
        wanted.iter().filter_map(find).flatten().collect()
    }

    /// `./specs`, `./specs.ts` or `./specs/index.ts`. What is compiled may be written with another extension.
    fn beside(&self, text: &str, folder: &str) -> Option<&'a str> {
        let whole = paths::join(folder, text)?;
        let bare = |path: &str| path.strip_suffix(paths::name(path)).unwrap_or_default().to_string() + stem(path);
        let find = |is: &dyn Fn(&str) -> bool| self.code.iter().copied().find(|c| is(c));
        find(&|c| c == whole)
            .or_else(|| find(&|c| bare(c) == whole))
            .or_else(|| find(&|c| bare(c) == bare(&whole)))
            .or_else(|| find(&|c| bare(c) == format!("{whole}/index")))
    }
}

/// How others call a file. Some are called as their folder, and others are the start of everything.
fn name_of(path: &str) -> Option<&str> {
    match stem(path) {
        "mod" | "index" | "__init__" => Some(paths::name(paths::folder(path))).filter(|n| !n.is_empty()),
        "lib" | "main" => None,
        name => Some(name),
    }
}

/// If several are called the same, the one whose folder is also said. `x.h` and `x.c` are two halves of one.
fn one_of<'a>(found: &BTreeSet<&'a str>, around: &[String]) -> Vec<&'a str> {
    let halves = || {
        let names: BTreeSet<_> = found.iter().map(|f| stem(f)).collect();
        let files: BTreeSet<_> = found.iter().map(|f| paths::name(f)).collect();
        names.len() == 1 && files.len() == found.len()
    };
    if found.len() == 1 || halves() {
        return found.iter().copied().collect();
    }
    let said = |f: &&&str| around.iter().any(|w| w == paths::name(paths::folder(f)));
    match found.iter().filter(said).collect::<Vec<_>>()[..] {
        [only] => vec![only],
        _ => vec![],
    }
}
