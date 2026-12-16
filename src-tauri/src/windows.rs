//! Mostrar e esconder as duas janelas. Ativar e posicionar fica com a extensão.

use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

pub fn get(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    app.get_webview_window(label)
        .ok_or_else(|| tauri::Error::WindowNotFound)
}

pub fn toggle_history(app: &AppHandle) -> tauri::Result<()> {
    let w = get(app, "history")?;
    if w.is_visible()? {
        w.hide()
    } else {
        let _ = app.emit_to("history", "history:open", ());
        w.show()?;
        w.set_focus()
    }
}

pub fn present_capture(app: &AppHandle) -> tauri::Result<()> {
    let w = get(app, "capture")?;
    w.set_fullscreen(true)?;
    w.show()?;
    w.set_focus()
}
