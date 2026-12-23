//! Lo que el núcleo entrega a las pantallas: archivos, conexiones, problemas y clases.
//! Las rutas son relativas al proyecto, con `/`. La raíz es la cadena vacía.

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Archivo {
    pub ruta: String,
    pub tipo: String,
    pub motivo: Motivo,
    pub lenguaje: Option<String>,
    pub tamano: u64,
    /// Milisegundos desde 1970.
    pub modificado: u64,
    /// Si es un acceso directo, a qué archivo del proyecto lleva.
    pub apunta_a: Option<String>,
    /// Git lo ignora, pero un agente sí lo recibe (por ejemplo, `CLAUDE.local.md`).
    pub ignorado_por_git: bool,
}

/// Por qué un archivo tiene el tipo que tiene.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Motivo {
    pub nivel: Nivel,
    pub regla: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Nivel {
    SinRegla,
    General,
    Proyecto,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub struct Conexion {
    pub de: String,
    pub a: String,
    pub clase: ClaseConexion,
    pub linea: Option<usize>,
    pub estado: Estado,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ClaseConexion {
    Importa,
    Menciona,
    Prueba,
    Hereda,
    Usa,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Estado {
    Existe,
    NoExiste,
    /// Está fuera del proyecto: no se revisa.
    Fuera,
    /// Puede tener secretos: no se lee.
    Oculto,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Problema {
    pub clase: ClaseProblema,
    pub gravedad: Gravedad,
    /// Archivo o carpeta.
    pub ruta: String,
    pub linea: Option<usize>,
    pub mensaje: String,
    pub solucion: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ClaseProblema {
    EnlaceRoto,
    ImportacionEnCirculo,
    GuiaQueNoSeLee,
    CarpetaSinGuia,
    GuiaSinMenciones,
    AjustesConError,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Gravedad {
    Error,
    Aviso,
}

/// Muchos archivos parecidos en una misma carpeta, que se muestran como uno.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Monton {
    pub carpeta: String,
    pub tipo: String,
    pub extension: String,
    pub cuantos: usize,
}

/// Datos para un diagrama UML.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Clase {
    pub nombre: String,
    pub especie: Especie,
    pub linea: usize,
    pub hereda: Vec<String>,
    pub campos: Vec<Miembro>,
    pub metodos: Vec<Miembro>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Especie {
    Clase,
    Interfaz,
    Enumeracion,
    Registro,
    Estructura,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Miembro {
    pub visibilidad: Visibilidad,
    pub nombre: String,
    /// Solo en métodos, con sus paréntesis.
    pub parametros: Option<String>,
    pub tipo: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Visibilidad {
    Publico,
    Protegido,
    Paquete,
    Privado,
}

impl std::fmt::Display for Miembro {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let signo = match self.visibilidad {
            Visibilidad::Publico => '+',
            Visibilidad::Protegido => '#',
            Visibilidad::Paquete => '~',
            Visibilidad::Privado => '-',
        };
        write!(f, "{signo} {}{}", self.nombre, self.parametros.as_deref().unwrap_or(""))?;
        match &self.tipo {
            Some(t) => write!(f, ": {t}"),
            None => Ok(()),
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("No encuentro la carpeta «{0}».")]
    NoEsCarpeta(String),
    #[error("«{0}» está fuera del proyecto o no existe.")]
    NoDisponible(String),
    #[error("«{0}» puede tener secretos, así que no se muestra.")]
    Secreto(String),
    #[error("«{0}» no es texto o es demasiado grande para mostrarse.")]
    NoEsTexto(String),
    #[error("La configuración incluida tiene un error: {0}")]
    Configuracion(String),
    #[error("No puedo avisar de los cambios en la carpeta: {0}")]
    Vigilancia(String),
}
