//! Paths relative to the project, always with `/`.

/// Joins a folder and a path, resolving `.` and `..`. `None` if it leaves the project.
pub fn join(folder: &str, path: &str) -> Option<String> {
    let mut parts: Vec<&str> = if path.starts_with('/') { vec![] } else { folder.split('/').filter(|p| !p.is_empty()).collect() };
    for p in path.split('/') {
        match p {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            _ => parts.push(p),
        }
    }
    Some(parts.join("/"))
}

pub fn folder(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(c, _)| c)
}

pub fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// Is `path` inside `folder`, at any depth?
pub fn inside(path: &str, folder: &str) -> bool {
    folder.is_empty() || path.strip_prefix(folder).is_some_and(|r| r.starts_with('/'))
}

/// From the root to the given folder, both included.
pub fn ancestry(folder: &str) -> Vec<String> {
    let mut v = vec![String::new()];
    let mut current = String::new();
    for p in folder.split('/').filter(|p| !p.is_empty()) {
        if !current.is_empty() {
            current.push('/');
        }
        current.push_str(p);
        v.push(current.clone());
    }
    v
}
