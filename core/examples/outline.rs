//! Shows what the core understands about a project:
//! `cargo run --release --example outline -- folder [subfolder]`

use app_core::claude::{Permissions, When, instructions};
use app_core::{Project, model::Severity};
use std::collections::BTreeMap;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let root = args.next().unwrap_or(".".into());
    let folder = args.next().unwrap_or_default();
    let start = std::time::Instant::now();
    let p = Project::open(root.as_ref())?;
    let took = start.elapsed();

    println!("{} archivos en {} carpetas, leídos en {} ms", p.files.len(), p.folders.len(), took.as_millis());
    if p.hidden_files > 0 {
        println!("{} ocultos por posibles secretos", p.hidden_files);
    }
    let mut kinds: BTreeMap<&str, usize> = BTreeMap::new();
    for a in p.files.values() {
        *kinds.entry(&p.config.kinds[&a.kind].name).or_default() += 1;
    }
    println!("\nTipos");
    for (t, n) in kinds {
        println!("  {n:>5}  {t}");
    }
    for m in p.groups() {
        println!("  montón: {} archivos .{} en {}/", m.count, m.extension, m.folder);
    }
    println!("  {:>5}  conexiones, {} clases", p.connections.len(), p.classes.values().map(Vec::len).sum::<usize>());

    let place = if folder.is_empty() { "la raíz" } else { &folder };
    println!("\nLo que recibe Claude Code en {place}");
    let i = instructions(&p, &folder, &Permissions::default());
    for (n, x) in i.items.iter().enumerate() {
        let when = match &x.when {
            When::AtStart => String::new(),
            When::OnTouch(r) => format!("  · al tocar {}", r.join(", ")),
            When::OnEnter(c) => format!("  · al trabajar en {c}/"),
        };
        let via = x.imported_by.as_ref().map(|p| format!("  · lo importa {p}")).unwrap_or_default();
        println!("  {}. {}{via}{when}", n + 1, x.path);
    }
    println!("  Sin mirar, por falta de permiso: {:?}", i.not_permitted);

    println!("\nProblemas: {}", p.issues.len());
    for x in &p.issues {
        let badge = if x.severity == Severity::Error { "error" } else { "aviso" };
        let line = x.line.map(|l| format!(":{l}")).unwrap_or_default();
        println!("  [{badge}] {}{line}\n          {} {}", x.path, x.message, x.fix);
    }
    Ok(())
}
