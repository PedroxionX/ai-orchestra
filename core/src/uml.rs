//! Reads classes from a code file, without running it. What to look for is in `config/lenguajes`.

use crate::config::{Config, LanguageConfig};
use crate::model::{Class, ClassKind, Error, Member, Visibility};
use std::collections::{BTreeMap, HashMap};
use tree_sitter::{Language, Node, Parser, Query, QueryCursor, StreamingIterator};

pub struct ClassReader {
    languages: BTreeMap<String, (Language, Query, LanguageConfig)>,
}

fn grammar(name: &str) -> Option<Language> {
    Some(match name {
        "java" => tree_sitter_java::LANGUAGE.into(),
        "python" => tree_sitter_python::LANGUAGE.into(),
        "typescript" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX.into(),
        "csharp" => tree_sitter_c_sharp::LANGUAGE.into(),
        _ => return None,
    })
}

impl ClassReader {
    pub fn new(c: &Config) -> Result<Self, Error> {
        let mut languages = BTreeMap::new();
        for (id, l) in &c.languages {
            let Some(g) = &l.grammar else { continue };
            let fail = |m: String| Error::Config(format!("lenguaje «{id}»: {m}"));
            let ts_language = grammar(g).ok_or_else(|| fail(format!("no existe la gramática «{g}»")))?;
            let from_other = l.query_from.as_ref().and_then(|o| c.languages.get(o)).and_then(|o| o.query.as_ref());
            let text = l.query.as_ref().or(from_other).ok_or_else(|| fail("falta `consulta`".into()))?;
            let query = Query::new(&ts_language, text).map_err(|e| fail(e.to_string()))?;
            languages.insert(id.clone(), (ts_language, query, l.clone()));
        }
        Ok(Self { languages })
    }

    pub fn supports(&self, language: &str) -> bool {
        self.languages.contains_key(language)
    }

    pub fn classes(&self, language: &str, text: &str) -> Vec<Class> {
        let Some((ts_language, query, l)) = self.languages.get(language) else { return vec![] };
        let mut p = Parser::new();
        if p.set_language(ts_language).is_err() {
            return vec![];
        }
        let Some(tree) = p.parse(text, None) else { return vec![] };
        let names = query.capture_names();
        let mut classes: Vec<(Node, Class)> = vec![];
        // Kept aside and assigned at the end to the closest class that contains them.
        let mut loose: Vec<(usize, Loose)> = vec![];
        let mut cursor = QueryCursor::new();
        let mut matches = cursor.matches(query, tree.root_node(), text.as_bytes());
        while let Some(h) = matches.next() {
            let mut parts: HashMap<&str, Node> = HashMap::new();
            for c in h.captures() {
                parts.insert(names[c.index as usize], c.node);
            }
            let read = |n: &str| parts.get(n).map(|n| one_line(&text[n.byte_range()]));
            let kind = [
                ("clase", ClassKind::Class),
                ("interfaz", ClassKind::Interface),
                ("enumeracion", ClassKind::Enum),
                ("registro", ClassKind::Record),
                ("estructura", ClassKind::Struct),
            ]
            .into_iter()
            .find_map(|(n, e)| parts.get(n).map(|node| (*node, e)));
            if let (Some((node, kind)), Some(name)) = (kind, read("nombre")) {
                let line = parts["nombre"].start_position().row + 1;
                classes.push((node, Class { name, kind, line, inherits: vec![], fields: vec![], methods: vec![] }));
            } else if let Some(n) = parts.get("hereda") {
                loose.push((n.start_byte(), Loose::Inherits(one_line(&text[n.byte_range()]))));
            } else if let (Some(n), Some(name)) = (parts.get("campo"), read("campo.nombre")) {
                let v = visibility(l, &text[n.start_byte()..parts["campo.nombre"].start_byte()], &name);
                loose.push((n.start_byte(), Loose::Field(Member { visibility: v, name, params: None, type_name: read("campo.tipo") })));
            } else if let (Some(n), Some(name)) = (parts.get("metodo"), read("metodo.nombre")) {
                let v = visibility(l, &text[n.start_byte()..parts["metodo.nombre"].start_byte()], &name);
                let params = read("metodo.parametros").map(|p| without_omitted(&p, &l.omit_params));
                loose.push((n.start_byte(), Loose::Method(Member { visibility: v, name, params, type_name: read("metodo.tipo") })));
            }
        }
        loose.sort_by_key(|(pos, _)| *pos);
        for (pos, s) in loose {
            let Some((node, class)) =
                classes.iter_mut().filter(|(n, _)| n.byte_range().contains(&pos)).min_by_key(|(n, _)| n.byte_range().len())
            else {
                continue;
            };
            // In an interface everything is public, even if not written.
            let all_public = class.kind == ClassKind::Interface || (class.kind == ClassKind::Record && node.kind() == "record_declaration");
            match s {
                Loose::Inherits(t) => class.inherits.push(t),
                Loose::Field(mut m) => {
                    if all_public {
                        m.visibility = Visibility::Public;
                    }
                    if !class.fields.iter().any(|c| c.name == m.name) {
                        class.fields.push(m);
                    }
                }
                Loose::Method(mut m) => {
                    if all_public {
                        m.visibility = Visibility::Public;
                    }
                    class.methods.push(m);
                }
            }
        }
        classes.sort_by_key(|(_, c)| c.line);
        classes.into_iter().map(|(_, c)| c).collect()
    }
}

enum Loose {
    Inherits(String),
    Field(Member),
    Method(Member),
}

fn one_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn visibility(l: &LanguageConfig, before: &str, name: &str) -> Visibility {
    if name.starts_with('#') || (l.underscore_is_private && name.starts_with('_') && !name.ends_with("__")) {
        return Visibility::Private;
    }
    before
        .split(|c: char| !c.is_alphanumeric())
        .find_map(|p| match p {
            "public" => Some(Visibility::Public),
            "protected" => Some(Visibility::Protected),
            "internal" => Some(Visibility::Package),
            "private" => Some(Visibility::Private),
            _ => None,
        })
        .or(l.visibility)
        .unwrap_or(Visibility::Public)
}

fn without_omitted(params: &str, omit: &[String]) -> String {
    let inside = params.trim_start_matches('(').trim_end_matches(')');
    match inside.split_once(',') {
        Some((p, rest)) if omit.iter().any(|o| o == p.trim()) => format!("({})", rest.trim()),
        None if omit.iter().any(|o| o == inside.trim()) => "()".into(),
        _ => params.to_string(),
    }
}
