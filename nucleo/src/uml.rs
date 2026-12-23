//! Lee clases de un archivo de código, sin ejecutarlo. Qué se busca está en `config/lenguajes`.

use crate::config::{Config, Lenguaje};
use crate::modelo::{Clase, Error, Especie, Miembro, Visibilidad};
use std::collections::{BTreeMap, HashMap};
use tree_sitter::{Language, Node, Parser, Query, QueryCursor, StreamingIterator};

pub struct Lector {
    lenguajes: BTreeMap<String, (Language, Query, Lenguaje)>,
}

fn gramatica(nombre: &str) -> Option<Language> {
    Some(match nombre {
        "java" => tree_sitter_java::LANGUAGE.into(),
        "python" => tree_sitter_python::LANGUAGE.into(),
        "typescript" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT.into(),
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX.into(),
        "csharp" => tree_sitter_c_sharp::LANGUAGE.into(),
        _ => return None,
    })
}

impl Lector {
    pub fn nuevo(c: &Config) -> Result<Self, Error> {
        let mut lenguajes = BTreeMap::new();
        for (id, l) in &c.lenguajes {
            let Some(g) = &l.gramatica else { continue };
            let falla = |m: String| Error::Configuracion(format!("lenguaje «{id}»: {m}"));
            let lengua = gramatica(g).ok_or_else(|| falla(format!("no existe la gramática «{g}»")))?;
            let de_otro = l.consulta_de.as_ref().and_then(|o| c.lenguajes.get(o)).and_then(|o| o.consulta.as_ref());
            let texto = l.consulta.as_ref().or(de_otro).ok_or_else(|| falla("falta `consulta`".into()))?;
            let consulta = Query::new(&lengua, texto).map_err(|e| falla(e.to_string()))?;
            lenguajes.insert(id.clone(), (lengua, consulta, l.clone()));
        }
        Ok(Self { lenguajes })
    }

    pub fn sabe(&self, lenguaje: &str) -> bool {
        self.lenguajes.contains_key(lenguaje)
    }

    pub fn clases(&self, lenguaje: &str, texto: &str) -> Vec<Clase> {
        let Some((lengua, consulta, l)) = self.lenguajes.get(lenguaje) else { return vec![] };
        let mut p = Parser::new();
        if p.set_language(lengua).is_err() {
            return vec![];
        }
        let Some(arbol) = p.parse(texto, None) else { return vec![] };
        let nombres = consulta.capture_names();
        let mut clases: Vec<(Node, Clase)> = vec![];
        // Se guardan aparte y se asignan al final, a la clase más cercana que los contiene.
        let mut sueltos: Vec<(usize, Suelto)> = vec![];
        let mut cursor = QueryCursor::new();
        let mut hallazgos = cursor.matches(consulta, arbol.root_node(), texto.as_bytes());
        while let Some(h) = hallazgos.next() {
            let mut partes: HashMap<&str, Node> = HashMap::new();
            for c in h.captures() {
                partes.insert(nombres[c.index as usize], c.node);
            }
            let leer = |n: &str| partes.get(n).map(|n| una_linea(&texto[n.byte_range()]));
            let especie = [
                ("clase", Especie::Clase),
                ("interfaz", Especie::Interfaz),
                ("enumeracion", Especie::Enumeracion),
                ("registro", Especie::Registro),
                ("estructura", Especie::Estructura),
            ]
            .into_iter()
            .find_map(|(n, e)| partes.get(n).map(|nodo| (*nodo, e)));
            if let (Some((nodo, especie)), Some(nombre)) = (especie, leer("nombre")) {
                let linea = partes["nombre"].start_position().row + 1;
                clases.push((nodo, Clase { nombre, especie, linea, hereda: vec![], campos: vec![], metodos: vec![] }));
            } else if let Some(n) = partes.get("hereda") {
                sueltos.push((n.start_byte(), Suelto::Hereda(una_linea(&texto[n.byte_range()]))));
            } else if let (Some(n), Some(nombre)) = (partes.get("campo"), leer("campo.nombre")) {
                let v = visibilidad(l, &texto[n.start_byte()..partes["campo.nombre"].start_byte()], &nombre);
                sueltos
                    .push((n.start_byte(), Suelto::Campo(Miembro { visibilidad: v, nombre, parametros: None, tipo: leer("campo.tipo") })));
            } else if let (Some(n), Some(nombre)) = (partes.get("metodo"), leer("metodo.nombre")) {
                let v = visibilidad(l, &texto[n.start_byte()..partes["metodo.nombre"].start_byte()], &nombre);
                let parametros = leer("metodo.parametros").map(|p| sin_omitidos(&p, &l.omitir_parametros));
                sueltos.push((n.start_byte(), Suelto::Metodo(Miembro { visibilidad: v, nombre, parametros, tipo: leer("metodo.tipo") })));
            }
        }
        sueltos.sort_by_key(|(pos, _)| *pos);
        for (pos, s) in sueltos {
            let Some((nodo, clase)) =
                clases.iter_mut().filter(|(n, _)| n.byte_range().contains(&pos)).min_by_key(|(n, _)| n.byte_range().len())
            else {
                continue;
            };
            // En una interfaz todo es público, aunque no se escriba.
            let publica = clase.especie == Especie::Interfaz || (clase.especie == Especie::Registro && nodo.kind() == "record_declaration");
            match s {
                Suelto::Hereda(t) => clase.hereda.push(t),
                Suelto::Campo(mut m) => {
                    if publica {
                        m.visibilidad = Visibilidad::Publico;
                    }
                    if !clase.campos.iter().any(|c| c.nombre == m.nombre) {
                        clase.campos.push(m);
                    }
                }
                Suelto::Metodo(mut m) => {
                    if publica {
                        m.visibilidad = Visibilidad::Publico;
                    }
                    clase.metodos.push(m);
                }
            }
        }
        clases.sort_by_key(|(_, c)| c.linea);
        clases.into_iter().map(|(_, c)| c).collect()
    }
}

enum Suelto {
    Hereda(String),
    Campo(Miembro),
    Metodo(Miembro),
}

fn una_linea(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn visibilidad(l: &Lenguaje, antes: &str, nombre: &str) -> Visibilidad {
    if nombre.starts_with('#') || (l.guion_es_privado && nombre.starts_with('_') && !nombre.ends_with("__")) {
        return Visibilidad::Privado;
    }
    antes
        .split(|c: char| !c.is_alphanumeric())
        .find_map(|p| match p {
            "public" => Some(Visibilidad::Publico),
            "protected" => Some(Visibilidad::Protegido),
            "internal" => Some(Visibilidad::Paquete),
            "private" => Some(Visibilidad::Privado),
            _ => None,
        })
        .or(l.visibilidad)
        .unwrap_or(Visibilidad::Publico)
}

fn sin_omitidos(parametros: &str, omitir: &[String]) -> String {
    let dentro = parametros.trim_start_matches('(').trim_end_matches(')');
    match dentro.split_once(',') {
        Some((p, resto)) if omitir.iter().any(|o| o == p.trim()) => format!("({})", resto.trim()),
        None if omitir.iter().any(|o| o == dentro.trim()) => "()".into(),
        _ => parametros.to_string(),
    }
}
