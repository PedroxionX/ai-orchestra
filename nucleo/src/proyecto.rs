//! Un proyecto abierto: qué archivos tiene, de qué tipo son y cómo se conectan.
//! Solo lee. Nunca sale de su carpeta ni abre archivos con secretos.

use crate::config::{AJUSTES, Config, extension};
use crate::modelo::*;
use crate::{claude, enlaces, problemas, rutas, uml};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const MAX_LECTURA: u64 = 2 * 1024 * 1024;

pub struct Proyecto {
    raiz: PathBuf,
    pub config: Config,
    pub archivos: BTreeMap<String, Archivo>,
    /// Incluye la raíz, que es la cadena vacía.
    pub carpetas: BTreeSet<String>,
    pub conexiones: Vec<Conexion>,
    pub problemas: Vec<Problema>,
    /// Por archivo. Solo de los lenguajes que tienen gramática.
    pub clases: BTreeMap<String, Vec<Clase>>,
    /// Cuántos archivos no se muestran por tener posibles secretos.
    pub ocultos: usize,
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct Lectura {
    pub texto: String,
    /// Cambia si cambia el contenido; sirve para no pisar ediciones de otros.
    pub huella: String,
}

/// Clases ya leídas, con el tamaño y la fecha del archivo de donde salieron.
#[derive(Default)]
pub(crate) struct Memoria(BTreeMap<String, (u64, u64, Vec<Clase>)>);

impl Proyecto {
    pub fn abrir(raiz: &Path) -> Result<Self, Error> {
        Self::abrir_recordando(raiz, &Memoria::default())
    }

    /// Igual que `abrir`, sin volver a leer las clases de archivos que no cambiaron.
    pub(crate) fn abrir_recordando(raiz: &Path, memoria: &Memoria) -> Result<Self, Error> {
        let raiz = raiz.canonicalize().ok().filter(|r| r.is_dir()).ok_or_else(|| Error::NoEsCarpeta(raiz.display().to_string()))?;
        let base = Self {
            raiz,
            config: Config::general()?,
            archivos: BTreeMap::new(),
            carpetas: BTreeSet::from([String::new()]),
            conexiones: vec![],
            problemas: vec![],
            clases: BTreeMap::new(),
            ocultos: 0,
        };
        let ajustes = base.leer(AJUSTES).ok();
        let (config, error) = Config::con_ajustes(ajustes.as_ref().map(|l| l.texto.as_str()))?;
        let mut p = Self { config, ..base };
        p.escanear();
        p.leer_clases(memoria)?;
        p.conectar();
        p.problemas = problemas::buscar(&p);
        if let Some(e) = error {
            p.problemas.insert(
                0,
                Problema {
                    clase: ClaseProblema::AjustesConError,
                    gravedad: Gravedad::Error,
                    ruta: AJUSTES.into(),
                    linea: e.linea,
                    mensaje: format!("Los ajustes del proyecto no se aplicaron: {}.", e.mensaje),
                    solucion: "Corrige ese punto. Mientras tanto se usan las reglas generales.".into(),
                },
            );
        }
        Ok(p)
    }

    pub(crate) fn memoria(&self) -> Memoria {
        let clases = |r: &String| self.clases.get(r).cloned().unwrap_or_default();
        Memoria(self.archivos.iter().map(|(r, a)| (r.clone(), (a.tamano, a.modificado, clases(r)))).collect())
    }

    pub fn raiz(&self) -> &Path {
        &self.raiz
    }

    /// Lee un archivo de texto del proyecto.
    pub fn leer(&self, ruta: &str) -> Result<Lectura, Error> {
        let no_disponible = || Error::NoDisponible(ruta.into());
        let limpia = rutas::unir("", ruta).filter(|r| !r.is_empty()).ok_or_else(no_disponible)?;
        let real = self.raiz.join(&limpia).canonicalize().map_err(|_| no_disponible())?;
        let dentro = real.strip_prefix(&self.raiz).map_err(|_| no_disponible())?;
        if self.config.es_secreto(&limpia) || self.config.es_secreto(&con_diagonal(dentro)) {
            return Err(Error::Secreto(ruta.into()));
        }
        leer_texto(&real).ok_or_else(|| Error::NoEsTexto(ruta.into()))
    }

    /// Carpetas con muchos archivos parecidos, para mostrarlos como uno.
    pub fn montones(&self) -> Vec<Monton> {
        let mut cuenta: BTreeMap<(&str, &str, &str), usize> = BTreeMap::new();
        for a in self.archivos.values() {
            *cuenta.entry((rutas::carpeta(&a.ruta), &a.tipo, extension(&a.ruta).unwrap_or(""))).or_default() += 1;
        }
        cuenta
            .into_iter()
            .filter(|(_, n)| *n > self.config.agrupar_desde)
            .map(|((c, t, e), cuantos)| Monton { carpeta: c.into(), tipo: t.into(), extension: e.into(), cuantos })
            .collect()
    }

    /// ¿Qué hay en esta ruta del proyecto?
    pub(crate) fn estado(&self, ruta: &str) -> Estado {
        if self.archivos.contains_key(ruta) || self.carpetas.contains(ruta) {
            Estado::Existe
        } else if self.config.es_secreto(ruta) {
            Estado::Oculto
        } else if self.raiz.join(ruta).symlink_metadata().is_ok() {
            // Existe, aunque Git lo ignore.
            Estado::Existe
        } else {
            Estado::NoExiste
        }
    }

    fn escanear(&mut self) {
        let mut recorrido = ignore::WalkBuilder::new(&self.raiz);
        // `parents` y `git_global` mirarían archivos de fuera del proyecto.
        recorrido.hidden(false).parents(false).git_global(false).require_git(false).follow_links(false);
        let mut fuera = ignore::overrides::OverrideBuilder::new(&self.raiz);
        let mut hay = false;
        for p in &self.config.ignorar {
            hay |= fuera.add(&format!("!{p}")).is_ok();
        }
        if let (true, Ok(o)) = (hay, fuera.build()) {
            recorrido.overrides(o);
        }
        recorrido.filter_entry(|e| e.file_name() != ".git");
        let entradas: Vec<_> = recorrido.build().flatten().filter(|e| e.depth() > 0).collect();
        for e in entradas {
            let Ok(r) = e.path().strip_prefix(&self.raiz) else { continue };
            let ruta = con_diagonal(r);
            if e.file_type().is_some_and(|t| t.is_dir()) {
                self.carpetas.insert(ruta);
            } else {
                self.agregar(ruta, false);
            }
        }
        // Un agente lee estos archivos aunque Git los ignore.
        for c in self.carpetas.clone() {
            for ruta in claude::posibles(self.raiz(), &c) {
                if !self.archivos.contains_key(&ruta) {
                    self.agregar(ruta, true);
                }
            }
        }
    }

    fn agregar(&mut self, ruta: String, ignorado_por_git: bool) {
        let completa = self.raiz.join(&ruta);
        let Ok(meta) = completa.symlink_metadata() else { return };
        let mut apunta_a = None;
        if meta.is_symlink() {
            // Un acceso directo solo cuenta si lleva a un archivo de este mismo proyecto.
            let Some(real) = completa.canonicalize().ok().filter(|r| r.is_file()) else { return };
            let Ok(r) = real.strip_prefix(&self.raiz) else { return };
            let destino = con_diagonal(r);
            if self.config.es_secreto(&destino) {
                self.ocultos += 1;
                return;
            }
            apunta_a = Some(destino);
        } else if !meta.is_file() {
            return;
        }
        if self.config.es_secreto(&ruta) {
            self.ocultos += 1;
            return;
        }
        for c in rutas::cadena(rutas::carpeta(&ruta)) {
            self.carpetas.insert(c);
        }
        let (tipo, motivo) = self.config.clasificar(&ruta);
        let archivo = Archivo {
            tipo,
            motivo,
            lenguaje: self.config.lenguaje(&ruta).map(String::from),
            tamano: meta.len(),
            modificado: meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64),
            apunta_a,
            ignorado_por_git,
            ruta: ruta.clone(),
        };
        self.archivos.insert(ruta, archivo);
    }

    /// Lee las clases con varios hilos: es lo más lento de abrir un proyecto.
    fn leer_clases(&mut self, memoria: &Memoria) -> Result<(), Error> {
        let lector = uml::Lector::nuevo(&self.config)?;
        let mut clases: BTreeMap<String, Vec<Clase>> = BTreeMap::new();
        let mut codigo: Vec<(&str, &str)> = vec![];
        for a in self.archivos.values().filter(|a| a.apunta_a.is_none()) {
            let Some(l) = a.lenguaje.as_deref().filter(|l| lector.sabe(l)) else { continue };
            match memoria.0.get(&a.ruta) {
                Some((tamano, modificado, k)) if (*tamano, *modificado) == (a.tamano, a.modificado) => {
                    clases.insert(a.ruta.clone(), k.clone());
                }
                _ => codigo.push((&a.ruta, l)),
            }
        }
        let hilos = std::thread::available_parallelism().map_or(1, |n| n.get());
        let por_hilo = codigo.len().div_ceil(hilos).max(1);
        clases.extend(std::thread::scope(|s| {
            let tareas: Vec<_> = codigo
                .chunks(por_hilo)
                .map(|parte| {
                    s.spawn(|| {
                        parte
                            .iter()
                            .filter_map(|(ruta, l)| Some((ruta.to_string(), lector.clases(l, &self.leer(ruta).ok()?.texto))))
                            .collect::<Vec<_>>()
                    })
                })
                .collect();
            tareas.into_iter().flat_map(|t| t.join().unwrap_or_default()).collect::<Vec<_>>()
        }));
        clases.retain(|_, c| !c.is_empty());
        self.clases = clases;
        Ok(())
    }

    fn conectar(&mut self) {
        let mut c = BTreeSet::new();
        self.conectar_textos(&mut c);
        self.conectar_pruebas(&mut c);
        self.conectar_clases(&mut c);
        // Dos menciones de lo mismo en un archivo cuentan una vez, con la primera línea.
        let mut vistas = BTreeSet::new();
        c.retain(|x| vistas.insert((x.de.clone(), x.a.clone(), x.clase)));
        // Si ya lo importa, no hace falta decir que también lo menciona.
        let importa: BTreeSet<_> = c.iter().filter(|x| x.clase == ClaseConexion::Importa).map(|x| (x.de.clone(), x.a.clone())).collect();
        c.retain(|x| x.clase != ClaseConexion::Menciona || !importa.contains(&(x.de.clone(), x.a.clone())));
        self.conexiones = c.into_iter().collect();
    }

    fn conectar_textos(&self, c: &mut BTreeSet<Conexion>) {
        let importan = claude::importadores(self);
        for a in
            self.archivos.values().filter(|a| a.apunta_a.is_none() && matches!(extension(&a.ruta), Some("md" | "mdx" | "mdc" | "markdown")))
        {
            let Ok(l) = self.leer(&a.ruta) else { continue };
            let analisis = enlaces::analizar(&l.texto);
            let carpeta = rutas::carpeta(&a.ruta);
            let mut poner = |destino: String, clase, linea, estado| {
                if destino != a.ruta {
                    c.insert(Conexion { de: a.ruta.clone(), a: destino, clase, linea: Some(linea), estado });
                }
            };
            for (destino, linea) in &analisis.enlaces {
                let Some(d) = destino_de_enlace(destino) else { continue };
                match rutas::unir(carpeta, &d) {
                    Some(r) => poner(r.clone(), ClaseConexion::Menciona, *linea, self.estado(&r)),
                    None => poner(d, ClaseConexion::Menciona, *linea, Estado::Fuera),
                }
            }
            for (texto, linea) in &analisis.rutas {
                // Puede estar escrita desde la carpeta del archivo o desde la raíz.
                let hallada = [carpeta, ""]
                    .iter()
                    .filter_map(|b| rutas::unir(b, texto))
                    .find(|r| !r.is_empty() && (self.archivos.contains_key(r) || self.carpetas.contains(r)));
                if let Some(r) = hallada {
                    poner(r, ClaseConexion::Menciona, *linea, Estado::Existe);
                }
            }
            if importan.contains(&a.ruta) {
                for (texto, linea) in &analisis.importaciones {
                    let (r, estado) = self.destino_importado(carpeta, texto);
                    poner(r, ClaseConexion::Importa, *linea, estado);
                }
            }
        }
    }

    /// Las rutas `~/` y `/` de una importación son de la computadora, no del proyecto.
    pub(crate) fn destino_importado(&self, carpeta: &str, texto: &str) -> (String, Estado) {
        if texto.starts_with("~/") {
            return (texto.into(), Estado::Fuera);
        }
        if texto.starts_with('/') {
            return match Path::new(texto).strip_prefix(&self.raiz) {
                Ok(r) => (con_diagonal(r), self.estado(&con_diagonal(r))),
                Err(_) => (texto.into(), Estado::Fuera),
            };
        }
        match rutas::unir(carpeta, texto) {
            Some(r) => (r.clone(), self.estado(&r)),
            None => (texto.into(), Estado::Fuera),
        }
    }

    fn conectar_pruebas(&self, c: &mut BTreeSet<Conexion>) {
        let mut por_nombre: BTreeMap<(&str, &str), Vec<&str>> = BTreeMap::new();
        for a in self.archivos.values().filter(|a| a.tipo != "prueba") {
            if let Some(l) = &a.lenguaje {
                por_nombre.entry((marca(self, l), sin_extension(&a.ruta))).or_default().push(&a.ruta);
            }
        }
        for a in self.archivos.values().filter(|a| a.tipo == "prueba") {
            let Some(l) = a.lenguaje.as_deref() else { continue };
            let nombre = sin_extension(&a.ruta);
            let probado = self.config.lenguajes[l].pruebas.iter().find_map(|p| {
                let (antes, despues) = p.split_once("{}")?;
                let n = nombre.strip_prefix(antes)?.strip_suffix(despues)?;
                por_nombre.get(&(marca(self, l), n))
            });
            // Si hay varios con el mismo nombre no se adivina cuál es.
            if let Some([unico]) = probado.map(Vec::as_slice) {
                c.insert(Conexion {
                    de: a.ruta.clone(),
                    a: unico.to_string(),
                    clase: ClaseConexion::Prueba,
                    linea: None,
                    estado: Estado::Existe,
                });
            }
        }
    }

    fn conectar_clases(&self, c: &mut BTreeSet<Conexion>) {
        let mut donde: BTreeMap<(&str, &str), BTreeSet<&str>> = BTreeMap::new();
        for (ruta, clases) in &self.clases {
            let m = marca(self, self.archivos[ruta].lenguaje.as_deref().unwrap_or(""));
            for k in clases {
                donde.entry((m, &k.nombre)).or_default().insert(ruta);
            }
        }
        for (ruta, clases) in &self.clases {
            let m = marca(self, self.archivos[ruta].lenguaje.as_deref().unwrap_or(""));
            let mut poner = |texto: &str, clase, linea| {
                for n in texto.split(|c: char| !c.is_alphanumeric() && c != '_').filter(|n| !n.is_empty()) {
                    let Some(d) = donde.get(&(m, n)).filter(|d| d.len() == 1).and_then(|d| d.first()) else { continue };
                    if d != ruta {
                        c.insert(Conexion { de: ruta.clone(), a: d.to_string(), clase, linea: Some(linea), estado: Estado::Existe });
                    }
                }
            };
            for k in clases {
                for h in &k.hereda {
                    poner(h, ClaseConexion::Hereda, k.linea);
                }
                for t in k.campos.iter().filter_map(|c| c.tipo.as_ref()) {
                    poner(t, ClaseConexion::Usa, k.linea);
                }
            }
        }
    }
}

fn marca<'a>(p: &'a Proyecto, lenguaje: &str) -> &'a str {
    p.config.lenguajes.get(lenguaje).map_or("", |l| &l.marca)
}

fn sin_extension(ruta: &str) -> &str {
    let n = rutas::nombre(ruta);
    n.rsplit_once('.').map_or(n, |(a, _)| a)
}

pub(crate) fn con_diagonal(p: &Path) -> String {
    p.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/")
}

/// `None` si es texto demasiado grande, binario o no se puede leer.
pub(crate) fn leer_texto(ruta: &Path) -> Option<Lectura> {
    let mut datos = vec![];
    let archivo = fs::File::open(ruta).ok()?;
    if !archivo.metadata().ok()?.is_file() {
        return None;
    }
    archivo.take(MAX_LECTURA + 1).read_to_end(&mut datos).ok()?;
    if datos.len() as u64 > MAX_LECTURA || datos.contains(&0) {
        return None;
    }
    let huella = Sha256::digest(&datos).iter().map(|b| format!("{b:02x}")).collect();
    Some(Lectura { texto: String::from_utf8_lossy(&datos).into_owned(), huella })
}

/// Quita ancla y códigos de un enlace. `None` si es una página web o un ancla propia.
fn destino_de_enlace(d: &str) -> Option<String> {
    let esquema = d.split_once(':').is_some_and(|(e, _)| e.len() > 1 && e.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)));
    if esquema || d.starts_with("//") {
        return None;
    }
    let d = d.split(['#', '?']).next().filter(|d| !d.is_empty())?;
    let (b, mut salida, mut i) = (d.as_bytes(), vec![], 0);
    while i < b.len() {
        let par = (b[i] == b'%').then(|| d.get(i + 1..i + 3)).flatten().and_then(|h| u8::from_str_radix(h, 16).ok());
        salida.push(par.unwrap_or(b[i]));
        i += if par.is_some() { 3 } else { 1 };
    }
    Some(String::from_utf8_lossy(&salida).into_owned())
}
