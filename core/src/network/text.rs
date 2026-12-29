//! The network in words, for whoever reads it in the terminal, and the dates as a person says them.

use super::local::assigned_word;
use super::{DoneEnd, NetworkView, Place, Wire};
use crate::language::{Language, say, spoken};
use crate::model::Severity;
use chrono::{DateTime, Local};
use std::fmt::Write;

const MONTHS: [&str; 12] = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const ENGLISH: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

pub(super) fn list(all: &[&str]) -> String {
    match all {
        [] => String::new(),
        [one] => one.to_string(),
        [first @ .., last] => {
            let sound = last.to_lowercase();
            let and = match spoken() {
                Language::English => "and",
                Language::Spanish if sound.starts_with('i') || sound.starts_with("hi") => "e",
                Language::Spanish => "y",
            };
            format!("{} {and} {last}", first.join(", "))
        }
    }
}

/// A date of the file: a year, a month or a day.
pub(super) fn day(d: &str) -> String {
    let mut parts = d.split('-');
    let (year, month, day) = (parts.next().unwrap_or_default(), parts.next(), parts.next());
    let month = month.and_then(|m| m.parse::<usize>().ok()).and_then(|m| spoken().of(MONTHS, ENGLISH).get(m.wrapping_sub(1)).copied());
    let day = day.map(|d| d.trim_start_matches('0'));
    [day, month, Some(year)].into_iter().flatten().collect::<Vec<_>>().join(" ")
}

/// When something was seen: only the hour if it was today.
pub(super) fn moment(at: i64) -> String {
    let Some(when) = DateTime::from_timestamp(at, 0).map(|t| t.with_timezone(&Local)) else { return String::new() };
    let hour = when.format("%-H:%M");
    match (Local::now().date_naive() - when.date_naive()).num_days() {
        0 => say!("hoy, {hour}", "today, {hour}"),
        1 => say!("ayer, {hour}", "yesterday, {hour}"),
        _ => format!("{}, {hour}", day(&when.format("%Y-%m-%d").to_string())),
    }
}

fn size(bytes: f64) -> String {
    let gb = bytes / 1e9;
    if gb >= 1000.0 { format!("{:.1} TB", gb / 1000.0) } else { format!("{gb:.0} GB") }
}

pub fn written(v: &NetworkView) -> String {
    let mut out = String::new();
    let unknown = say!("no se sabe", "not known");
    let lan = &v.network.lan;
    let or = |x: &Option<String>| x.clone().unwrap_or_else(|| unknown.clone());
    let _ = writeln!(
        out,
        "{}",
        say!("Red: {}. Salida: {}. DNS: {}.", "Network: {}. Gateway: {}. DNS: {}.", or(&lan.range), or(&lan.gateway), or(&lan.dns))
    );
    if let Some((a, b)) = lan.lends {
        let _ = writeln!(out, "{}", say!("El router presta de .{a} a .{b}.", "The router lends from .{a} to .{b}."));
    }
    if let Some(ip) = lan.internet.as_ref().and_then(|i| i.ip.as_ref()) {
        let _ = writeln!(out, "Internet: {ip}.");
    }
    if let Some(vpn) = &lan.vpn {
        let _ = writeln!(out, "VPN: {}{}.", vpn.name, vpn.range.as_ref().map_or(String::new(), |r| format!(", {r}")));
    }
    for o in &lan.opens {
        let _ = writeln!(
            out,
            "{}",
            say!("Desde internet, {} llega a {}:{}.", "From the internet, {} reaches {}:{}.", o.from, o.machine, o.port)
        );
    }
    for (place, title) in [(Place::Home, say!("Casa", "Home")), (Place::Out, say!("Afuera", "Outside"))] {
        let all: Vec<_> = v.network.machines.iter().filter(|m| m.place == place).collect();
        if all.is_empty() {
            continue;
        }
        let _ = writeln!(out, "\n{title}");
        for m in all {
            machine(&mut out, v, m, &unknown);
        }
    }
    if !v.network.why.is_empty() {
        let _ = writeln!(out, "\n{}", say!("Cambios", "Changes"));
        for (date, why) in v.network.why.iter().rev() {
            let _ = writeln!(out, "  {}: {why}", day(date));
        }
    }
    if !v.wanted.is_empty() {
        let _ = writeln!(out, "\n{}", say!("Esperan a la persona", "Waiting for the person"));
        for w in &v.wanted {
            let what = w.script.clone().or(w.restart.clone().map(|s| say!("reiniciar {s}", "restart {s}"))).unwrap_or_default();
            let on = list(&w.machines.iter().map(String::as_str).collect::<Vec<_>>());
            let _ = writeln!(out, "  {}", say!("{what}, en {on}. Lo pidió {}: {}", "{what}, in {on}. {} asked for it: {}", w.by, w.why));
        }
    }
    if !v.known.done.is_empty() {
        let _ = writeln!(out, "\n{}", say!("Lo último que corrió desde aquí", "The last things that ran from here"));
        for d in v.known.done.iter().take(10) {
            let how = match d.end {
                DoneEnd::Ok => say!("terminó bien", "it ended well"),
                DoneEnd::Fail => say!("falló", "it failed"),
                DoneEnd::Cut => say!("se cortó: no se sabe hasta dónde llegó", "it was lost: it isn't known how far it got"),
                DoneEnd::Stopped => say!("lo detuvo la persona", "the person stopped it"),
            };
            let _ = writeln!(out, "  {}: {}, {}. {how}", d.machine, crate::secrets::cover(&d.text), moment(d.at));
        }
    }
    if !v.strangers.is_empty() {
        let _ = writeln!(out, "\n{}", say!("Contestaron y no están anotados", "They answered and aren't written down"));
        for s in &v.strangers {
            let _ = writeln!(out, "  {}{}", s.ip, s.host.as_ref().map_or(String::new(), |h| format!("  {h}")));
        }
    }
    if !v.issues.is_empty() {
        let _ = writeln!(out, "\n{}", say!("Problemas", "Issues"));
        for i in &v.issues {
            let mark = if i.severity == Severity::Error { "✗" } else { "!" };
            let _ = writeln!(out, "  {mark} {}. {}", i.text, i.why);
        }
    }
    out
}

fn machine(out: &mut String, v: &NetworkView, m: &super::Machine, unknown: &str) {
    let name = |id: &str| {
        let s = v.services.iter().find(|s| s.id == id);
        s.map_or(id.to_string(), |s| spoken().of(&s.name, &s.english).clone())
    };
    let me = if v.here.as_deref() == Some(&m.id) { say!(" (esta computadora)", " (this computer)") } else { String::new() };
    let address = m.address.as_deref().unwrap_or(unknown);
    let _ = writeln!(
        out,
        "  {}{me}: {}, {address}{}",
        m.id,
        m.model,
        m.assigned.map_or(String::new(), |a| format!(", {}", assigned_word(a).to_lowercase()))
    );
    for s in v.network.doing(&m.id) {
        let who = if s.everyone {
            say!("toda la casa", "the whole house")
        } else if s.users.is_empty() {
            say!("no se sabe quién", "not known who")
        } else {
            list(&s.users.iter().map(String::as_str).collect::<Vec<_>>())
        };
        let since = s.from.as_ref().filter(|_| !s.unsure).map_or(unknown.to_string(), |d| day(d));
        let _ = writeln!(out, "    {}", say!("{}, desde {since}. Lo usa: {who}.", "{}, since {since}. Used by: {who}.", name(&s.service)));
    }
    if let Some(w) = m.wire {
        let _ = writeln!(out, "    {}", if w == Wire::Cable { say!("Por cable", "By cable") } else { "Wi-Fi".into() });
    }
    let depends: Vec<&str> = v.depends.iter().filter(|d| d.machine == m.id && d.written).map(|d| d.name.as_str()).collect();
    if !depends.is_empty() {
        let _ = writeln!(out, "    {}", say!("Dependen de él: {}.", "They depend on it: {}.", list(&depends)));
    }
    let Some(r) = v.known.reading(&m.id) else { return };
    let when = moment(r.at);
    let _ = writeln!(
        out,
        "    {}",
        if r.ok { say!("Respondió {when}", "It answered {when}") } else { say!("No respondió {when}", "It didn't answer {when}") }
    );
    let (Some(f), Some(read)) = (&r.facts, r.read) else { return };
    let mut said: Vec<String> = [&f.os, &f.mac, &f.vpn].into_iter().flatten().cloned().collect();
    if let Some(d) = f.fullest() {
        said.push(say!("disco {:.0} % de {}", "disk {:.0}% of {}", d.share() * 100.0, size(d.total)));
    }
    if let Some(u) = &f.memory {
        said.push(say!("memoria {:.0} % de {}", "memory {:.0}% of {}", u.used / u.total * 100.0, size(u.total)));
    }
    if let Some(p) = f.ports.as_ref().filter(|p| !p.is_empty()) {
        let all: Vec<String> = p.iter().map(|p| p.port.to_string()).collect();
        said.push(say!("puertos {}", "ports {}", all.join(", ")));
    }
    if !said.is_empty() {
        let _ = writeln!(out, "    {}", say!("Leído {}: {}", "Read {}: {}", moment(read), said.join(", ")));
    }
}
