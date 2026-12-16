//! Serviço D-Bus do app (chamado pela extensão) e proxy da interface que a extensão exporta.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Emitter, Manager};

use crate::{AppState, windows};

pub const NAME: &str = "io.github.thiagonegreiros.JimmyClipboard";
pub const PATH: &str = "/io/github/thiagonegreiros/JimmyClipboard";

const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";

pub fn is_png(bytes: &[u8]) -> bool {
    bytes.starts_with(PNG_MAGIC)
}

/// Onde a extensão grava os prints congelados.
pub fn capture_dir() -> PathBuf {
    std::env::var_os("XDG_RUNTIME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("jimmy-clipboard")
}

/// Aceita só `<capture_dir>/capture-*.png` que existe (resolve links e `..`).
pub fn checked_capture_path(dir: &Path, path: &str) -> Option<PathBuf> {
    let path = Path::new(path).canonicalize().ok()?;
    let dir = dir.canonicalize().ok()?;
    let name = path.file_name()?.to_str()?;
    (path.parent() == Some(dir.as_path()) && name.starts_with("capture-") && name.ends_with(".png"))
        .then_some(path)
}

pub struct Service {
    pub app: AppHandle,
}

fn fail(e: impl std::fmt::Display) -> zbus::fdo::Error {
    zbus::fdo::Error::Failed(e.to_string())
}

#[zbus::interface(name = "io.github.thiagonegreiros.JimmyClipboard")]
impl Service {
    fn add_text(&self, text: String, source: String) -> zbus::fdo::Result<()> {
        if text.is_empty() {
            return Ok(());
        }
        let state = self.app.state::<AppState>();
        state.db().map_err(fail)?.add_text(&text, &source).map_err(fail)?;
        let _ = self.app.emit_to("history", "history:changed", ());
        Ok(())
    }

    fn add_image(&self, png: Vec<u8>, source: String) -> zbus::fdo::Result<()> {
        if !is_png(&png) {
            return Err(zbus::fdo::Error::InvalidArgs("não é um PNG".into()));
        }
        let state = self.app.state::<AppState>();
        state.db().map_err(fail)?.add_image(&png, &source).map_err(fail)?;
        let _ = self.app.emit_to("history", "history:changed", ());
        Ok(())
    }

    fn open_capture(&self, path: String) -> zbus::fdo::Result<()> {
        let path = checked_capture_path(&capture_dir(), &path)
            .ok_or_else(|| zbus::fdo::Error::InvalidArgs("caminho de captura inválido".into()))?;
        let state = self.app.state::<AppState>();
        let previous = state.capture.lock().map_err(fail)?.replace(path.clone());
        if let Some(old) = previous.filter(|old| *old != path) {
            let _ = std::fs::remove_file(old);
        }
        let path = path.to_string_lossy().into_owned();
        let _ = self
            .app
            .emit_to("capture", "capture:open", serde_json::json!({ "path": path }));
        Ok(())
    }

    fn toggle_history(&self) -> zbus::fdo::Result<()> {
        windows::toggle_history(&self.app).map_err(fail)
    }
}

/// Interface exportada pela extensão do GNOME Shell (dona do clipboard e do teclado).
#[zbus::proxy(
    interface = "io.github.thiagonegreiros.JimmyClipboard.Shell",
    default_service = "io.github.thiagonegreiros.JimmyClipboard.Shell",
    default_path = "/io/github/thiagonegreiros/JimmyClipboard/Shell"
)]
pub trait Shell {
    fn set_text(&self, text: &str) -> zbus::Result<()>;
    fn set_image(&self, png: &[u8]) -> zbus::Result<()>;
    fn paste(&self) -> zbus::Result<()>;
}

pub async fn shell(conn: &zbus::Connection) -> zbus::Result<ShellProxy<'static>> {
    ShellProxy::builder(conn)
        .cache_properties(zbus::proxy::CacheProperties::No)
        .build()
        .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_path_must_be_a_capture_png_inside_the_dir() {
        let base = std::env::temp_dir().join(format!("jimmy-cap-{}", std::process::id()));
        let dir = base.join("jimmy-clipboard");
        std::fs::create_dir_all(&dir).unwrap();
        let ok = dir.join("capture-1.png");
        std::fs::write(&ok, b"x").unwrap();
        std::fs::write(dir.join("other.png"), b"x").unwrap();
        std::fs::write(base.join("capture-2.png"), b"x").unwrap();

        assert_eq!(checked_capture_path(&dir, ok.to_str().unwrap()), Some(ok.canonicalize().unwrap()));
        assert!(checked_capture_path(&dir, dir.join("other.png").to_str().unwrap()).is_none());
        assert!(checked_capture_path(&dir, dir.join("../capture-2.png").to_str().unwrap()).is_none());
        assert!(checked_capture_path(&dir, dir.join("capture-404.png").to_str().unwrap()).is_none());
        assert!(checked_capture_path(&dir, "/etc/passwd").is_none());
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn png_magic() {
        assert!(is_png(b"\x89PNG\r\n\x1a\nresto"));
        assert!(!is_png(b"GIF89a"));
        assert!(!is_png(b""));
    }
}
