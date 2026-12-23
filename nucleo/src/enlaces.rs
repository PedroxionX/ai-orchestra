//! Lee Markdown: enlaces, rutas mencionadas e importaciones `@ruta`.

use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};
use std::ops::Range;

#[derive(Debug, Default, PartialEq)]
pub struct Analisis {
    /// Enlaces de Markdown: si no llevan a nada, están rotos.
    pub enlaces: Vec<(String, usize)>,
    /// Rutas escritas en el texto o como código: solo cuentan si existen.
    pub rutas: Vec<(String, usize)>,
    /// `@ruta`, fuera de código y de comentarios.
    pub importaciones: Vec<(String, usize)>,
    /// El texto como lo recibe el agente: sin encabezado de datos ni comentarios.
    pub limpio: String,
}

pub fn analizar(texto: &str) -> Analisis {
    let mut a = Analisis::default();
    let saltos: Vec<usize> = texto.match_indices('\n').map(|(i, _)| i).collect();
    let linea = |pos: usize| saltos.partition_point(|&s| s < pos) + 1;
    let mut codigo: Vec<Range<usize>> = vec![];
    let mut sin_revisar: Vec<Range<usize>> = vec![];
    let mut quitar: Vec<Range<usize>> = vec![];
    let mut datos = None;

    for (evento, r) in Parser::new_ext(texto, Options::ENABLE_YAML_STYLE_METADATA_BLOCKS | Options::ENABLE_TABLES).into_offset_iter() {
        match evento {
            Event::Start(Tag::Link { link_type, dest_url, .. } | Tag::Image { link_type, dest_url, .. }) => {
                if !matches!(link_type, LinkType::Email | LinkType::Autolink) {
                    a.enlaces.push((dest_url.to_string(), linea(r.start)));
                }
                sin_revisar.push(r);
            }
            Event::Start(Tag::CodeBlock(_)) => sin_revisar.push(r),
            Event::Code(_) => codigo.push(r),
            Event::Start(Tag::HtmlBlock) => {
                let bloque = texto[r.clone()].trim();
                if bloque.starts_with("<!--") && bloque.ends_with("-->") {
                    quitar.push(r.clone());
                }
                sin_revisar.push(r);
            }
            Event::InlineHtml(_) => sin_revisar.push(r),
            Event::Start(Tag::MetadataBlock(_)) => datos = Some(r.start),
            Event::End(TagEnd::MetadataBlock(_)) => {
                let bloque = datos.take().unwrap_or(r.start)..r.end;
                quitar.push(bloque.clone());
                sin_revisar.push(bloque);
            }
            _ => {}
        }
    }

    let en = |v: &[Range<usize>], pos: usize| v.iter().any(|r| r.contains(&pos));
    for (inicio, palabra) in palabras(texto) {
        if en(&sin_revisar, inicio) {
            continue;
        }
        if !en(&codigo, inicio)
            && let Some(ruta) = importacion(texto, inicio, &palabra)
        {
            a.importaciones.push((ruta, linea(inicio)));
            continue;
        }
        let adorno = |c: char| "()[]\"'`,;:*«»!?<>".contains(c);
        let limpia = palabra.trim_start_matches(adorno).trim_end_matches(|c| adorno(c) || c == '.');
        if parece_ruta(limpia) {
            a.rutas.push((limpia.to_string(), linea(inicio)));
        }
    }

    let mut desde = 0;
    for r in quitar {
        a.limpio.push_str(&texto[desde..r.start.max(desde)]);
        desde = r.end.max(desde);
    }
    a.limpio.push_str(&texto[desde..]);
    a.limpio = a.limpio.trim().to_string();
    a
}

/// Palabras separadas por espacios, con su posición. `\ ` no separa.
fn palabras(texto: &str) -> Vec<(usize, String)> {
    let mut v = vec![];
    let mut inicio = None;
    let mut escapado = false;
    for (i, c) in texto.char_indices() {
        if c.is_whitespace() && !(escapado && c == ' ') {
            if let Some(s) = inicio.take() {
                v.push((s, texto[s..i].to_string()));
            }
        } else if inicio.is_none() {
            inicio = Some(i);
        }
        escapado = c == '\\' && !escapado;
    }
    if let Some(s) = inicio {
        v.push((s, texto[s..].to_string()));
    }
    v
}

/// `@ruta` al inicio de una palabra. Descarta menciones a personas y paquetes como `@types/node`.
fn importacion(texto: &str, inicio: usize, palabra: &str) -> Option<String> {
    let sin_abrir = palabra.trim_start_matches(['(', '"', '\'']);
    let ruta = sin_abrir.strip_prefix('@')?;
    if texto[..inicio].ends_with('\\') {
        return None;
    }
    let ruta = ruta.replace("\\ ", " ");
    let ruta = ruta.trim_end_matches([')', '"', '\'', ',', ';', ':', '.', '!', '?']);
    let con_extension = crate::config::extension(ruta).is_some_and(|e| e.len() <= 8 && e.chars().all(char::is_alphanumeric));
    let explicita = ["./", "../", "~/", "/"].iter().any(|p| ruta.starts_with(p)) && ruta.len() > 2;
    (con_extension || explicita).then(|| ruta.to_string())
}

fn parece_ruta(p: &str) -> bool {
    let caracteres = p.chars().all(|c| c.is_alphanumeric() || matches!(c, '/' | '.' | '-' | '_' | '~' | '@'));
    caracteres && (p.contains('/') || crate::config::extension(p).is_some_and(|e| e.chars().any(char::is_alphabetic)))
}

/// Los patrones de `paths` en el encabezado de una regla. `None` si no tiene.
pub fn rutas_de_regla(texto: &str) -> Option<Vec<String>> {
    let resto = texto.trim_start_matches('\u{feff}').strip_prefix("---")?;
    let fin = resto.find("\n---")?;
    let mut lineas = resto[..fin].lines();
    let quitar = |s: &str| s.trim().trim_matches(['"', '\'']).to_string();
    let valor = lineas.by_ref().find_map(|l| l.strip_prefix("paths:"))?.trim().to_string();
    let lista: Vec<String> = if valor.is_empty() {
        lineas.map_while(|l| l.trim_start().strip_prefix('-').map(quitar)).collect()
    } else {
        let v = valor.trim_start_matches('[').trim_end_matches(']').trim_matches(['"', '\'']);
        separar_por_comas(v).iter().map(|s| quitar(s)).collect()
    };
    let lista: Vec<String> = lista.into_iter().filter(|p| !p.is_empty()).collect();
    (!lista.is_empty()).then_some(lista)
}

/// Separa por comas, sin partir `{ts,tsx}`.
fn separar_por_comas(s: &str) -> Vec<String> {
    let (mut v, mut actual, mut nivel) = (vec![], String::new(), 0);
    for c in s.chars() {
        match c {
            '{' => nivel += 1,
            '}' => nivel -= 1,
            ',' if nivel == 0 => {
                v.push(std::mem::take(&mut actual));
                continue;
            }
            _ => {}
        }
        actual.push(c);
    }
    v.push(actual);
    v
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn importa_solo_fuera_de_codigo_y_comentarios() {
        let a = analizar(
            "Lee @docs/guia.md y @README.md.\n\n`@no.md`\n\n```\n@tampoco.md\n```\n\n<!-- @oculto.md -->\n\nCon espacio @Design\\ Docs/api.md\n",
        );
        let rutas: Vec<_> = a.importaciones.iter().map(|(r, l)| (r.as_str(), *l)).collect();
        assert_eq!(rutas, [("docs/guia.md", 1), ("README.md", 1), ("Design Docs/api.md", 11)]);
        assert!(!a.limpio.contains("oculto"));
        assert!(a.limpio.contains("@tampoco.md"));
    }

    #[test]
    fn personas_correos_y_paquetes_no_son_importaciones() {
        let a = analizar("Pregunta a @ana o a equipo@ejemplo.com. Usa @types/node.");
        assert!(a.importaciones.is_empty(), "{:?}", a.importaciones);
    }

    #[test]
    fn enlaces_y_rutas_con_su_linea() {
        let a = analizar("# Uno\n\n[guía](docs/a.md#parte) y `docs/b.md`.\nver servicios/cobros/.\n");
        assert_eq!(a.enlaces, [("docs/a.md#parte".to_string(), 3)]);
        assert_eq!(a.rutas, [("docs/b.md".to_string(), 3), ("servicios/cobros/".to_string(), 4)]);
    }

    #[test]
    fn rutas_de_regla_en_todas_sus_formas() {
        let r = |s: &str| rutas_de_regla(s);
        assert_eq!(
            r("---\npaths:\n  - \"src/**/*.{ts,tsx}\"\n  - 'lib/*.ts'\n---\nx"),
            Some(vec!["src/**/*.{ts,tsx}".into(), "lib/*.ts".into()])
        );
        assert_eq!(r("---\npaths: src/*.{a,b}, docs/*.md\n---\n"), Some(vec!["src/*.{a,b}".into(), "docs/*.md".into()]));
        assert_eq!(r("---\npaths: [\"a.md\", \"b.md\"]\n---\n"), Some(vec!["a.md".into(), "b.md".into()]));
        assert_eq!(r("---\ntitulo: x\n---\n"), None);
        assert_eq!(r("# Sin encabezado"), None);
    }
}
