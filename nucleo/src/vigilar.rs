//! Vuelve a leer el proyecto cuando cambian sus archivos.

use crate::modelo::Error;
use crate::proyecto::Proyecto;
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

/// Junta los cambios seguidos, como los de un guardado o un cambio de rama.
const ESPERA: Duration = Duration::from_millis(250);
/// Si los cambios no paran, avisa de todos modos.
const TOPE: Duration = Duration::from_secs(2);

enum Aviso {
    Cambio,
    Fin,
}

/// Mientras exista, avisa de los cambios. Al soltarlo, deja de vigilar.
pub struct Vigilante(Sender<Aviso>);

impl Drop for Vigilante {
    fn drop(&mut self) {
        let _ = self.0.send(Aviso::Fin);
    }
}

/// Llama a `avisar` con el proyecto actualizado cada vez que algo cambia.
/// Solo mira las carpetas que el proyecto muestra: ni ignoradas ni externas.
pub fn vigilar(proyecto: &Proyecto, avisar: impl Fn(Proyecto) + Send + 'static) -> Result<Vigilante, Error> {
    let falla = |e: notify::Error| Error::Vigilancia(e.to_string());
    let (envia, recibe) = channel();
    let del_sistema = envia.clone();
    let mut ojo = notify::recommended_watcher(move |e: notify::Result<notify::Event>| {
        if !matches!(&e, Ok(e) if matches!(e.kind, EventKind::Access(_))) {
            let _ = del_sistema.send(Aviso::Cambio);
        }
    })
    .map_err(falla)?;
    let raiz = proyecto.raiz().to_path_buf();
    ojo.watch(&raiz, RecursiveMode::NonRecursive).map_err(falla)?;
    let mut vigiladas = BTreeSet::from([String::new()]);
    mirar_nuevas(&mut ojo, &raiz, &mut vigiladas, proyecto);
    let mut memoria = proyecto.memoria();
    std::thread::spawn(move || {
        while espera_cambio(&recibe) {
            while let Ok(p) = Proyecto::abrir_recordando(&raiz, &memoria) {
                memoria = p.memoria();
                // Lo que se creó dentro de una carpeta nueva antes de vigilarla
                // no avisó: se lee otra vez.
                if !mirar_nuevas(&mut ojo, &raiz, &mut vigiladas, &p) {
                    avisar(p);
                    break;
                }
            }
        }
    });
    Ok(Vigilante(envia))
}

/// Devuelve si empezó a mirar alguna carpeta más.
fn mirar_nuevas(ojo: &mut RecommendedWatcher, raiz: &Path, vigiladas: &mut BTreeSet<String>, p: &Proyecto) -> bool {
    vigiladas.retain(|c| p.carpetas.contains(c));
    let mut alguna = false;
    for c in &p.carpetas {
        if !vigiladas.contains(c) && ojo.watch(&raiz.join(c), RecursiveMode::NonRecursive).is_ok() {
            alguna = vigiladas.insert(c.clone());
        }
    }
    alguna
}

/// Espera un cambio y a que terminen los que vienen pegados. `false` si ya no hay que vigilar.
fn espera_cambio(recibe: &Receiver<Aviso>) -> bool {
    let Ok(Aviso::Cambio) = recibe.recv() else { return false };
    let inicio = Instant::now();
    while inicio.elapsed() < TOPE {
        match recibe.recv_timeout(ESPERA) {
            Ok(Aviso::Cambio) => {}
            Ok(Aviso::Fin) => return false,
            Err(_) => break,
        }
    }
    true
}
