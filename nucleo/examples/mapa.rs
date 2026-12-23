//! Muestra lo que el núcleo entiende de un proyecto:
//! `cargo run --release --example mapa -- carpeta [subcarpeta]`

use nucleo::claude::{Momento, Permisos, instrucciones};
use nucleo::{Proyecto, modelo::Gravedad};
use std::collections::BTreeMap;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let raiz = args.next().unwrap_or(".".into());
    let carpeta = args.next().unwrap_or_default();
    let inicio = std::time::Instant::now();
    let p = Proyecto::abrir(raiz.as_ref())?;
    let tardo = inicio.elapsed();

    println!("{} archivos en {} carpetas, leídos en {} ms", p.archivos.len(), p.carpetas.len(), tardo.as_millis());
    if p.ocultos > 0 {
        println!("{} ocultos por posibles secretos", p.ocultos);
    }
    let mut tipos: BTreeMap<&str, usize> = BTreeMap::new();
    for a in p.archivos.values() {
        *tipos.entry(&p.config.tipos[&a.tipo].nombre).or_default() += 1;
    }
    println!("\nTipos");
    for (t, n) in tipos {
        println!("  {n:>5}  {t}");
    }
    for m in p.montones() {
        println!("  montón: {} archivos .{} en {}/", m.cuantos, m.extension, m.carpeta);
    }
    println!("  {:>5}  conexiones, {} clases", p.conexiones.len(), p.clases.values().map(Vec::len).sum::<usize>());

    let donde = if carpeta.is_empty() { "la raíz" } else { &carpeta };
    println!("\nLo que recibe Claude Code en {donde}");
    let i = instrucciones(&p, &carpeta, &Permisos::default());
    for (n, x) in i.lista.iter().enumerate() {
        let cuando = match &x.momento {
            Momento::AlIniciar => String::new(),
            Momento::AlTocar(r) => format!("  · al tocar {}", r.join(", ")),
            Momento::AlEntrar(c) => format!("  · al trabajar en {c}/"),
        };
        let por = x.importada_por.as_ref().map(|p| format!("  · lo importa {p}")).unwrap_or_default();
        println!("  {}. {}{por}{cuando}", n + 1, x.ruta);
    }
    println!("  Sin mirar, por falta de permiso: {:?}", i.sin_permiso);

    println!("\nProblemas: {}", p.problemas.len());
    for x in &p.problemas {
        let marca = if x.gravedad == Gravedad::Error { "error" } else { "aviso" };
        let linea = x.linea.map(|l| format!(":{l}")).unwrap_or_default();
        println!("  [{marca}] {}{linea}\n          {} {}", x.ruta, x.mensaje, x.solucion);
    }
    Ok(())
}
