//! Reads what a code file declares, without running it: its structure, and its classes for UML.
//! What to look for in each language is in `config/lenguajes`.

use crate::config::{Config, LanguageConfig};
use crate::language::{say, spoken};
use crate::model::{Class, ClassKind, Error, Member, Visibility};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, LazyLock, Mutex};
use tree_sitter::{Language, Node, Parser, Query, QueryCursor, StreamingIterator};
use ts_rs::TS;

/// More than this is generated code, and nobody would read it as a list.
const MAX_SYMBOLS: usize = 2000;
const MAX_LABEL: usize = 200;

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Structure {
    pub symbols: Vec<Symbol>,
    /// It has more than what is listed.
    pub cut: bool,
}

/// Something a file declares, with what is inside of it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Symbol {
    pub kind: SymbolKind,
    /// `None` when the language does not say it here.
    pub visibility: Option<Visibility>,
    /// Name, types of the parameters and type: `at(&str, &str) -> String`.
    pub label: String,
    pub line: usize,
    pub children: Vec<Symbol>,
}

/// When two patterns match the same name, the first kind of this list wins.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SymbolKind {
    Enum,
    Record,
    Interface,
    Struct,
    Class,
    Implementation,
    Module,
    Type,
    Variant,
    Function,
    Method,
    Constructor,
    Constant,
    Variable,
    Field,
    /// What it announces, for others to react.
    Signal,
}

impl SymbolKind {
    fn class(self) -> Option<ClassKind> {
        Some(match self {
            Self::Class => ClassKind::Class,
            Self::Interface => ClassKind::Interface,
            Self::Enum => ClassKind::Enum,
            Self::Record => ClassKind::Record,
            Self::Struct => ClassKind::Struct,
            _ => return None,
        })
    }

    /// What is inside belongs to it. In the rest, it is a local that nobody else sees.
    fn contains(self) -> bool {
        self.class().is_some() || matches!(self, Self::Implementation | Self::Module | Self::Variant)
    }

    pub fn word(self) -> &'static str {
        let (spanish, english) = match self {
            Self::Enum => ("enumeración", "enum"),
            Self::Record => ("registro", "record"),
            Self::Interface => ("interfaz", "interface"),
            Self::Struct => ("estructura", "struct"),
            Self::Class => ("clase", "class"),
            Self::Implementation => ("implementación", "implementation"),
            Self::Module => ("módulo", "module"),
            Self::Type => ("tipo", "type"),
            Self::Variant => ("opción", "variant"),
            Self::Function => ("función", "function"),
            Self::Method => ("método", "method"),
            Self::Constructor => ("constructor", "constructor"),
            Self::Constant => ("constante", "constant"),
            Self::Variable => ("variable", "variable"),
            Self::Field => ("campo", "field"),
            Self::Signal => ("señal", "signal"),
        };
        spoken().of(spanish, english)
    }
}

impl Structure {
    /// The same tree as text: line, who can use it, what it is and its name.
    pub fn text(&self) -> String {
        fn write(out: &mut String, list: &[Symbol], depth: usize) {
            for s in list {
                let sign = s.visibility.map_or(' ', Visibility::sign);
                out.push_str(&format!("{:>5} {}{sign} {} {}\n", s.line, "  ".repeat(depth), s.kind.word(), s.label));
                write(out, &s.children, depth + 1);
            }
        }
        let mut out = String::new();
        write(&mut out, &self.symbols, 0);
        out
    }
}

/// The names of what a query captures, and what each one is.
const CAPTURES: [(&str, SymbolKind); 13] = [
    ("clase", SymbolKind::Class),
    ("interfaz", SymbolKind::Interface),
    ("enumeracion", SymbolKind::Enum),
    ("registro", SymbolKind::Record),
    ("estructura", SymbolKind::Struct),
    ("implementa", SymbolKind::Implementation),
    ("modulo", SymbolKind::Module),
    ("tipo", SymbolKind::Type),
    ("opcion", SymbolKind::Variant),
    ("constante", SymbolKind::Constant),
    ("campo", SymbolKind::Field),
    ("metodo", SymbolKind::Method),
    ("senal", SymbolKind::Signal),
];

pub(crate) struct Reader {
    languages: BTreeMap<String, (Language, Arc<Query>, LanguageConfig)>,
}

/// Preparing a query can take half a second, and a project is read again each time it changes.
static READY: LazyLock<Mutex<Ready>> = LazyLock::new(Mutex::default);
/// By grammar and text of the query.
type Ready = HashMap<(String, String), Arc<Query>>;

fn prepared(grammar: &str, language: &Language, text: &str) -> Result<Arc<Query>, String> {
    let key = (grammar.to_string(), text.to_string());
    let ready = || READY.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(q) = ready().get(&key) {
        return Ok(q.clone());
    }
    let q = Arc::new(Query::new(language, text).map_err(|e| e.to_string())?);
    ready().insert(key, q.clone());
    Ok(q)
}

/// A declaration, while its place in the tree is not known.
struct Found<'t> {
    kind: SymbolKind,
    node: Node<'t>,
    name_node: Node<'t>,
    name: String,
    /// As written, for UML.
    params: Option<String>,
    param_types: Vec<String>,
    type_name: Option<String>,
    data: Option<String>,
    visibility: Option<Visibility>,
    /// The type it belongs to, when it is written outside of it.
    of: Option<String>,
    /// It is a field even though it is written inside a method.
    own: bool,
    captures: usize,
    inherits: Vec<String>,
    children: Vec<usize>,
}

fn grammar(name: &str) -> Option<Language> {
    Some(match name {
        "c" => tree_sitter_c::LANGUAGE.into(),
        "cpp" => tree_sitter_cpp::LANGUAGE.into(),
        "csharp" => tree_sitter_c_sharp::LANGUAGE.into(),
        "dart" => tree_sitter_dart::LANGUAGE.into(),
        "gdscript" => tree_sitter_gdscript::LANGUAGE.into(),
        "go" => tree_sitter_go::LANGUAGE.into(),
        "java" => tree_sitter_java::LANGUAGE.into(),
        "javascript" => tree_sitter_javascript::LANGUAGE.into(),
        "kotlin" => tree_sitter_kotlin_sg::LANGUAGE.into(),
        "php" => tree_sitter_php::LANGUAGE_PHP.into(),
        "python" => tree_sitter_python::LANGUAGE.into(),
        "ruby" => tree_sitter_ruby::LANGUAGE.into(),
        "rust" => tree_sitter_rust::LANGUAGE.into(),
        "swift" => tree_sitter_swift::LANGUAGE.into(),
        "typescript" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX.into(),
        _ => return None,
    })
}

impl Reader {
    /// Only the wanted languages, each one on its own thread.
    pub fn new(c: &Config, wanted: impl Fn(&str) -> bool) -> Result<Self, Error> {
        let prepare = |l: &LanguageConfig, g: &str| -> Result<(Language, Arc<Query>, LanguageConfig), String> {
            let language = grammar(g).ok_or_else(|| say!("no existe la gramática «{g}»", "there is no grammar `{g}`"))?;
            let from_other = l.query_from.as_ref().and_then(|o| c.languages.get(o)).and_then(|o| o.query.as_ref());
            let text = l.query.as_ref().or(from_other).ok_or(say!("falta `consulta`", "`consulta` is missing"))?;
            let query = prepared(g, &language, text)?;
            Ok((language, query, l.clone()))
        };
        std::thread::scope(|s| {
            let prepare = &prepare;
            let tasks: Vec<_> = c
                .languages
                .iter()
                .filter(|(id, _)| wanted(id))
                .filter_map(|(id, l)| Some((id, l, l.grammar.as_deref()?)))
                .map(|(id, l, g)| (id, s.spawn(move || prepare(l, g))))
                .collect();
            let mut languages = BTreeMap::new();
            for (id, task) in tasks {
                let ready = task.join().unwrap_or_else(|_| Err(say!("no se pudo preparar", "it couldn't be prepared")));
                languages.insert(id.clone(), ready.map_err(|m| Error::Config(say!("lenguaje «{id}»: {m}", "language `{id}`: {m}")))?);
            }
            Ok(Self { languages })
        })
    }

    pub fn supports(&self, language: &str) -> bool {
        self.languages.contains_key(language)
    }

    pub fn structure(&self, language: &str, text: &str) -> Structure {
        self.with_tree(language, text, |all, top, l| {
            let mut left = MAX_SYMBOLS;
            let symbols = symbols(all, top, l, &mut left);
            Structure { symbols, cut: all.len() > MAX_SYMBOLS }
        })
        .unwrap_or(Structure { symbols: vec![], cut: false })
    }

    pub fn classes(&self, language: &str, text: &str) -> Vec<Class> {
        self.with_tree(language, text, |all, _, _| classes(all)).unwrap_or_default()
    }

    /// Finds every declaration and puts each one inside the one that contains it.
    fn with_tree<T>(&self, language: &str, text: &str, then: impl FnOnce(&[Found], &[usize], &LanguageConfig) -> T) -> Option<T> {
        let (ts_language, query, l) = self.languages.get(language)?;
        let mut p = Parser::new();
        p.set_language(ts_language).ok()?;
        let tree = p.parse(text, None)?;
        let (mut all, inherits, sections) = find(query, tree.root_node(), text, l);
        let mut top = vec![];
        // The ones that are still open where the next one starts, from the outside in.
        let mut open: Vec<usize> = vec![];
        let mut inherits = inherits.into_iter().peekable();
        for i in 0..all.len() {
            let node = all[i].node;
            while let Some((at, name)) = inherits.next_if(|(at, _)| *at < node.start_byte()) {
                give(&mut all, &open, at, name);
            }
            // `int a, b;` is one node with two names: neither is inside the other.
            open.retain(|&o| all[o].node.end_byte() > node.start_byte() && all[o].node != node);
            let parent = open.iter().rposition(|&o| all[o].kind.contains());
            // Below its container there is a function or a value: it is a local.
            let local = open.len() > parent.map_or(0, |p| p + 1);
            if local && !all[i].own && all[i].kind.class().is_none() {
                // What it has inside is not seen either.
                open.push(i);
                continue;
            }
            let parent = parent.map(|p| open[p]);
            place(&mut all, i, parent, &sections, text, l);
            match parent {
                Some(p) => all[p].children.push(i),
                None => top.push(i),
            }
            open.push(i);
        }
        for (at, name) in inherits {
            give(&mut all, &open, at, name);
        }
        adopt(&mut all, &mut top);
        Some(then(&all, &top, l))
    }
}

type Inherits = Vec<(usize, String)>;
/// What says who can use what comes after it, by the node that contains it.
type Sections<'t> = HashMap<usize, Vec<Node<'t>>>;

/// What is inherited belongs to the closest one that contains it.
fn give(all: &mut [Found], open: &[usize], at: usize, name: String) {
    let owner = open.iter().rfind(|&&o| all[o].kind.contains() && all[o].node.byte_range().contains(&at));
    if let Some(&o) = owner {
        all[o].inherits.push(name);
    }
}

/// Everything the query finds, in the order of the file.
fn find<'t>(query: &Query, root: Node<'t>, text: &str, l: &LanguageConfig) -> (Vec<Found<'t>>, Inherits, Sections<'t>) {
    let names = query.capture_names();
    // By where the name is: several patterns may match the same declaration.
    let mut found: BTreeMap<usize, Found> = BTreeMap::new();
    let (mut inherits, mut sections) = (vec![], Sections::new());
    let mut cursor = QueryCursor::new();
    let mut matches = cursor.matches(query, root, text.as_bytes());
    while let Some(m) = matches.next() {
        let parts: Vec<(&str, Node)> = m.captures().iter().map(|c| (names[c.index as usize], c.node)).collect();
        let part = |n: &str| parts.iter().find(|(name, _)| *name == n).map(|(_, node)| *node);
        if let Some(n) = part("hereda") {
            inherits.push((n.start_byte(), one_line(&text[n.byte_range()])));
        }
        if let Some(n) = part("seccion") {
            sections.entry(n.parent().map_or(0, |p| p.id())).or_default().push(n);
        }
        let Some((capture, kind, node)) = CAPTURES.iter().find_map(|(c, k)| part(c).map(|n| (*c, *k, n))) else { continue };
        let detail = |d: &str| part(&format!("{capture}.{d}"));
        let Some(name_node) = detail("nombre").or_else(|| part("nombre")) else { continue };
        let read = |n: Node| one_line(&text[n.byte_range()]);
        let mut params: Vec<Node> = part(&format!("{capture}.parametros")).into_iter().collect();
        if params.is_empty() {
            // Swift has no list around them.
            params = node.named_children(&mut node.walk()).filter(|n| n.kind() == "parameter").collect();
        }
        let f = Found {
            kind,
            node,
            name_node,
            name: read(name_node).trim_start_matches(':').to_string(),
            params: raw_params(&params, text, kind, l),
            param_types: params
                .iter()
                .flat_map(|n| param_types(*n, text))
                .enumerate()
                .filter(|(i, p)| *i > 0 || !l.omit_params.contains(p))
                .map(|(_, p)| p)
                .collect(),
            type_name: detail("tipo").map(|t| with_marks(t, name_node, text)),
            data: match kind {
                // `impl Trait for Type`, without what is inside.
                SymbolKind::Implementation => text[node.byte_range()].split('{').next().map(one_line),
                _ => detail("datos").map(read),
            },
            visibility: None,
            of: detail("de").map(|n| bare(&read(n))),
            own: part("propio").is_some(),
            captures: parts.len(),
            inherits: vec![],
            children: vec![],
        };
        let better = |old: &Found| (f.kind, usize::MAX - f.captures) < (old.kind, usize::MAX - old.captures);
        if found.get(&name_node.start_byte()).is_none_or(better) {
            found.insert(name_node.start_byte(), f);
        }
    }
    let mut all: Vec<Found> = found.into_values().collect();
    // On a tie, the wider one goes first: it contains the other.
    all.sort_by_key(|f| (f.node.start_byte(), usize::MAX - f.node.end_byte(), f.name_node.start_byte()));
    inherits.sort();
    (all, inherits, sections)
}

/// Now that its container is known: what it is exactly and who can use it.
fn place(all: &mut [Found], i: usize, parent: Option<usize>, sections: &Sections, text: &str, l: &LanguageConfig) {
    let outside = parent.is_none_or(|p| all[p].kind == SymbolKind::Module);
    let constructor = parent.is_some_and(|p| all[p].name == all[i].name);
    let default = match parent.map(|p| &all[p]) {
        // There everything is public, even if not written.
        Some(p) if p.kind == SymbolKind::Interface || p.node.kind() == "record_declaration" => Some(Visibility::Public),
        Some(p) if p.kind == SymbolKind::Struct && l.struct_visibility.is_some() => l.struct_visibility,
        // What implements an interface is as visible as the interface.
        Some(p) if p.kind == SymbolKind::Implementation && p.node.child_by_field_name("trait").is_some() => None,
        _ => l.visibility,
    };
    let f = &mut all[i];
    f.kind = match f.kind {
        SymbolKind::Method if outside && f.of.is_none() && !f.name.contains("::") => SymbolKind::Function,
        SymbolKind::Method if constructor => SymbolKind::Constructor,
        SymbolKind::Field if outside => SymbolKind::Variable,
        k => k,
    };
    // Written apart from its class: that is where it says it.
    if matches!(f.kind, SymbolKind::Variant | SymbolKind::Implementation) || f.name.contains("::") {
        return;
    }
    let before = &text[f.node.start_byte()..f.name_node.start_byte().max(f.node.start_byte())];
    let beside = f.node.parent().and_then(|p| sections.get(&p.id()));
    let section = beside.and_then(|b| b.iter().rfind(|s| s.start_byte() < f.name_node.start_byte())).map_or("", |s| &text[s.byte_range()]);
    f.visibility = if f.name.starts_with('#') || (l.underscore_is_private && f.name.starts_with('_') && !f.name.ends_with("__")) {
        Some(Visibility::Private)
    } else if l.capital_is_public {
        Some(if f.name.starts_with(char::is_uppercase) { Visibility::Public } else { Visibility::Package })
    } else if let Some(v) = written(before).or_else(|| written(section)) {
        Some(v)
    } else if let (true, Some(words)) = (outside, &l.outside) {
        words.iter().find(|(w, _)| !w.is_empty() && (has(before, w) || has(section, w))).map(|(_, v)| *v).or_else(|| words.get("").copied())
    } else {
        default
    };
}

/// Methods written outside of their type go with it, if it is in the file.
fn adopt(all: &mut [Found], top: &mut Vec<usize>) {
    let owns = |f: &Found| f.kind.class().is_some() || f.kind == SymbolKind::Type;
    let types: HashMap<String, usize> = all.iter().enumerate().filter(|(_, f)| owns(f)).map(|(i, f)| (f.name.clone(), i)).collect();
    top.retain(|&i| {
        let Some(&owner) = all[i].of.as_ref().and_then(|of| types.get(of)) else { return true };
        all[owner].children.push(i);
        all[i].of = None;
        false
    });
}

fn symbols(all: &[Found], list: &[usize], l: &LanguageConfig, left: &mut usize) -> Vec<Symbol> {
    let mut out = vec![];
    for f in list.iter().map(|&i| &all[i]) {
        if *left == 0 {
            break;
        }
        *left -= 1;
        out.push(Symbol {
            kind: f.kind,
            visibility: f.visibility,
            label: label(f, l),
            line: f.name_node.start_position().row + 1,
            children: symbols(all, &f.children, l, left),
        });
    }
    out
}

fn label(f: &Found, l: &LanguageConfig) -> String {
    let mut s = match f.kind {
        SymbolKind::Implementation => f.data.clone().unwrap_or_else(|| f.name.clone()),
        _ => f.of.iter().map(|of| format!("({of}) ")).chain([f.name.clone()]).collect(),
    };
    if f.params.is_some() {
        s.push_str(&format!("({})", f.param_types.join(", ")));
        if let Some(t) = &f.type_name {
            s.push_str(l.returns.as_deref().unwrap_or(": "));
            s.push_str(t);
        }
    } else if f.kind == SymbolKind::Variant {
        s.push_str(f.data.as_deref().unwrap_or(""));
    } else if let Some(t) = &f.type_name {
        s.push_str(&format!(": {t}"));
    }
    if s.chars().count() > MAX_LABEL {
        s = s.chars().take(MAX_LABEL).chain(['…']).collect();
    }
    s
}

fn classes(all: &[Found]) -> Vec<Class> {
    let mut out = vec![];
    let mut apart: HashMap<String, Vec<&Found>> = HashMap::new();
    for f in all.iter().filter(|f| f.kind == SymbolKind::Implementation) {
        apart.entry(bare(&f.name)).or_default().push(f);
    }
    for f in all {
        let Some(kind) = f.kind.class() else { continue };
        let mut c = Class {
            name: f.name.clone(),
            kind,
            line: f.name_node.start_position().row + 1,
            inherits: f.inherits.clone(),
            fields: vec![],
            methods: vec![],
        };
        // Its own things, and what is written apart for it.
        for part in std::iter::once(f).chain(apart.get(&f.name).into_iter().flatten().copied()) {
            if part.kind == SymbolKind::Implementation {
                c.inherits.extend(part.inherits.iter().cloned());
            }
            for m in part.children.iter().map(|&i| &all[i]) {
                let member = || Member {
                    visibility: m.visibility.unwrap_or(Visibility::Public),
                    name: m.name.clone(),
                    params: m.params.clone(),
                    type_name: m.type_name.clone(),
                };
                match m.kind {
                    SymbolKind::Method => c.methods.push(member()),
                    SymbolKind::Field | SymbolKind::Constant if !c.fields.iter().any(|x| x.name == m.name) => c.fields.push(member()),
                    _ => {}
                }
            }
        }
        out.push(c);
    }
    out.sort_by_key(|c| c.line);
    out
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `*Station[T]` and `Station<'_>` are both `Station`.
fn bare(s: &str) -> String {
    s.trim_start_matches(['*', '&', '(']).split(['<', '[', ')']).next().unwrap_or("").trim().to_string()
}

fn has(text: &str, word: &str) -> bool {
    text.split(|c: char| !c.is_alphanumeric()).any(|w| w == word)
}

/// The visibility that the text says, if it does.
fn written(text: &str) -> Option<Visibility> {
    if text.contains("pub(") {
        return Some(Visibility::Package);
    }
    text.split(|c: char| !c.is_alphanumeric()).find_map(|p| match p {
        "public" | "pub" | "open" => Some(Visibility::Public),
        "protected" => Some(Visibility::Protected),
        "internal" => Some(Visibility::Package),
        "private" | "fileprivate" => Some(Visibility::Private),
        _ => None,
    })
}

/// In C and C++ part of the type is next to the name: `char *name[3]`.
fn with_marks(node: Node, name: Node, text: &str) -> String {
    let mut t = one_line(text[node.byte_range()].trim_start_matches(':'));
    if node.end_byte() <= name.start_byte() {
        let marks: String = text[node.end_byte()..name.start_byte()].chars().filter(|c| matches!(c, '*' | '&')).collect();
        if !marks.is_empty() && node.prev_sibling().is_some_and(|q| q.kind() == "type_qualifier" && &text[q.byte_range()] == "const") {
            t.insert_str(0, "const ");
        }
        t.push_str(&marks);
    }
    if let Some(array) = name.parent().filter(|p| p.kind() == "array_declarator") {
        t.push_str(&text[name.end_byte()..array.end_byte()]);
    }
    t
}

fn raw_params(list: &[Node], text: &str, kind: SymbolKind, l: &LanguageConfig) -> Option<String> {
    let read = |n: &Node| one_line(&text[n.byte_range()]);
    let raw = match list {
        // Some languages let you leave out the parentheses.
        [] if kind == SymbolKind::Method => "()".into(),
        [] => return None,
        [one] if text[one.byte_range()].starts_with('(') => read(one),
        many => format!("({})", many.iter().map(read).collect::<Vec<_>>().join(", ")),
    };
    Some(without_omitted(&raw, &l.omit_params))
}

fn without_omitted(params: &str, omit: &[String]) -> String {
    let inside = params.trim_start_matches('(').trim_end_matches(')');
    match inside.split_once(',') {
        Some((p, rest)) if omit.iter().any(|o| o == p.trim()) => format!("({})", rest.trim()),
        None if omit.iter().any(|o| o == inside.trim()) => "()".into(),
        _ => params.to_string(),
    }
}

/// The type of each parameter, or its name if no type is written.
fn param_types(node: Node, text: &str) -> Vec<String> {
    let is_list = text[node.byte_range()].starts_with('(') || node.kind().ends_with("parameters");
    if !is_list {
        return vec![param_type(node, text)];
    }
    let mut cursor = node.walk();
    let mut out = vec![];
    for n in node.named_children(&mut cursor) {
        // Default values and comments are not parameters.
        if n.is_extra() || n.prev_sibling().is_some_and(|p| p.kind() == "=") || n.kind().contains("attribute") {
            continue;
        }
        if n.kind().starts_with("optional_") && n.kind().ends_with("parameters") {
            out.extend(param_types(n, text));
            continue;
        }
        let t = param_type(n, text);
        // In Go, `a, b int` are two.
        let names = n.children_by_field_name("name", &mut n.walk()).count();
        let times = if n.kind() == "parameter_declaration" { names.max(1) } else { 1 };
        out.extend(std::iter::repeat_n(t, times));
    }
    out
}

fn param_type(n: Node, text: &str) -> String {
    let default =
        ["value", "default_value", "right"].iter().find_map(|f| n.child_by_field_name(f)).map_or(n.end_byte(), |d| d.start_byte());
    let whole = text[n.start_byte()..default].trim_end().trim_end_matches('=');
    if let Some(d) = n.child_by_field_name("declarator") {
        // C and C++: everything but the name.
        let mut name = d;
        while let Some(inner) = name.child_by_field_name("declarator").or_else(|| name.named_child(0)) {
            name = inner;
        }
        return one_line(&format!(
            "{} {}",
            &text[n.start_byte()..name.start_byte()],
            text[name.end_byte()..default].trim_end().trim_end_matches('=')
        ))
        .replace(" [", "[")
        .replace(" *", "*")
        .replace(" &", "&")
        .trim()
        .to_string();
    }
    // Java: `int... times`.
    if let Some(name) = n.named_children(&mut n.walk()).find(|c| c.kind() == "variable_declarator") {
        return one_line(&text[n.start_byte()..name.start_byte()]);
    }
    // GDScript writes `:=` when it is worked out from the value.
    if let Some(t) = n.child_by_field_name("type").filter(|t| t.kind() != "inferred_type") {
        return one_line(text[t.byte_range()].trim_start_matches(':'));
    }
    if let Some(t) = n.named_child(0).filter(|t| t.kind() == "type" && n.named_child_count() > 1) {
        return one_line(&text[t.byte_range()]);
    }
    match whole.split_once(':') {
        Some((_, t)) if !t.trim().is_empty() => one_line(t),
        _ => one_line(whole.trim_end_matches(':')),
    }
}
