//! What asks an agent to write a network down. It proposes the file; the person decides.

use super::{Catalog, FILE, file, store};
use crate::language::write_in;
use crate::model::Error;
use crate::notebook::Diagnostic;
use crate::places::{DRAFTS, FOLDER};
use crate::project::Project;
use std::fs;

pub fn prompt(p: &Project) -> Result<String, Error> {
    let catalog = Catalog::load()?;
    let kinds: Vec<&str> = catalog.kinds.iter().map(|k| k.id.as_str()).collect();
    let services: Vec<&str> = catalog.services.iter().map(|s| s.id.as_str()).collect();
    let now = fs::read_to_string(file(p.root())).unwrap_or_default();
    let (kinds, services) = (kinds.join(", "), services.join(", "));
    let example = "[[equipo]]\nnombre = \"frambuesa\"\ntipo = \"raspberry\"\nmodelo = \"Raspberry Pi 4\"\ndireccion = \"192.168.40.10\"\nasignada = \"fija\"\nusuario = \"casa\"\nconexion = \"cable\"\ndesde = \"2023-06\"\n\n[[cambio]]\nfecha = \"2026-11-14\"\nequipo = \"frambuesa\"\ndeja = [\"dns\"]\nempieza = [\"git\"]\nusan_git = [\"colibri\"]\ndns_queda_en = \"router\"\npor_que = \"Los repositorios estaban en un solo equipo.\"";
    Ok(write_in!(
        p.language(),
        "Anota los equipos de mi red en `{FOLDER}/{FILE}`. Pregúntame qué tengo, qué hace cada uno, desde cuándo y quién lo usa.

Así está hoy:

```toml
{now}```

Este ejemplo solo enseña el formato; no copies sus valores:

```toml
{example}
```

- `tipo` es uno de: {kinds}.
- Lo que un equipo hace es uno de: {services}. Va en un `[[cambio]]`, con `empieza` y `deja`.
- `asignada` es fija, reservada o prestada; `conexion`, cable o wifi.
- `[red]` también acepta `presta = [100, 199]`, `dominio`, `internet = {{ ip = \"…\", bajada = 300, subida = 50 }}` y `vpn = {{ nombre = \"…\", rango = \"…\" }}`. Lo que el router abre hacia afuera va en `[[red.abierto]]`, con `desde`, `equipo`, `puerto` y `por_que`.

## Límites

- Lo que yo no sepa, no lo pongas. No inventes direcciones ni fechas.
- No te conectes a ningún equipo ni busques en la red.
- No escribas contraseñas ni llaves.
- Conserva lo que ya está. Los cambios nuevos van al final.

Escribe el archivo completo en `{DRAFTS}/{FILE}` y entrégalo: `ai-orchestra propose {DRAFTS}/{FILE} --author \"tu nombre\" --reason \"por qué\"`. Yo decido en AI Orchestra.
",
        "Write down the machines of my network in `{FOLDER}/{FILE}`. Ask me what I have, what each one does, since when and who uses it.

This is how it is today:

```toml
{now}```

This example only shows the format; don't copy its values. The keys are always in Spanish:

```toml
{example}
```

- `tipo` (kind) is one of: {kinds}.
- What a machine does is one of: {services}. It goes in a `[[cambio]]`, with `empieza` (starts) and `deja` (stops).
- `asignada` is fija (fixed), reservada (reserved) or prestada (lent); `conexion`, cable or wifi.
- `[red]` also takes `presta = [100, 199]`, `dominio`, `internet = {{ ip = \"…\", bajada = 300, subida = 50 }}` and `vpn = {{ nombre = \"…\", rango = \"…\" }}`. What the router lets in goes in `[[red.abierto]]`, with `desde`, `equipo`, `puerto` and `por_que`.

## Limits

- What I don't know, leave out. Don't make up addresses or dates.
- Don't connect to any machine or search the network.
- Don't write passwords or keys.
- Keep what is already there. New changes go at the end.

Write the whole file in `{DRAFTS}/{FILE}` and hand it in: `ai-orchestra propose {DRAFTS}/{FILE} --author \"your name\" --reason \"why\"`. I decide in AI Orchestra.
"
    ))
}

/// What is wrong in a file that somebody proposes.
pub(crate) fn check(text: &str) -> Vec<Diagnostic> {
    match Catalog::load().and_then(|c| store::understand(text, &c)) {
        Ok((_, issues)) => issues.into_iter().map(|i| Diagnostic::error(1, format!("{}.", i.text), i.why)).collect(),
        Err(e) => vec![Diagnostic::error(1, e.to_string(), "")],
    }
}
