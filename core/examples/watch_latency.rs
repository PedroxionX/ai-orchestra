//! Measures how long a change takes to be noticed, on a scratch folder:
//! `cargo run --release --example watch_latency -- folder`

use app_core::{Project, watch};
use std::time::{Duration, Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = std::env::args().nth(1).ok_or("falta la carpeta")?;
    let start = Instant::now();
    let p = Project::open(root.as_ref())?;
    println!("abrir {} archivos: {} ms", p.files.len(), start.elapsed().as_millis());
    let (tx, rx) = std::sync::mpsc::channel();
    let _watcher = watch(&p, move |p| drop(tx.send(p)))?;
    // A temporary file of our own, removed at the end.
    let probe = p.root().join("latency-probe.md");
    let start = Instant::now();
    std::fs::write(&probe, "x")?;
    let notice = rx.recv_timeout(Duration::from_secs(20));
    let took = start.elapsed().as_millis();
    std::fs::remove_file(&probe)?;
    notice??;
    println!("notar un cambio: {took} ms, con 250 de espera a propósito");
    Ok(())
}
