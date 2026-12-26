//! What is out of place in the project. It exits with 1 only if there is something to fix, so it can go before a commit.

use super::{Answer, Args, Failure, notebooks, tests};
use app_core::check::{self, Finding};
use app_core::model::Severity;
use serde_json::json;

pub fn show(args: &Args) -> Result<Answer, Failure> {
    let (project, _) = tests::here(args)?;
    let done = check::check(&project, &notebooks(args)?)?;
    let (errors, warnings): (Vec<&Finding>, Vec<&Finding>) = done.findings.iter().partition(|f| f.severity == Severity::Error);
    let mut text = match (errors.len(), warnings.len()) {
        (0, 0) => format!("{}: everything is in its place.\n", project.name()),
        (0, w) => format!("{}: nothing to fix, {w} to look at\n", project.name()),
        (e, 0) => format!("{}: {e} to fix\n", project.name()),
        (e, w) => format!("{}: {e} to fix, {w} to look at\n", project.name()),
    };
    for (title, list) in [("To fix", &errors), ("To look at", &warnings)] {
        if !list.is_empty() {
            text += &format!("\n{title}\n{}", list.iter().map(|f| line(f)).collect::<String>());
        }
    }
    if !done.apart.is_empty() {
        text += &format!("\nOther projects inside, each one is checked from its folder: {}\n", done.apart.join(", "));
    }
    let data = |f: &Finding| {
        let severity = if f.severity == Severity::Error { "error" } else { "warning" };
        json!({ "severity": severity, "path": f.path, "line": f.line, "message": f.message, "fix": f.fix })
    };
    let all: Vec<_> = done.findings.iter().map(data).collect();
    Ok(Answer { text, data: json!({ "right": done.is_right(), "findings": all, "other_projects": done.apart }), ok: done.is_right() })
}

fn line(f: &Finding) -> String {
    let at = f.line.map(|l| format!(":{l}")).unwrap_or_default();
    format!("  {}{at}: {}\n    {}\n", f.path, f.message, f.fix)
}
