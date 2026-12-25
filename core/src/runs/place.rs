//! Which file of the project each test is in. A tool says it in its own way, and some only say the name of a class.

use super::report::{Binary, From, Reported, Unloaded};
use crate::model::ProjectFile;
use crate::paths;
use crate::project::{Project, with_slashes};
use std::cell::OnceCell;
use std::collections::BTreeMap;
use std::path::Path;

pub(super) struct Places<'a> {
    p: &'a Project,
    /// Where it was run.
    here: &'a str,
    code: Vec<&'a ProjectFile>,
    packages: Vec<Package>,
    /// The files of Rust that have each function.
    functions: OnceCell<BTreeMap<String, Vec<&'a str>>>,
}

struct Package {
    folder: String,
    /// As its programs are called: the package, its library and its other programs.
    names: Vec<String>,
}

impl<'a> Places<'a> {
    pub fn new(p: &'a Project, here: &'a str) -> Self {
        let code = p.files.values().filter(|f| f.language.is_some() && f.points_to.is_none()).collect();
        let manifests = p.files.keys().filter(|r| paths::name(r) == "Cargo.toml");
        let packages = manifests.filter_map(|r| Package::read(paths::folder(r), &p.read(r).ok()?.text)).collect();
        Self { p, here, code, packages, functions: OnceCell::new() }
    }

    /// Its file, if it is known, and its name inside it. Without a file, the name says where it comes from.
    pub fn of(&self, t: &Reported) -> (Option<String>, String) {
        match &t.from {
            From::Class { class, file } => {
                let given = file.as_ref().and_then(|f| self.path(f));
                // What isn't the file is the class or the group that the test is in.
                let (path, inside) = match self.class(class) {
                    Some((path, inside)) if given.as_ref().is_none_or(|g| *g == path) => (Some(path), inside),
                    _ => (given, class.clone()),
                };
                (path, if inside.is_empty() { t.name.clone() } else { format!("{inside} > {}", t.name) })
            }
            From::Binary(b) => {
                let file = self.rust(b, &t.name);
                let whose = b.package.as_ref().unwrap_or(&b.name);
                let name = if file.is_some() || whose.is_empty() { t.name.clone() } else { format!("{whose} > {}", t.name) };
                (file, name)
            }
            From::Docs => {
                let (file, item) = t.name.split_once(" - ").unwrap_or((&t.name, ""));
                // Its line changes with anything that is written above.
                let item = item.split("(line ").next().unwrap_or_default().trim();
                (self.path(file), if item.is_empty() { "doc".into() } else { format!("doc {item}") })
            }
        }
    }

    pub fn broken(&self, b: &Unloaded) -> Option<String> {
        self.path(&b.file).or_else(|| Some(self.class(&b.file)?.0))
    }

    /// A path as a tool writes it: whole, or from any folder between where it was run and the root.
    fn path(&self, text: &str) -> Option<String> {
        let text = text.strip_prefix("file://").unwrap_or(text);
        let exists = |r: String| self.p.files.contains_key(&r).then_some(r);
        if text.is_empty() {
            return None;
        }
        if Path::new(text).is_absolute() {
            let real = Path::new(text).canonicalize().unwrap_or_else(|_| text.into());
            return exists(with_slashes(real.strip_prefix(self.p.root()).ok()?));
        }
        let text = text.replace('\\', "/");
        paths::ancestry(self.here).into_iter().rev().find_map(|folder| exists(paths::join(&folder, &text)?))
    }

    /// `tests.test_calc.TestCosa` is the class `TestCosa` in `tests/test_calc.py`.
    fn class(&self, class: &str) -> Option<(String, String)> {
        if class.is_empty() {
            return None;
        }
        if let Some(path) = self.path(class) {
            return Some((path, String::new()));
        }
        let parts: Vec<&str> = class.split(['.', '$', '\\', '/']).filter(|t| !t.is_empty()).collect();
        let stem = |f: &&ProjectFile| f.path.rsplit_once('.').map_or(f.path.clone(), |(s, _)| s.into());
        let near = |f: &&&ProjectFile| paths::inside(&f.path, self.here);
        for n in (1..=parts.len()).rev() {
            let wanted = parts[..n].join("/");
            let ends = |f: &&&ProjectFile| stem(f).strip_suffix(&wanted).is_some_and(|rest| rest.is_empty() || rest.ends_with('/'));
            if let Some(f) = only(self.code.iter().filter(near).filter(ends)) {
                return Some((f.path.clone(), parts[n..].join(" > ")));
            }
        }
        // Kotlin and others don't need a folder for each package.
        (0..parts.len()).rev().find_map(|i| {
            let named = |f: &&&ProjectFile| paths::name(&stem(f)) == parts[i];
            let f = only(self.code.iter().filter(near).filter(named))?;
            Some((f.path.clone(), parts[i + 1..].join(" > ")))
        })
    }

    fn rust(&self, b: &Binary, test: &str) -> Option<String> {
        let function = test.rsplit("::").next().unwrap_or(test);
        if b.source.is_empty() {
            return only(self.functions().get(function)?.iter()).map(|r| r.to_string());
        }
        let has = |package: &&Package| self.p.files.contains_key(&at(&package.folder, &b.source));
        let named = |package: &&Package| match &b.package {
            Some(n) => package.names.first() == Some(n),
            None => b.unit && package.names.iter().any(|n| n.replace('-', "_") == b.name.replace('-', "_")),
        };
        let candidates: Vec<&Package> = self.packages.iter().filter(has).collect();
        let package = only(candidates.iter().filter(|x| named(x))).or_else(|| only(candidates.iter())).copied();
        let Some(package) = package else {
            // Several have a file called the same: the one with that function.
            let with = |r: &&&str| candidates.iter().any(|c| at(&c.folder, &b.source) == ***r);
            return only(self.functions().get(function)?.iter().filter(with)).map(|r| r.to_string());
        };
        let main = at(&package.folder, &b.source);
        // `a::b::tests::name` can be in `a/b/tests.rs`, in `a/b.rs`, in `a/b/mod.rs`…
        let modules: Vec<&str> = test.split("::").collect();
        let modules = &modules[..modules.len().saturating_sub(1)];
        let inside = (1..=modules.len()).rev().find_map(|n| {
            let path = at(paths::folder(&main), &modules[..n].join("/"));
            [format!("{path}.rs"), format!("{path}/mod.rs")].into_iter().find(|r| self.p.files.contains_key(r))
        });
        Some(inside.unwrap_or(main))
    }

    fn functions(&self) -> &BTreeMap<String, Vec<&'a str>> {
        self.functions.get_or_init(|| {
            let mut all: BTreeMap<String, Vec<&str>> = BTreeMap::new();
            for f in self.code.iter().filter(|f| f.language.as_deref() == Some("rust")) {
                let text = self.p.read(&f.path).map(|l| l.text).unwrap_or_default();
                for part in text.split("fn ").skip(1) {
                    let name: String = part.chars().take_while(|c| c.is_alphanumeric() || *c == '_').collect();
                    let files = all.entry(name).or_default();
                    if files.last() != Some(&f.path.as_str()) {
                        files.push(&f.path);
                    }
                }
            }
            all
        })
    }
}

impl Package {
    fn read(folder: &str, text: &str) -> Option<Self> {
        let data: toml::Table = toml::from_str(text).ok()?;
        let name = |t: &toml::Value| Some(t.get("name")?.as_str()?.to_string());
        let mut names = vec![name(data.get("package")?)?];
        names.extend(data.get("lib").and_then(name));
        names.extend(data.get("bin").and_then(|b| b.as_array()).into_iter().flatten().filter_map(name));
        Some(Self { folder: folder.into(), names })
    }
}

/// If there are several it isn't known which one it is.
fn only<T>(mut found: impl Iterator<Item = T>) -> Option<T> {
    found.next().filter(|_| found.next().is_none())
}

fn at(folder: &str, path: &str) -> String {
    if folder.is_empty() { path.into() } else { format!("{folder}/{path}") }
}

/// The first line of this file that the tool names: `ReservaTest.java:5`, `src/a.rs:8:43`.
pub(super) fn line_in(file: &str, text: &str) -> Option<usize> {
    // Another folder may have a file with the same name: first with as much of the path as possible.
    let mut wanted = file;
    loop {
        let mark = format!("{wanted}:");
        let after = |(at, _): (usize, &str)| {
            let alone = !text[..at].ends_with(|c: char| c.is_alphanumeric() || matches!(c, '_' | '-' | '.'));
            let digits: String = text[at + mark.len()..].chars().take_while(char::is_ascii_digit).collect();
            digits.parse().ok().filter(|_| alone)
        };
        let found = text.match_indices(&mark).find_map(after);
        match (found, wanted.split_once('/')) {
            (None, Some((_, rest))) => wanted = rest,
            _ => return found,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::line_in;

    #[test]
    fn the_line_is_the_one_of_its_own_file() {
        let text = "at Otra.java:9\n at com.x.ReservaTest.a(ReservaTest.java:5)\n at ReservaTest.java:88";
        assert_eq!(line_in("src/test/ReservaTest.java", text), Some(5));
        assert_eq!(line_in("uno/src/lib.rs", "/rustc/x/src/lib.rs:99:1 and uno/src/lib.rs:8:43"), Some(8));
        assert_eq!(line_in("a/test_a.py", "my_test_a.py:3 nothing else"), None);
    }
}
