//! Tipos de archivo y lenguajes. Todo sale de `config/`; aquí solo se lee y se valida.

use crate::modelo::{Error, Motivo, Nivel, Visibilidad};
use globset::{GlobBuilder, GlobMatcher};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const TIPOS: &str = include_str!("../../config/tipos.toml");
const LENGUAJES: [&str; 5] = [
    include_str!("../../config/lenguajes/java.toml"),
    include_str!("../../config/lenguajes/python.toml"),
    include_str!("../../config/lenguajes/typescript.toml"),
    include_str!("../../config/lenguajes/csharp.toml"),
    include_str!("../../config/lenguajes/otros.toml"),
];
pub const AJUSTES: &str = ".cuaderno/ajustes.toml";
const COLORES: [&str; 8] = ["acento", "azul", "ciruela", "naranja", "verde", "ocre", "rojo", "gris"];
const SILUETAS: [&str; 8] = ["lleno", "hoja", "sello", "globo", "clase", "punteada", "monton", "simple"];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Generales {
    formato: u32,
    agrupar_desde: usize,
    codigo_sin_guia: usize,
    secretos: Vec<String>,
    no_secretos: Vec<String>,
    tipos: BTreeMap<String, TipoEscrito>,
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct Ajustes {
    formato: u32,
    agrupar_desde: Option<usize>,
    codigo_sin_guia: Option<usize>,
    #[serde(default)]
    importantes: Vec<String>,
    #[serde(default)]
    ignorar: Vec<String>,
    #[serde(default)]
    secretos: Vec<String>,
    #[serde(default)]
    tipos: BTreeMap<String, TipoEscrito>,
}

#[derive(Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct TipoEscrito {
    nombre: Option<String>,
    icono: Option<String>,
    silueta: Option<String>,
    color: Option<String>,
    avisar_sin_menciones: Option<bool>,
    #[serde(default)]
    archivos: Vec<String>,
    /// Igual que `archivos`; se lee mejor al ampliar un tipo que ya existe.
    #[serde(default)]
    agregar: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ArchivoLenguajes {
    lenguajes: BTreeMap<String, Lenguaje>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Lenguaje {
    pub nombre: String,
    pub marca: String,
    pub color: String,
    pub extensiones: Vec<String>,
    /// Cómo se llama la prueba de un archivo; `{}` es el nombre sin extensión.
    #[serde(default)]
    pub pruebas: Vec<String>,
    pub gramatica: Option<String>,
    pub consulta: Option<String>,
    pub consulta_de: Option<String>,
    pub visibilidad: Option<Visibilidad>,
    #[serde(default)]
    pub guion_es_privado: bool,
    #[serde(default)]
    pub omitir_parametros: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Tipo {
    pub nombre: String,
    pub icono: String,
    pub silueta: String,
    pub color: String,
    pub avisar_sin_menciones: bool,
}

struct Regla {
    tipo: String,
    motivo: Motivo,
    glob: GlobMatcher,
    peso: (Nivel, bool, usize),
}

pub struct Config {
    pub tipos: BTreeMap<String, Tipo>,
    pub lenguajes: BTreeMap<String, Lenguaje>,
    pub agrupar_desde: usize,
    pub codigo_sin_guia: usize,
    pub ignorar: Vec<String>,
    importantes: Vec<GlobMatcher>,
    secretos: Vec<GlobMatcher>,
    no_secretos: Vec<GlobMatcher>,
    reglas: Vec<Regla>,
}

/// Compila un patrón de ruta. `*` no cruza carpetas; `**` sí.
pub fn patron(texto: &str) -> Result<GlobMatcher, String> {
    GlobBuilder::new(texto)
        .literal_separator(true)
        .build()
        .map(|g| g.compile_matcher())
        .map_err(|_| format!("el patrón «{texto}» no se entiende"))
}

fn patron_nombre(texto: &str) -> Result<GlobMatcher, String> {
    GlobBuilder::new(texto)
        .case_insensitive(true)
        .build()
        .map(|g| g.compile_matcher())
        .map_err(|_| format!("el patrón «{texto}» no se entiende"))
}

fn regla(tipo: &str, texto: &str, nivel: Nivel) -> Result<Regla, String> {
    let ultimo = texto.rsplit('/').next().unwrap_or(texto);
    let exacto = !ultimo.contains(['*', '?', '[', '{']);
    let letras = texto.chars().filter(|c| !matches!(c, '*' | '?' | '/')).count();
    Ok(Regla { tipo: tipo.into(), motivo: Motivo { nivel, regla: texto.into() }, glob: patron(texto)?, peso: (nivel, exacto, letras) })
}

impl Config {
    /// Solo las reglas generales.
    pub fn general() -> Result<Self, Error> {
        Self::leer_general().map_err(Error::Configuracion)
    }

    fn leer_general() -> Result<Self, String> {
        let g: Generales = toml::from_str(TIPOS).map_err(|e| e.to_string())?;
        revisar_formato(g.formato)?;
        let mut lenguajes = BTreeMap::new();
        for texto in LENGUAJES {
            let a: ArchivoLenguajes = toml::from_str(texto).map_err(|e| e.to_string())?;
            lenguajes.extend(a.lenguajes);
        }
        let mut c = Config {
            tipos: BTreeMap::new(),
            agrupar_desde: g.agrupar_desde,
            codigo_sin_guia: g.codigo_sin_guia,
            ignorar: vec![],
            importantes: vec![],
            secretos: g.secretos.iter().map(|p| patron_nombre(p)).collect::<Result<_, _>>()?,
            no_secretos: g.no_secretos.iter().map(|p| patron_nombre(p)).collect::<Result<_, _>>()?,
            reglas: vec![],
            lenguajes,
        };
        for l in c.lenguajes.values() {
            for ext in &l.extensiones {
                c.reglas.push(regla("codigo", &format!("**/*.{ext}"), Nivel::General)?);
            }
        }
        for (id, t) in g.tipos {
            c.poner_tipo(id, t, Nivel::General)?;
        }
        Ok(c)
    }

    /// Reglas generales más los ajustes del proyecto. Si los ajustes tienen un error,
    /// devuelve las generales y la explicación, para que el proyecto se pueda abrir igual.
    pub fn con_ajustes(ajustes: Option<&str>) -> Result<(Self, Option<ErrorAjustes>), Error> {
        let mut c = Self::general()?;
        let Some(texto) = ajustes else { return Ok((c, None)) };
        let error = match toml::from_str::<Ajustes>(texto) {
            Err(e) => ErrorAjustes {
                linea: e.span().map(|s| texto[..s.start.min(texto.len())].matches('\n').count() + 1),
                mensaje: en_espanol(e.message()),
            },
            Ok(a) => match c.ajustar(a) {
                Ok(()) => return Ok((c, None)),
                Err(mensaje) => ErrorAjustes { linea: None, mensaje },
            },
        };
        Ok((Self::general()?, Some(error)))
    }

    fn ajustar(&mut self, a: Ajustes) -> Result<(), String> {
        revisar_formato(a.formato)?;
        self.agrupar_desde = a.agrupar_desde.unwrap_or(self.agrupar_desde);
        self.codigo_sin_guia = a.codigo_sin_guia.unwrap_or(self.codigo_sin_guia);
        self.ignorar = a.ignorar;
        for p in &a.importantes {
            self.importantes.push(patron(p.trim_end_matches('/'))?);
        }
        for p in &a.secretos {
            self.secretos.push(patron_nombre(p)?);
        }
        for (id, t) in a.tipos {
            self.poner_tipo(id, t, Nivel::Proyecto)?;
        }
        Ok(())
    }

    fn poner_tipo(&mut self, id: String, t: TipoEscrito, nivel: Nivel) -> Result<(), String> {
        let previo = self.tipos.get(&id);
        let tipo = Tipo {
            nombre: t.nombre.or(previo.map(|p| p.nombre.clone())).ok_or(format!("al tipo «{id}» le falta `nombre`"))?,
            icono: t.icono.or(previo.map(|p| p.icono.clone())).unwrap_or("file".into()),
            silueta: t.silueta.or(previo.map(|p| p.silueta.clone())).unwrap_or("simple".into()),
            color: t.color.or(previo.map(|p| p.color.clone())).unwrap_or("gris".into()),
            avisar_sin_menciones: t.avisar_sin_menciones.or(previo.map(|p| p.avisar_sin_menciones)).unwrap_or(false),
        };
        if !COLORES.contains(&tipo.color.as_str()) {
            return Err(format!("el color «{}» del tipo «{id}» no existe. Usa uno de estos: {}", tipo.color, COLORES.join(", ")));
        }
        if !SILUETAS.contains(&tipo.silueta.as_str()) {
            return Err(format!("la silueta «{}» del tipo «{id}» no existe. Usa una de estas: {}", tipo.silueta, SILUETAS.join(", ")));
        }
        for p in t.archivos.iter().chain(&t.agregar) {
            self.reglas.push(regla(&id, p, nivel)?);
        }
        self.tipos.insert(id, tipo);
        Ok(())
    }

    /// Tipo de un archivo y la regla que ganó.
    pub fn clasificar(&self, ruta: &str) -> (String, Motivo) {
        self.reglas
            .iter()
            .filter(|r| r.glob.is_match(ruta))
            .max_by(|a, b| a.peso.cmp(&b.peso).then_with(|| b.tipo.cmp(&a.tipo)))
            .map(|r| (r.tipo.clone(), r.motivo.clone()))
            .unwrap_or(("otro".into(), Motivo { nivel: Nivel::SinRegla, regla: String::new() }))
    }

    pub fn lenguaje(&self, ruta: &str) -> Option<&str> {
        let ext = extension(ruta)?.to_lowercase();
        self.lenguajes.iter().find(|(_, l)| l.extensiones.contains(&ext)).map(|(id, _)| id.as_str())
    }

    pub fn es_secreto(&self, ruta: &str) -> bool {
        let nombre = ruta.rsplit('/').next().unwrap_or(ruta);
        !self.no_secretos.iter().any(|g| g.is_match(nombre)) && self.secretos.iter().any(|g| g.is_match(nombre))
    }

    pub fn es_importante(&self, carpeta: &str) -> bool {
        self.importantes.iter().any(|g| g.is_match(carpeta))
    }
}

pub struct ErrorAjustes {
    pub linea: Option<usize>,
    pub mensaje: String,
}

fn revisar_formato(f: u32) -> Result<(), String> {
    match f {
        1 => Ok(()),
        _ => Err(format!("`formato = {f}` es más nuevo que esta aplicación. Usa `formato = 1` o actualízala")),
    }
}

/// Traduce los errores más comunes del lector de TOML; los demás pasan tal cual.
fn en_espanol(m: &str) -> String {
    let entre = |m: &str| m.split('`').nth(1).unwrap_or_default().to_string();
    if m.starts_with("unknown field") {
        format!("no conozco la opción `{}`", entre(m))
    } else if m.starts_with("missing field") {
        format!("falta `{}`", entre(m))
    } else if m.starts_with("invalid type") {
        format!("un valor no es del tipo esperado ({m})")
    } else {
        format!("no se entiende lo que está escrito ({m})")
    }
}

pub fn extension(ruta: &str) -> Option<&str> {
    let nombre = ruta.rsplit('/').next()?;
    nombre.rsplit_once('.').filter(|(antes, _)| !antes.is_empty()).map(|(_, e)| e)
}
