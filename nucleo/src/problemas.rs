//! Qué está mal en las guías de un proyecto, y cómo se arregla.

use crate::claude;
use crate::modelo::*;
use crate::proyecto::Proyecto;
use crate::rutas;
use std::collections::{BTreeMap, BTreeSet};

pub fn buscar(p: &Proyecto) -> Vec<Problema> {
    let mut v = vec![];
    enlaces_rotos(p, &mut v);
    circulos(p, &mut v);
    guias_sin_leer(p, &mut v);
    carpetas_sin_guia(p, &mut v);
    guias_sin_menciones(p, &mut v);
    v.sort_by(|a, b| (a.gravedad, a.clase, &a.ruta, a.linea).cmp(&(b.gravedad, b.clase, &b.ruta, b.linea)));
    v
}

fn enlaces_rotos(p: &Proyecto, v: &mut Vec<Problema>) {
    for c in p.conexiones.iter().filter(|c| c.estado == Estado::NoExiste) {
        let parecido = p.archivos.keys().find(|r| rutas::nombre(r) == rutas::nombre(&c.a));
        v.push(Problema {
            clase: ClaseProblema::EnlaceRoto,
            gravedad: Gravedad::Error,
            ruta: c.de.clone(),
            linea: c.linea,
            mensaje: format!("Apunta a `{}`, que no existe.", c.a),
            solucion: match parecido {
                Some(r) => format!("Hay un archivo con ese nombre en `{r}`. Corrige la ruta."),
                None => "Corrige la ruta, crea el archivo o quita el enlace.".into(),
            },
        });
    }
}

fn circulos(p: &Proyecto, v: &mut Vec<Problema>) {
    let mut importa: BTreeMap<&str, Vec<&Conexion>> = BTreeMap::new();
    for c in p.conexiones.iter().filter(|c| c.clase == ClaseConexion::Importa) {
        importa.entry(&c.de).or_default().push(c);
    }
    let mut reportados: BTreeSet<Vec<&str>> = BTreeSet::new();
    for inicio in importa.keys() {
        let mut camino = vec![*inicio];
        seguir(&importa, &mut camino, &mut |camino, cierre| {
            // El mismo círculo se encuentra desde cada uno de sus archivos.
            let mut quienes = camino.to_vec();
            quienes.sort_unstable();
            if reportados.insert(quienes) {
                let pasos: Vec<&str> = camino.iter().copied().chain([camino[0]]).collect();
                v.push(Problema {
                    clase: ClaseProblema::ImportacionEnCirculo,
                    gravedad: Gravedad::Error,
                    ruta: cierre.de.clone(),
                    linea: cierre.linea,
                    mensaje: format!("Se importa en círculo: {}.", pasos.join(" → ")),
                    solucion: "Quita una de esas importaciones.".into(),
                });
            }
        });
    }
}

fn seguir<'a>(
    importa: &BTreeMap<&'a str, Vec<&'a Conexion>>,
    camino: &mut Vec<&'a str>,
    hallado: &mut impl FnMut(&[&'a str], &'a Conexion),
) {
    let actual = camino[camino.len() - 1];
    for c in importa.get(actual).into_iter().flatten() {
        if c.a == camino[0] {
            hallado(camino, c);
        } else if !camino.contains(&c.a.as_str()) && camino.len() < 16 {
            camino.push(&c.a);
            seguir(importa, camino, hallado);
            camino.pop();
        }
    }
}

fn guias_sin_leer(p: &Proyecto, v: &mut Vec<Problema>) {
    for (ruta, causa) in claude::sin_leer(p) {
        v.push(Problema {
            clase: ClaseProblema::GuiaQueNoSeLee,
            gravedad: Gravedad::Aviso,
            mensaje: format!("Claude Code no lo lee, porque existe `{causa}`."),
            solucion: "Impórtalo con `@AGENTS.md` desde un `CLAUDE.md` en la misma carpeta.".into(),
            ruta,
            linea: None,
        });
    }
}

fn guias_sin_menciones(p: &Proyecto, v: &mut Vec<Problema>) {
    let mencionadas: BTreeSet<&str> = p.conexiones.iter().map(|c| c.a.as_str()).collect();
    for a in p.archivos.values() {
        let vigila = p.config.tipos.get(&a.tipo).is_some_and(|t| t.avisar_sin_menciones);
        // Contexto que agregó el proyecto: Claude Code no lo encuentra solo.
        let agregado = a.tipo == "contexto" && a.motivo.nivel == Nivel::Proyecto && !claude::se_carga_solo(&a.ruta);
        // Mencionar una carpeta lleva a todo lo que tiene.
        let llega = mencionadas.contains(a.ruta.as_str())
            || rutas::cadena(rutas::carpeta(&a.ruta)).iter().any(|c| !c.is_empty() && mencionadas.contains(c.as_str()));
        if (vigila || agregado) && !llega {
            v.push(Problema {
                clase: ClaseProblema::GuiaSinMenciones,
                gravedad: Gravedad::Aviso,
                ruta: a.ruta.clone(),
                linea: None,
                mensaje: "Ningún archivo lleva a esta guía, así que un agente no sabrá que existe.".into(),
                solucion: "Enlázala desde un archivo de contexto, o bórrala si ya no sirve.".into(),
            });
        }
    }
}

fn carpetas_sin_guia(p: &Proyecto, v: &mut Vec<Problema>) {
    let guiadas: BTreeSet<String> = p.archivos.keys().filter_map(|r| claude::carpeta_que_guia(r)).collect();
    let mut codigo: BTreeMap<String, usize> = BTreeMap::new();
    for a in p.archivos.values().filter(|a| a.tipo == "codigo") {
        for c in rutas::cadena(rutas::carpeta(&a.ruta)) {
            *codigo.entry(c).or_default() += 1;
        }
    }
    let usa_agents = p.archivos.contains_key("AGENTS.md") && !p.archivos.contains_key("CLAUDE.md");
    let archivo = if usa_agents { "AGENTS.md" } else { "CLAUDE.md" };
    let aviso = |ruta: &str, mensaje: String| Problema {
        clase: ClaseProblema::CarpetaSinGuia,
        gravedad: Gravedad::Aviso,
        ruta: ruta.into(),
        linea: None,
        mensaje,
        solucion: format!("Agrega un `{archivo}` corto con lo que un agente debe saber de esta carpeta."),
    };
    let mut avisadas = BTreeSet::new();
    for c in p.carpetas.iter().filter(|c| !c.is_empty() && p.config.es_importante(c) && !guiadas.contains(*c)) {
        avisadas.insert(c.clone());
        v.push(aviso(c, "Está marcada como importante y no tiene guía propia.".into()));
    }
    // Baja desde la raíz y se detiene en la primera carpeta grande sin guía.
    let mut por_ver = vec![String::new()];
    while let Some(madre) = por_ver.pop() {
        let hijas: Vec<&String> =
            p.carpetas.iter().filter(|c| !c.is_empty() && rutas::carpeta(c) == madre && codigo.contains_key(*c)).collect();
        for c in &hijas {
            if guiadas.contains(*c) || avisadas.contains(*c) {
                continue;
            }
            if guiadas.iter().chain(&avisadas).any(|g| rutas::dentro(g, c)) {
                por_ver.push(c.to_string());
            } else if codigo[*c] > p.config.codigo_sin_guia && hijas.len() > 1 {
                // Si es la única con código, basta con la guía de la carpeta que la contiene.
                v.push(aviso(c, format!("Tiene {} archivos de código y ninguna guía propia.", codigo[*c])));
            }
        }
    }
}
