//! Mide cuánto tarda en notarse un cambio, sobre una carpeta de prueba:
//! `cargo run --release --example cambios -- carpeta`

use nucleo::{Proyecto, vigilar};
use std::time::{Duration, Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let raiz = std::env::args().nth(1).ok_or("falta la carpeta")?;
    let inicio = Instant::now();
    let p = Proyecto::abrir(raiz.as_ref())?;
    println!("abrir {} archivos: {} ms", p.archivos.len(), inicio.elapsed().as_millis());
    let (envia, recibe) = std::sync::mpsc::channel();
    let _vigilante = vigilar(&p, move |p| drop(envia.send(p)))?;
    // Un archivo temporal propio, que se borra al terminar.
    let prueba = p.raiz().join("medicion-temporal.md");
    let inicio = Instant::now();
    std::fs::write(&prueba, "x")?;
    let aviso = recibe.recv_timeout(Duration::from_secs(20));
    let tardo = inicio.elapsed().as_millis();
    std::fs::remove_file(&prueba)?;
    aviso?;
    println!("notar un cambio: {tardo} ms, con 250 de espera a propósito");
    Ok(())
}
