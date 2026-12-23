//! Rutas relativas al proyecto, siempre con `/`.

/// Une una carpeta con una ruta y resuelve `.` y `..`. `None` si se sale del proyecto.
pub fn unir(carpeta: &str, ruta: &str) -> Option<String> {
    let mut partes: Vec<&str> = if ruta.starts_with('/') { vec![] } else { carpeta.split('/').filter(|p| !p.is_empty()).collect() };
    for p in ruta.split('/') {
        match p {
            "" | "." => {}
            ".." => {
                partes.pop()?;
            }
            _ => partes.push(p),
        }
    }
    Some(partes.join("/"))
}

pub fn carpeta(ruta: &str) -> &str {
    ruta.rsplit_once('/').map_or("", |(c, _)| c)
}

pub fn nombre(ruta: &str) -> &str {
    ruta.rsplit('/').next().unwrap_or(ruta)
}

/// ¿`ruta` está dentro de `carpeta`, a cualquier profundidad?
pub fn dentro(ruta: &str, carpeta: &str) -> bool {
    carpeta.is_empty() || ruta.strip_prefix(carpeta).is_some_and(|r| r.starts_with('/'))
}

/// De la raíz a la carpeta indicada, incluidas ambas.
pub fn cadena(carpeta: &str) -> Vec<String> {
    let mut v = vec![String::new()];
    let mut actual = String::new();
    for p in carpeta.split('/').filter(|p| !p.is_empty()) {
        if !actual.is_empty() {
            actual.push('/');
        }
        actual.push_str(p);
        v.push(actual.clone());
    }
    v
}
