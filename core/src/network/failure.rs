//! Why SSH couldn't get in, by what it says.

use crate::language::say;
use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SshFailure {
    /// It never got there.
    Silent,
    /// It got there, and this computer has no session.
    NoSession,
    /// Nobody has accepted its fingerprint yet.
    NewKey,
    /// The fingerprint isn't the one from before.
    OtherKey,
    /// There is no SSH in this computer.
    NoSsh,
    /// It was lost after getting there: nobody knows what was done.
    Cut,
}

/// `said` is what it wrote. Only for a 255, or when it never ran: the other codes are of what ran there.
pub fn ssh_failure(said: &str) -> SshFailure {
    let has = |all: &[&str]| all.iter().any(|t| said.contains(t));
    if has(&["REMOTE HOST IDENTIFICATION HAS CHANGED", "Host key for", "Offending"]) {
        SshFailure::OtherKey
    } else if has(&["Host key verification failed", "host key is known"]) {
        SshFailure::NewKey
    } else if has(&["Permission denied", "Too many authentication failures", "no matching"]) {
        SshFailure::NoSession
    } else if has(&["ssh: not found"]) {
        SshFailure::NoSsh
    } else if has(&[
        "Connection refused",
        "Connection timed out",
        "No route to host",
        "Could not resolve",
        "Network is unreachable",
        "Operation timed out",
        "kex_exchange_identification",
        "Host is down",
    ]) {
        SshFailure::Silent
    } else {
        SshFailure::Cut
    }
}

impl SshFailure {
    /// `known` is the fingerprint that this computer had; `login`, how one gets in.
    pub fn text(self, login: &str, known: Option<&str>, said: &str) -> String {
        match self {
            Self::Silent => say!("No contestó por SSH.", "It didn't answer by SSH."),
            Self::NoSession => say!(
                "Esta computadora no tiene una sesión SSH para ese equipo. Pruébala a mano: `ssh {login}`.",
                "This computer has no SSH session for that machine. Try it by hand: `ssh {login}`."
            ),
            Self::NewKey => say!(
                "Es la primera vez que esta computadora entra ahí. Abre una terminal en ese equipo y acepta su huella.",
                "It is the first time that this computer gets in there. Open a terminal in that machine and accept its fingerprint."
            ),
            Self::OtherKey => {
                let now = said.split_whitespace().find(|w| w.starts_with("SHA256:")).map(|w| w.trim_end_matches('.'));
                let unknown = say!("no se sabe", "not known");
                say!(
                    "Su huella SSH cambió, así que no se conectó. Antes: {}. Ahora: {}. Si reinstalaste el equipo, quita la anterior tú con ssh-keygen -R y su dirección. Si no, puede ser otro equipo.",
                    "Its SSH fingerprint changed, so it didn't connect. Before: {}. Now: {}. If you reinstalled the machine, remove the earlier one yourself with ssh-keygen -R and its address. If not, it may be another machine.",
                    known.unwrap_or(&unknown),
                    now.unwrap_or(&unknown)
                )
            }
            Self::NoSsh => say!("Esta computadora no tiene SSH instalado.", "This computer doesn't have SSH installed."),
            Self::Cut => {
                say!("La conexión se cortó: no se sabe hasta dónde llegó.", "The connection was lost: it isn't known how far it got.")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_tells_why_it_could_not_get_in() {
        let changed = "@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\nThe fingerprint for the ED25519 key sent by the remote host is\nSHA256:nueva.\nHost key verification failed.";
        for (said, what) in [
            (changed, SshFailure::OtherKey),
            (
                "No ED25519 host key is known for 10.0.0.1 and you have requested strict checking.\nHost key verification failed.",
                SshFailure::NewKey,
            ),
            ("casa@10.0.0.1: Permission denied (publickey,password).", SshFailure::NoSession),
            ("ssh: connect to host 10.0.0.1 port 22: No route to host", SshFailure::Silent),
            ("Connection to 10.0.0.1 closed by remote host.", SshFailure::Cut),
            ("client_loop: send disconnect: Broken pipe", SshFailure::Cut),
        ] {
            assert_eq!(ssh_failure(said), what, "{said}");
        }
        let text = SshFailure::OtherKey.text("casa@10.0.0.1", Some("SHA256:vieja"), changed);
        assert!(text.contains("SHA256:vieja") && text.contains("SHA256:nueva. "), "{text}");
    }
}
