//! Comandos chamados pelo frontend. Contrato em src/api.ts.

use std::fs;

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{Content, Item};
use crate::dbus::{self, capture_dir, checked_capture_path, is_png};
use crate::{AppState, windows};

type Result<T> = std::result::Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn changed(app: &AppHandle) {
    let _ = app.emit_to("history", "history:changed", ());
}

#[tauri::command]
pub fn list_history(state: State<AppState>, query: String) -> Result<Vec<Item>> {
    state.db()?.list(&query).map_err(err)
}

#[tauri::command]
pub fn read_image(state: State<AppState>, id: i64) -> Result<Response> {
    match state.db()?.content(id).map_err(err)? {
        Some(Content::Image(path)) => fs::read(path).map(Response::new).map_err(err),
        _ => Err("item não é uma imagem".into()),
    }
}

#[tauri::command]
pub async fn use_item(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    paste: bool,
) -> Result<()> {
    let content = state.db()?.content(id).map_err(err)?.ok_or("item não existe")?;
    windows::get(&app, "history").and_then(|w| w.hide()).map_err(err)?;
    let shell = dbus::shell(&state.conn).await.map_err(err)?;
    match content {
        Content::Text(text) => shell.set_text(&text).await,
        Content::Image(path) => shell.set_image(&fs::read(path).map_err(err)?).await,
    }
    .map_err(|e| format!("extensão do GNOME não respondeu: {e}"))?;
    state.db()?.touch(id).map_err(err)?;
    changed(&app);
    if paste {
        shell.paste().await.map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn delete_item(app: AppHandle, state: State<AppState>, id: i64) -> Result<()> {
    state.db()?.delete(id).map_err(err)?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn toggle_pin(app: AppHandle, state: State<AppState>, id: i64) -> Result<()> {
    state.db()?.toggle_pin(id).map_err(err)?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn clear_history(app: AppHandle, state: State<AppState>) -> Result<()> {
    state.db()?.clear().map_err(err)?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn hide_window(app: AppHandle, label: String) -> Result<()> {
    if label != "history" && label != "capture" {
        return Err("janela desconhecida".into());
    }
    windows::get(&app, &label).and_then(|w| w.hide()).map_err(err)
}

#[tauri::command]
pub fn read_capture(path: String) -> Result<Response> {
    let path = checked_capture_path(&capture_dir(), &path).ok_or("caminho de captura inválido")?;
    fs::read(path).map(Response::new).map_err(err)
}

#[tauri::command]
pub fn pending_capture(state: State<AppState>) -> Result<Option<String>> {
    Ok(state
        .capture
        .lock()
        .map_err(err)?
        .as_ref()
        .map(|p| p.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn present_capture(app: AppHandle) -> Result<()> {
    windows::present_capture(&app).map_err(err)
}

/// Grava em <Imagens>/Screenshots/jimmy-<data local>.png sem sobrescrever; devolve o caminho absoluto.
fn save_screenshot(app: &AppHandle, png: &[u8]) -> Result<String> {
    let dir = app.path().picture_dir().map_err(err)?.join("Screenshots");
    fs::create_dir_all(&dir).map_err(err)?;
    let stamp = glib::DateTime::now_local()
        .and_then(|d| d.format("%Y-%m-%d_%H-%M-%S"))
        .map_err(err)?;
    let mut path = dir.join(format!("jimmy-{stamp}.png"));
    let mut n = 1;
    while path.exists() {
        path = dir.join(format!("jimmy-{stamp}-{n}.png"));
        n += 1;
    }
    fs::write(&path, png).map_err(err)?;
    let path = path.canonicalize().map_err(err)?;
    Ok(path.to_string_lossy().into_owned())
}

/// Corpo: PNG cru. Header `action`: copy | save | save_path | cancel. Devolve o caminho salvo
/// em "save" e "save_path".
#[tauri::command]
pub async fn finish_capture(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Request<'_>,
) -> Result<Option<String>> {
    let action = request
        .headers()
        .get("action")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();
    let png = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(_) => Vec::new(),
    };
    if action != "cancel" && !is_png(&png) {
        // A janela continua aberta: o usuário não perde o recorte.
        return Err("o recorte não é um PNG válido".into());
    }

    let saved = match action.as_str() {
        "copy" => {
            state.db()?.add_image(&png, "jimmy-clipboard").map_err(err)?;
            changed(&app);
            dbus::shell(&state.conn)
                .await
                .map_err(err)?
                .set_image(&png)
                .await
                .map_err(|e| format!("extensão do GNOME não respondeu: {e}"))?;
            None
        }
        "save" => Some(save_screenshot(&app, &png)?),
        "save_path" => {
            let path = save_screenshot(&app, &png)?;
            dbus::shell(&state.conn)
                .await
                .map_err(err)?
                .set_text(&path)
                .await
                .map_err(|e| format!("salvo em {path}, mas a extensão do GNOME não respondeu: {e}"))?;
            Some(path)
        }
        "cancel" => None,
        _ => return Err(format!("ação desconhecida: {action}")),
    };

    windows::get(&app, "capture").and_then(|w| w.hide()).map_err(err)?;
    if let Some(tmp) = state.capture.lock().map_err(err)?.take() {
        let _ = fs::remove_file(tmp);
    }
    Ok(saved)
}

// --- Instalador (modo boas-vindas) ---

#[tauri::command]
pub fn install_status() -> crate::install::Status {
    use crate::install::{Gsettings, Paths, Session, status};
    status(&Paths::from_env(), &Gsettings, &Session::detect())
}

#[tauri::command]
pub async fn run_install() -> Result<crate::install::Report> {
    use crate::install::{Gsettings, Paths, Session};
    if let Some(reason) = Session::detect().unsupported_reason() {
        return Err(reason);
    }
    let source = crate::appimage_path().ok_or("rode a partir do AppImage")?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::install::install(&Paths::from_env(), &Gsettings, &source, &crate::stop_running)
    })
    .await
    .map_err(err)
}

#[tauri::command]
pub fn logout() -> Result<()> {
    std::process::Command::new("gnome-session-quit")
        .arg("--logout")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("gnome-session-quit: {e}"))
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
