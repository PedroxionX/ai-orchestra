//! Cómo carga Claude Code sus instrucciones, con su comportamiento de fábrica.
//! Sigue https://code.claude.com/docs/en/memory (consultada el 22 de diciembre de 2026).

use crate::enlaces;
use crate::modelo::{ClaseConexion, Estado};
use crate::proyecto::{Proyecto, con_diagonal, leer_texto};
use crate::rutas;
use serde::Serialize;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

const SALTOS: usize = 4;
/// Si alguno existe en la carpeta o más arriba, `AGENTS.md` no se lee.
const PROPIOS: [&str; 3] = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
const AGENTES: [&str; 2] = ["AGENTS.md", ".claude/AGENTS.md"];
const REGLAS: &str = ".claude/rules";

/// Lugares de fuera del proyecto que se permite leer. Por defecto, ninguno.
#[derive(Debug, Clone, Default)]
pub struct Permisos {
    /// La carpeta personal de Claude Code, normalmente `~/.claude`.
    pub personal: Option<PathBuf>,
    /// Instrucciones de la organización, en Linux `/etc/claude-code/CLAUDE.md`.
    pub organizacion: Option<PathBuf>,
    /// Las carpetas que contienen al proyecto.
    pub arriba: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Instrucciones {
    /// En el orden en que el agente las lee.
    pub lista: Vec<Instruccion>,
    /// Lugares que también cuentan y que no se miraron por falta de permiso.
    pub sin_permiso: Vec<LugarExterno>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LugarExterno {
    Organizacion,
    Personal,
    CarpetasDeArriba,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Instruccion {
    pub ruta: String,
    pub fuera_del_proyecto: bool,
    pub momento: Momento,
    /// Si entra porque otro archivo lo importa, cuál.
    pub importada_por: Option<String>,
    /// Lo que el agente recibe: sin encabezado de datos ni comentarios.
    pub texto: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Momento {
    AlIniciar,
    /// Al tocar un archivo que coincide con alguno de estos patrones.
    AlTocar(Vec<String>),
    /// Al trabajar en esta subcarpeta.
    AlEntrar(String),
}

/// Archivos de una carpeta que el agente leería aunque Git los ignore.
pub(crate) fn posibles(raiz: &Path, carpeta: &str) -> Vec<String> {
    if carpeta.split('/').any(|p| p == ".claude") {
        return vec![];
    }
    let base = raiz.join(carpeta);
    let sueltos = PROPIOS.iter().chain(&AGENTES).map(|n| base.join(n)).filter(|r| r.is_file());
    let reglas = archivos_md(&base.join(REGLAS));
    sueltos.chain(reglas).filter_map(|r| r.strip_prefix(raiz).ok().map(con_diagonal)).collect()
}

/// Todos los `.md` de una carpeta, sin seguir accesos directos a otras carpetas.
fn archivos_md(carpeta: &Path) -> Vec<PathBuf> {
    let mut v = vec![];
    let mut entradas: Vec<_> = std::fs::read_dir(carpeta).into_iter().flatten().flatten().collect();
    entradas.sort_by_key(|e| e.file_name());
    for e in entradas {
        let ruta = e.path();
        if e.file_type().is_ok_and(|t| t.is_dir()) {
            v.extend(archivos_md(&ruta));
        } else if ruta.extension().is_some_and(|x| x == "md") && ruta.is_file() {
            v.push(ruta);
        }
    }
    v
}

fn en(carpeta: &str, nombre: &str) -> String {
    if carpeta.is_empty() { nombre.into() } else { format!("{carpeta}/{nombre}") }
}

/// La carpeta a la que se aplica un archivo de instrucciones, si lo es.
pub(crate) fn carpeta_que_guia(ruta: &str) -> Option<String> {
    PROPIOS.iter().chain(&AGENTES).find_map(|n| {
        let resto = ruta.strip_suffix(n)?;
        let c = resto.strip_suffix('/').unwrap_or(resto);
        (resto.is_empty() || resto.ends_with('/'))
            .then(|| c.strip_suffix("/.claude").unwrap_or(if c == ".claude" { "" } else { c }).to_string())
    })
}

/// ¿Claude Code lo encuentra solo, sin que nadie lo mencione?
pub(crate) fn se_carga_solo(ruta: &str) -> bool {
    carpeta_que_guia(ruta).is_some() || ruta.split('/').any(|p| p == ".claude")
}

/// Archivos cuyas `@ruta` se importan: los de instrucciones y los que ellos importan.
pub(crate) fn importadores(p: &Proyecto) -> BTreeSet<String> {
    let mut todos: BTreeSet<String> = p.archivos.keys().filter(|r| carpeta_que_guia(r).is_some()).cloned().collect();
    let mut frontera = todos.clone();
    for _ in 1..SALTOS {
        let mut nuevos = BTreeSet::new();
        for r in &frontera {
            let Ok(l) = p.leer(r) else { continue };
            for (texto, _) in enlaces::analizar(&l.texto).importaciones {
                let (d, estado) = p.destino_importado(rutas::carpeta(r), &texto);
                if estado == Estado::Existe && todos.insert(d.clone()) {
                    nuevos.insert(d);
                }
            }
        }
        frontera = nuevos;
    }
    todos
}

/// Los `AGENTS.md` que Claude Code nunca lee y el archivo que lo impide.
pub(crate) fn sin_leer(p: &Proyecto) -> Vec<(String, String)> {
    let importados: BTreeSet<&str> = p.conexiones.iter().filter(|c| c.clase == ClaseConexion::Importa).map(|c| c.a.as_str()).collect();
    let apuntados: BTreeSet<&str> =
        p.archivos.values().filter(|a| PROPIOS.iter().any(|n| a.ruta.ends_with(n))).filter_map(|a| a.apunta_a.as_deref()).collect();
    p.archivos
        .keys()
        .filter(|r| AGENTES.contains(&rutas::nombre(r)) || r.ends_with(AGENTES[1]))
        .filter(|r| !importados.contains(r.as_str()) && !apuntados.contains(r.as_str()))
        .filter_map(|r| {
            let causa = rutas::cadena(&carpeta_que_guia(r)?).iter().rev().find_map(|c| propio(p, c))?;
            Some((r.clone(), causa))
        })
        .collect()
}

fn propio(p: &Proyecto, carpeta: &str) -> Option<String> {
    PROPIOS.iter().map(|n| en(carpeta, n)).find(|r| p.archivos.contains_key(r))
}

/// Lo que recibe un agente que empieza a trabajar en `carpeta`.
pub fn instrucciones(p: &Proyecto, carpeta: &str, permisos: &Permisos) -> Instrucciones {
    let mut c = Carga { p, lista: vec![], vistas: BTreeSet::new() };
    let mut sin_permiso = vec![];

    match &permisos.organizacion {
        Some(r) => c.externa(r, Momento::AlIniciar),
        None => sin_permiso.push(LugarExterno::Organizacion),
    }
    // Las reglas con rutas esperan: entran cuando el agente toca un archivo que coincide.
    let mut despues = vec![];
    match &permisos.personal {
        Some(r) => {
            c.externa(&r.join("CLAUDE.md"), Momento::AlIniciar);
            for regla in archivos_md(&r.join("rules")) {
                c.regla_externa(&regla, &mut despues);
            }
        }
        None => sin_permiso.push(LugarExterno::Personal),
    }

    let arriba: Vec<PathBuf> = if permisos.arriba {
        let mut v: Vec<_> = p.raiz().ancestors().skip(1).filter(|a| a.parent().is_some()).map(Path::to_path_buf).collect();
        v.reverse();
        v
    } else {
        sin_permiso.push(LugarExterno::CarpetasDeArriba);
        vec![]
    };
    let cadena = rutas::cadena(carpeta);
    let hay_propios = arriba.iter().any(|a| PROPIOS.iter().any(|n| a.join(n).is_file())) || cadena.iter().any(|x| propio(p, x).is_some());
    let nombres: &[&str] = if hay_propios { &PROPIOS[..2] } else { &AGENTES };

    for a in &arriba {
        for n in nombres {
            c.externa(&a.join(n), Momento::AlIniciar);
        }
        for regla in archivos_md(&a.join(REGLAS)) {
            c.regla_externa(&regla, &mut despues);
        }
        if hay_propios {
            c.externa(&a.join(PROPIOS[2]), Momento::AlIniciar);
        }
    }
    for x in &cadena {
        for n in nombres {
            c.propia(&en(x, n), Momento::AlIniciar, None, 0);
        }
        c.reglas(x, &Momento::AlIniciar, &mut despues);
        if hay_propios {
            c.propia(&en(x, PROPIOS[2]), Momento::AlIniciar, None, 0);
        }
    }
    for d in despues {
        match d {
            Pendiente::Propia(r, m) => c.propia(&r, m, None, 0),
            Pendiente::Externa(r, m) => c.externa(&r, m),
        }
    }

    // Subcarpetas: cada una entra cuando el agente trabaja en ella.
    for x in p.carpetas.iter().filter(|x| !x.is_empty() && *x != carpeta && rutas::dentro(x, carpeta)) {
        let momento = Momento::AlEntrar(x.clone());
        let nombres: &[&str] = if propio(p, x).is_some() {
            &PROPIOS
        } else if hay_propios {
            &[]
        } else {
            &AGENTES
        };
        for n in nombres {
            c.propia(&en(x, n), momento.clone(), None, 0);
        }
        let mut con_rutas = vec![];
        c.reglas(x, &momento, &mut con_rutas);
        for d in con_rutas {
            if let Pendiente::Propia(r, m) = d {
                c.propia(&r, m, None, 0);
            }
        }
    }
    Instrucciones { lista: c.lista, sin_permiso }
}

enum Pendiente {
    Propia(String, Momento),
    Externa(PathBuf, Momento),
}

struct Carga<'a> {
    p: &'a Proyecto,
    lista: Vec<Instruccion>,
    vistas: BTreeSet<PathBuf>,
}

impl Carga<'_> {
    /// `true` la primera vez que aparece un archivo, aunque se llegue por otro nombre.
    fn primera_vez(&mut self, ruta: &Path) -> bool {
        self.vistas.insert(ruta.canonicalize().unwrap_or_else(|_| ruta.to_path_buf()))
    }

    fn propia(&mut self, ruta: &str, momento: Momento, por: Option<&str>, salto: usize) {
        // Las importaciones pueden traer cualquier archivo de texto del proyecto.
        if por.is_none() && !self.p.archivos.contains_key(ruta) {
            return;
        }
        let Ok(l) = self.p.leer(ruta) else { return };
        if !self.primera_vez(&self.p.raiz().join(ruta)) {
            return;
        }
        let a = enlaces::analizar(&l.texto);
        self.lista.push(Instruccion {
            ruta: ruta.into(),
            fuera_del_proyecto: false,
            momento: momento.clone(),
            importada_por: por.map(String::from),
            texto: a.limpio,
        });
        if salto == SALTOS {
            return;
        }
        for (texto, _) in a.importaciones {
            let (destino, estado) = self.p.destino_importado(rutas::carpeta(ruta), &texto);
            if estado == Estado::Existe {
                self.propia(&destino, momento.clone(), Some(ruta), salto + 1);
            }
        }
    }

    fn reglas(&mut self, carpeta: &str, momento: &Momento, despues: &mut Vec<Pendiente>) {
        let base = format!("{}/", en(carpeta, REGLAS));
        let reglas: Vec<String> = self.p.archivos.keys().filter(|r| r.starts_with(&base) && r.ends_with(".md")).cloned().collect();
        for r in reglas {
            let Ok(l) = self.p.leer(&r) else { continue };
            match enlaces::rutas_de_regla(&l.texto) {
                Some(rutas) => {
                    let rutas = rutas.iter().map(|x| en(carpeta, &desde_su_base(x))).collect();
                    despues.push(Pendiente::Propia(r, Momento::AlTocar(rutas)));
                }
                None => self.propia(&r, momento.clone(), None, 0),
            }
        }
    }

    fn externa(&mut self, ruta: &Path, momento: Momento) {
        self.externa_por(ruta, momento, None, 0);
    }

    fn externa_por(&mut self, ruta: &Path, momento: Momento, por: Option<&str>, salto: usize) {
        if ruta.file_name().is_some_and(|n| self.p.config.es_secreto(&n.to_string_lossy())) {
            return;
        }
        let Some(l) = leer_texto(ruta).filter(|_| self.primera_vez(ruta)) else { return };
        let nombre = ruta.display().to_string();
        let a = enlaces::analizar(&l.texto);
        self.lista.push(Instruccion {
            ruta: nombre.clone(),
            fuera_del_proyecto: true,
            momento: momento.clone(),
            importada_por: por.map(String::from),
            texto: a.limpio,
        });
        // Solo se siguen las importaciones que quedan junto al archivo permitido.
        let Some(carpeta) = ruta.parent() else { return };
        if salto == SALTOS {
            return;
        }
        for (texto, _) in a.importaciones {
            let destino = carpeta.join(texto.strip_prefix("~/.claude/").unwrap_or(&texto));
            let permitido = destino.canonicalize().is_ok_and(|d| carpeta.canonicalize().is_ok_and(|c| d.starts_with(c)));
            if permitido {
                self.externa_por(&destino, momento.clone(), Some(&nombre), salto + 1);
            }
        }
    }

    fn regla_externa(&mut self, ruta: &Path, despues: &mut Vec<Pendiente>) {
        let Some(l) = leer_texto(ruta) else { return };
        match enlaces::rutas_de_regla(&l.texto) {
            Some(r) => despues.push(Pendiente::Externa(ruta.into(), Momento::AlTocar(r.iter().map(|x| desde_su_base(x)).collect()))),
            None => self.externa(ruta, Momento::AlIniciar),
        }
    }
}

/// Un patrón sin `/` vale a cualquier profundidad; uno que empieza con `/`, solo en su base.
fn desde_su_base(patron: &str) -> String {
    match patron.strip_prefix('/') {
        Some(p) => p.into(),
        None if patron.contains('/') => patron.into(),
        None => format!("**/{patron}"),
    }
}
