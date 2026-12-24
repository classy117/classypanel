//! Starting with Windows, only by the clock. Someone who wants notifications while the app is closed also wants them after the pc
//! was off. It's a line in the registry, like most apps have: Windows shows it under "startup apps", where it can be turned off,
//! and that choice stays. The uninstaller takes it out.
use windows::{Win32::System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegDeleteKeyValueW, RegSetKeyValueW}, Win32::Foundation::ERROR_FILE_NOT_FOUND, core::{HSTRING, w}};

const QUIETLY: &str = "--by-the-clock";

pub fn quietly(words: impl Iterator<Item = impl AsRef<str>>) -> bool {
    words.into_iter().any(|word| word.as_ref() == QUIETLY)
}

pub fn with_windows(on: bool) -> Result<(), Box<dyn std::error::Error>> {
    let (list, name) = (w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run"), w!("classypanel"));
    if !on {
        let gone = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, list, name) };
        if gone != ERROR_FILE_NOT_FOUND {
            gone.ok()?;
        }
        return Ok(());
    }
    let app = std::env::current_exe()?;
    let line = HSTRING::from(format!("\"{}\" {QUIETLY}", app.display()));
    let size = (line.len() + 1) * 2;  // in bytes, with the zero at the end
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, list, name, REG_SZ.0, Some(line.as_ptr().cast()), size as u32) }.ok()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_that_word() {
        assert!(quietly(["classypanel.exe", "--by-the-clock"].iter()));
        assert!(!quietly(["classypanel.exe", "classypanel://open?panel=https://a.b&part=--by-the-clock"].iter()));
    }
}
