//! Brings the version published on GitHub. It is the only thing that uses the network, and only when a person asks for it.

use app_core::fingerprint;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");
const SUMS: &str = "SHA256SUMS.txt";

/// Three numbers, as they are written in `VERSIONADO.md`. In this order, the greater one is the newer one.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub struct Version([u32; 3]);

impl Version {
    pub fn parse(text: &str) -> Option<Self> {
        let digits = |n: &str| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit());
        let numbers = text.split('.').map(|n| digits(n).then(|| n.parse().ok())?).collect::<Option<Vec<u32>>>()?;
        numbers.try_into().ok().map(Version)
    }

    pub fn this() -> Self {
        Self::parse(env!("CARGO_PKG_VERSION")).expect("the version of the package has three numbers")
    }

    /// The page of this version, to read about it or to download it by hand.
    pub fn page(self) -> String {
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
pub fn latest() -> Result<Version, String> {
    let page = curl(&["-o", "/dev/null", "-w", "%{url_effective}", "--max-time", "30", &format!("{REPOSITORY}/releases/latest")])?;
    let page = String::from_utf8_lossy(&page);
    let version = page.rsplit_once("/releases/tag/v").and_then(|(_, v)| Version::parse(v.trim()));
    version.ok_or_else(|| format!("GitHub didn't say which version is the latest. You can see it at {REPOSITORY}/releases"))
}

/// What the history of `to` says about each version after `from`. Empty if it cannot be read: it is not needed to update.
pub fn changes(from: Version, to: Version) -> String {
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
            // It goes to a terminal, where some signs are orders.
            lines.push(line.trim_start_matches("### ").chars().filter(|c| !c.is_control()).collect::<String>());
        }
    }
    lines.join("\n").trim().to_string()
}

/// Why this copy cannot be replaced, if so: only the one that the installer leaves is.
pub fn blocked(new: Version) -> Option<String> {
    let page = new.page();
    if !cfg!(target_os = "linux") {
        return Some(format!("It can't update itself here yet. The new version is at {page}"));
    }
    let same = |a: PathBuf, b: PathBuf| a.canonicalize().ok().is_some_and(|a| Some(a) == b.canonicalize().ok());
    let installed = installed().zip(std::env::current_exe().ok()).is_some_and(|(a, b)| same(a, b));
    (!installed).then(|| {
        format!("The installer didn't put this copy here, so it won't be replaced. If you built it from the repository, use `git pull` and build it again. To install it: {page}")
    })
}

fn installed() -> Option<PathBuf> {
    std::env::home_dir().map(|h| h.join(".local/bin/ai-orchestra"))
}

/// Downloads the installer, checks that it arrived whole and runs it. Until then, nothing installed is touched.
pub fn install(new: Version) -> Result<(), String> {
    let folder = tempfile::tempdir().map_err(|e| format!("Couldn't create a temporary folder: {e}"))?;
    let name = format!("ai-orchestra-{new}-linux-{}", std::env::consts::ARCH);
    let file = format!("{name}.tar.gz");
    let address = format!("{REPOSITORY}/releases/download/v{new}");
    let by_hand = format!("Your version stays the same. You can download the new one by hand at {}", new.page());

    let sums = curl(&["--max-time", "30", &format!("{address}/{SUMS}")]).map_err(|e| format!("{e} {by_hand}"))?;
    let sums = String::from_utf8_lossy(&sums);
    let expected =
        sum_of(&sums, &file).ok_or_else(|| format!("{new} has no installer for your computer ({}). {by_hand}", std::env::consts::ARCH))?;
    let path = folder.path().join(&file);
    let to = path.to_string_lossy();
    // Without a limit for the whole download, only for one that stops moving.
    curl(&["--speed-limit", "1000", "--speed-time", "30", "-o", &to, &format!("{address}/{file}")])
        .map_err(|e| format!("{e} {by_hand}"))?;
    let data = fs::read(&path).map_err(|e| format!("Couldn't read the download: {e}. {by_hand}"))?;
    if fingerprint(&data) != expected {
        return Err(format!("The download isn't the same as what was published, so it wasn't installed. {by_hand}"));
    }
    let unpacked = Command::new("tar").arg("-xzf").arg(&path).arg("-C").arg(folder.path()).status();
    if !unpacked.is_ok_and(|s| s.success()) {
        return Err(format!("Couldn't open the download. {by_hand}"));
    }
    run_installer(&folder.path().join(name), new)
}

fn run_installer(folder: &Path, new: Version) -> Result<(), String> {
    let done = Command::new("sh").arg(folder.join("install.sh")).status().is_ok_and(|s| s.success());
    let now = installed()
        .and_then(|p| Command::new(p).arg("--version").output().ok())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    match now {
        Some(v) if done && v == format!("ai-orchestra {new}") => Ok(()),
        _ => Err(format!("The installation didn't finish. Try again or download it by hand at {}", new.page())),
    }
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
        Ok(o) if o.status.code() == Some(22) => Err("GitHub doesn't have what was looked for.".into()),
        Ok(_) => Err("Couldn't connect to GitHub. Check your connection and try again.".into()),
        Err(_) => Err("Updating needs `curl`, and it isn't installed.".into()),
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
    fn finds_the_fingerprint_of_its_file() {
        let sums = "aa  otro.tar.gz\nbb  mio.tar.gz\ncc *tambien.tar.gz\n";
        assert_eq!((sum_of(sums, "mio.tar.gz"), sum_of(sums, "tambien.tar.gz"), sum_of(sums, "io.tar.gz")), (Some("bb"), Some("cc"), None));
    }
}
