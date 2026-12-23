//! Núcleo del explorador. No sabe nada de pantallas y nunca ejecuta lo que lee.

pub mod claude;
pub mod config;
mod enlaces;
pub mod modelo;
mod problemas;
mod proyecto;
mod rutas;
mod uml;
mod vigilar;

pub use proyecto::{Lectura, Proyecto};
pub use vigilar::{Vigilante, vigilar};
