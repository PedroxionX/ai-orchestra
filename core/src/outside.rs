//! The terminals of the person that can be opened in a folder, in a window of their own. This only says which ones are known and how each
//! one is asked: finding them and opening them is of `terminal/`.

use serde::Deserialize;
use std::path::Path;

#[derive(Debug, Clone, Deserialize)]
pub struct Outside {
    /// As the button says it, and as it is chosen.
    #[serde(rename = "nombre")]
    pub name: String,
    /// By its name or by where it is. The first that is there.
    #[serde(rename = "programas")]
    pub programs: Vec<String>,
    #[serde(rename = "argumentos")]
    args: Vec<String>,
    /// The only system that has it.
    #[serde(default, rename = "sistema")]
    system: Option<String>,
}

#[derive(Deserialize)]
struct Known {
    #[serde(rename = "terminales")]
    all: Vec<Outside>,
}

/// The ones of this system. The first ones go before if the person didn't choose.
pub fn known() -> Vec<Outside> {
    let known: Known = toml::from_str(include_str!("../../config/terminales.toml")).expect("config/terminales.toml is valid");
    known.all.into_iter().filter(|o| o.system.as_deref().is_none_or(|s| s == std::env::consts::OS)).collect()
}

impl Outside {
    pub fn args(&self, folder: &Path) -> Vec<String> {
        self.args.iter().map(|a| a.replace("{carpeta}", &folder.display().to_string())).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_one_is_told_the_folder() {
        let all = known();
        assert_eq!(all.iter().find(|o| o.name == "kitty").unwrap().args(Path::new("/una carpeta")), ["--directory=/una carpeta"]);
        for one in &all {
            assert!(!one.programs.is_empty() && one.args(Path::new("/x")).iter().any(|a| a.contains("/x")), "{}", one.name);
        }
        assert_eq!(all.iter().any(|o| o.name == "Terminal"), cfg!(target_os = "macos"));
    }
}
