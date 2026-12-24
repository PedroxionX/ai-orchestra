//! Brings the version published on GitHub. It is the only thing that uses the network, and only when a person asks for it.

use crate::fingerprint;
use crate::language::say;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use ts_rs::TS;

const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");
const SUMS: &str = "SHA256SUMS.txt";
/// The two programs that the installer leaves.
const PROGRAMS: [&str; 2] = ["ai-orchestra", "ai-orchestra-window"];

/// What GitHub has, next to the version that is running.
#[derive(Debug, Serialize, TS)]
#[ts(export)]
pub struct Update {
    pub version: String,
    pub latest: String,
    pub newer: bool,
    /// What the history says about each version in between. Empty if it could not be read.
    pub changes: String,
    /// To read about it or to download it by hand.
    pub page: String,
    /// Why this copy cannot be replaced, if so.
    pub blocked: Option<String>,
    /// It is already installed: this program only has to be opened again.
    pub installed: bool,
}

/// Asks GitHub which one is the latest. It changes nothing.
pub fn look() -> Result<Update, String> {
    let (this, last) = (Version::this(), latest()?);
    let newer = last > this;
    let blocked = newer.then(|| blocked(last)).flatten();
    Ok(Update {
        version: this.to_string(),
        latest: last.to_string(),
        newer,
        changes: if newer { changes(this, last) } else { String::new() },
        page: last.page(),
        installed: newer && blocked.is_none() && installed_version() == Some(last),
        blocked,
    })
}

/// Three numbers, as they are written in `VERSIONADO.md`. In this order, the greater one is the newer one.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
struct Version([u32; 3]);

impl Version {
    fn parse(text: &str) -> Option<Self> {
        let digits = |n: &str| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit());
        let numbers = text.split('.').map(|n| digits(n).then(|| n.parse().ok())?).collect::<Option<Vec<u32>>>()?;
        numbers.try_into().ok().map(Version)
    }

    fn this() -> Self {
        Self::parse(env!("CARGO_PKG_VERSION")).expect("the version of the package has three numbers")
    }

    /// The page of this version, to read about it or to download it by hand.
    fn page(self) -> String {
        format!("{REPOSITORY}/releases/tag/v{self}")
    }
}

impl std::fmt::Display for Version {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        let [a, b, c] = self.0;
        write!(f, "{a}.{b}.{c}")
    }
}

/// The last one published. GitHub answers with the address of its page, which ends in the version.
fn latest() -> Result<Version, String> {
    let page = curl(&["-o", "/dev/null", "-w", "%{url_effective}", "--max-time", "30", &format!("{REPOSITORY}/releases/latest")])?;
    let page = String::from_utf8_lossy(&page);
    let version = page.rsplit_once("/releases/tag/v").and_then(|(_, v)| Version::parse(v.trim()));
    version.ok_or_else(|| {
        say!(
            "GitHub no dijo cuál es la última versión. Puedes verla en {}/releases",
            "GitHub didn't say which version is the latest. You can see it at {}/releases",
            REPOSITORY
        )
    })
}

/// What the history of `to` says about each version after `from`. Empty if it cannot be read: it is not needed to update.
fn changes(from: Version, to: Version) -> String {
    let file = REPOSITORY.replace("https://github.com/", "https://raw.githubusercontent.com/");
    let text = curl(&["--max-time", "30", &format!("{file}/v{to}/VERSIONADO.md")]).unwrap_or_default();
    between(&String::from_utf8_lossy(&text), from, to)
}

fn between(history: &str, from: Version, to: Version) -> String {
    let mut inside = false;
    let mut lines = vec![];
    for line in history.lines() {
        if line.starts_with('#') {
            let version = line.strip_prefix("### ").and_then(|t| Version::parse(t.split_whitespace().next()?));
            inside = version.is_some_and(|v| v > from && v <= to);
        }
        if inside {
            // It may go to a terminal, where some signs are orders.
            lines.push(line.trim_start_matches("### ").chars().filter(|c| !c.is_control()).collect::<String>());
        }
    }
    lines.join("\n").trim().to_string()
}

/// Why this copy cannot be replaced, if so: only the one that the installer leaves is.
fn blocked(new: Version) -> Option<String> {
    let page = new.page();
    if !cfg!(target_os = "linux") {
        return Some(say!(
            "Aquí todavía no se puede actualizar sola. La versión nueva está en {}",
            "It can't update itself here yet. The new version is at {}",
            page
        ));
    }
    let ours = std::env::current_exe().ok().zip(programs()).is_some_and(|(exe, folder)| is_installed(&exe, &folder));
    (!ours).then(|| {
        say!(
            "Esta copia no la puso el instalador, así que no se reemplaza. Si la compilaste desde el repositorio, usa «git pull» y compílala otra vez. Para instalarla: {}",
            "The installer didn't put this copy here, so it won't be replaced. If you built it from the repository, use `git pull` and build it again. To install it: {}",
            page
        )
    })
}

/// Where the installer leaves the programs.
fn programs() -> Option<PathBuf> {
    std::env::home_dir().map(|h| h.join(".local/bin"))
}

fn is_installed(exe: &Path, folder: &Path) -> bool {
    // Linux says this of a program that was replaced while it was open.
    let exe = exe.to_string_lossy();
    let exe = Path::new(exe.trim_end_matches(" (deleted)"));
    let real = |p: PathBuf| p.canonicalize().ok();
    PROGRAMS.iter().any(|name| {
        let same_place = real(folder.to_path_buf()).is_some_and(|f| f.join(name) == exe);
        same_place || real(folder.join(name)).is_some_and(|p| p == exe)
    })
}

/// The one that opens from now on, which may be newer than the one that is running.
fn installed_version() -> Option<Version> {
    let out = Command::new(programs()?.join(PROGRAMS[0])).arg("--version").output().ok()?;
    Version::parse(String::from_utf8_lossy(&out.stdout).trim().strip_prefix("ai-orchestra ")?)
}

/// Downloads the installer, checks that it arrived whole and runs it. Until then, nothing installed is touched.
/// `seen` is the version that the person read about and accepted.
pub fn install(seen: &str) -> Result<(), String> {
    let new = Version::parse(seen).filter(|v| *v > Version::this());
    let new = new.ok_or_else(|| say!("«{}» no es una versión más nueva.", "\"{}\" is not a newer version.", seen))?;
    if let Some(why) = blocked(new) {
        return Err(why);
    }
    let by_hand = say!(
        "Tu versión sigue igual. Puedes descargar la nueva a mano en {}",
        "Your version stays the same. You can download the new one by hand at {}",
        new.page()
    );
    let folder =
        tempfile::tempdir().map_err(|e| say!("No pude crear una carpeta temporal: {}", "Couldn't create a temporary folder: {}", e))?;
    let name = format!("ai-orchestra-{new}-linux-{}", std::env::consts::ARCH);
    let file = format!("{name}.tar.gz");
    let address = format!("{REPOSITORY}/releases/download/v{new}");

    let sums = curl(&["--max-time", "30", &format!("{address}/{SUMS}")]).map_err(|e| format!("{e} {by_hand}"))?;
    let sums = String::from_utf8_lossy(&sums);
    let expected = sum_of(&sums, &file).ok_or_else(|| {
        let no_installer = say!(
            "{} no tiene instalador para tu computadora ({}).",
            "{} has no installer for your computer ({}).",
            new,
            std::env::consts::ARCH
        );
        format!("{no_installer} {by_hand}")
    })?;
    let path = folder.path().join(&file);
    let to = path.to_string_lossy();
    // Without a limit for the whole download, only for one that stops moving.
    curl(&["--speed-limit", "1000", "--speed-time", "30", "-o", &to, &format!("{address}/{file}")])
        .map_err(|e| format!("{e} {by_hand}"))?;
    let data = fs::read(&path).map_err(|e| say!("No pude leer la descarga: {}. {}", "Couldn't read the download: {}. {}", e, by_hand))?;
    if fingerprint(&data) != expected {
        return Err(say!(
            "Lo que se descargó no es igual a lo publicado, así que no se instaló. {}",
            "The download isn't the same as what was published, so it wasn't installed. {}",
            by_hand
        ));
    }
    let unpacked = Command::new("tar").arg("-xzf").arg(&path).arg("-C").arg(folder.path()).status();
    if !unpacked.is_ok_and(|s| s.success()) {
        return Err(say!("No pude abrir la descarga. {}", "Couldn't open the download. {}", by_hand));
    }
    let done = Command::new("sh").arg(folder.path().join(name).join("install.sh")).status().is_ok_and(|s| s.success());
    if !done || installed_version() != Some(new) {
        return Err(say!(
            "La instalación no terminó. Inténtalo otra vez o descárgala a mano en {}",
            "The installation didn't finish. Try again or download it by hand at {}",
            new.page()
        ));
    }
    Ok(())
}

/// The fingerprint of a file in a list like the one of `sha256sum`.
fn sum_of<'a>(sums: &'a str, file: &str) -> Option<&'a str> {
    sums.lines()
        .filter_map(|l| l.split_once(char::is_whitespace))
        .find(|(_, name)| name.trim_start_matches([' ', '*']) == file)
        .map(|(sum, _)| sum)
}

/// The one of the system: it already knows its certificates and its proxy. Only over a safe connection, also if it is sent elsewhere.
fn curl(args: &[&str]) -> Result<Vec<u8>, String> {
    let out = Command::new("curl").args(["--proto", "=https", "-fsSL", "--connect-timeout", "10"]).args(args).output();
    match out {
        Ok(o) if o.status.success() => Ok(o.stdout),
        // 22 is an answer from GitHub that says no.
        Ok(o) if o.status.code() == Some(22) => Err(say!("GitHub no tiene lo que se buscó.", "GitHub doesn't have what was looked for.")),
        Ok(_) => Err(say!(
            "No pude conectarme a GitHub. Revisa tu conexión e inténtalo otra vez.",
            "Couldn't connect to GitHub. Check your connection and try again."
        )),
        Err(_) => Err(say!("Para actualizar hace falta `curl`, y no está instalado.", "Updating needs `curl`, and it isn't installed.")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(text: &str) -> Version {
        Version::parse(text).unwrap()
    }

    #[test]
    fn compares_versions_by_number() {
        assert!(v("0.10.0") > v("0.9.9") && v("1.0.0") > v("0.10.0") && v("0.1.0") == v("0.1.0"));
        for bad in ["", "1.0", "1.0.0.0", "1.0.0-beta", "1..0", "+1.0.0", "1.0.x", "../../1.0.0"] {
            assert_eq!(Version::parse(bad), None, "{bad}");
        }
        assert_eq!(Version::this().to_string(), env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn tells_only_what_is_new() {
        let history = "# Versiones\n\n## Historial\n\n### 0.3.0 (hoy)\n\n- Tres.\n\n### 0.2.0 (ayer)\n\n- Dos\u{1b}[2J.\n\n### 0.1.0 (antes)\n\n- Uno.\n\n## Otra cosa\n\nNo.\n";
        assert_eq!(between(history, v("0.1.0"), v("0.2.0")), "0.2.0 (ayer)\n\n- Dos[2J.");
        assert_eq!(between(history, v("0.1.0"), v("0.3.0")), "0.3.0 (hoy)\n\n- Tres.\n\n0.2.0 (ayer)\n\n- Dos[2J.");
        assert_eq!(between(history, v("0.0.9"), v("0.1.0")), "0.1.0 (antes)\n\n- Uno.");
        assert_eq!(between("sin historial", v("0.1.0"), v("0.2.0")), "");
    }

    #[test]
    fn knows_the_copy_of_the_installer_even_when_it_was_replaced() {
        let home = tempfile::tempdir().unwrap();
        let bin = home.path().canonicalize().unwrap().join("bin");
        fs::create_dir(&bin).unwrap();
        fs::write(bin.join("ai-orchestra-window"), "").unwrap();
        assert!(is_installed(&bin.join("ai-orchestra-window"), &bin));
        assert!(is_installed(&bin.join("ai-orchestra-window (deleted)"), &bin));
        assert!(!is_installed(&bin.join("otro"), &bin));
        assert!(!is_installed(&home.path().join("ai-orchestra-window"), &bin));
    }

    #[test]
    fn installs_only_a_newer_version() {
        for bad in [env!("CARGO_PKG_VERSION"), "0.0.1", "../9.9.9", ""] {
            assert!(install(bad).unwrap_err().contains("no es una versión más nueva"), "{bad}");
        }
    }

    #[test]
    fn finds_the_fingerprint_of_its_file() {
        let sums = "aa  otro.tar.gz\nbb  mio.tar.gz\ncc *tambien.tar.gz\n";
        assert_eq!((sum_of(sums, "mio.tar.gz"), sum_of(sums, "tambien.tar.gz"), sum_of(sums, "io.tar.gz")), (Some("bb"), Some("cc"), None));
    }
}
