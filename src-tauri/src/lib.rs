mod commands;
mod db;
mod dbus;
mod windows;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tauri::{Manager, WindowEvent};

pub struct AppState {
    db: Mutex<db::Db>,
    /// Print congelado aberto no editor, até ser finalizado.
    capture: Mutex<Option<PathBuf>>,
    conn: zbus::Connection,
}

impl AppState {
    fn db(&self) -> Result<MutexGuard<'_, db::Db>, String> {
        self.db.lock().map_err(|e| e.to_string())
    }
}

/// Dados em ~/.local/share/jimmy-clipboard (o caminho que o plano e a doc citam).
fn data_dir() -> PathBuf {
    glib::user_data_dir().join("jimmy-clipboard")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db = db::Db::open(&data_dir())?;
            let handle = app.handle().clone();
            // Objeto registrado antes de pedir o nome: chamadas que ativaram o app não se perdem.
            let conn = tauri::async_runtime::block_on(async {
                zbus::connection::Builder::session()?
                    .serve_at(dbus::PATH, dbus::Service { app: handle })?
                    .name(dbus::NAME)?
                    .build()
                    .await
            });
            let conn = match conn {
                Ok(conn) => conn,
                Err(zbus::Error::NameTaken) => {
                    eprintln!("jimmy-clipboard já está rodando");
                    std::process::exit(0);
                }
                Err(e) => return Err(e.into()),
            };
            app.manage(AppState {
                db: Mutex::new(db),
                capture: Mutex::new(None),
                conn,
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            // As janelas são reaproveitadas: fechar só esconde.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_history,
            commands::read_image,
            commands::use_item,
            commands::delete_item,
            commands::toggle_pin,
            commands::clear_history,
            commands::hide_window,
            commands::read_capture,
            commands::pending_capture,
            commands::present_capture,
            commands::finish_capture,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
