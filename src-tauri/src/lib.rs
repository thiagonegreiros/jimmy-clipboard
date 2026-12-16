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

/// Sem o nome D-Bus o app não recebe mais nada da extensão: sai em vez de ficar órfão.
async fn exit_on_name_lost(app: tauri::AppHandle, conn: zbus::Connection) {
    use zbus::export::futures_core::Stream;
    let lost = async {
        let proxy = zbus::fdo::DBusProxy::new(&conn).await?;
        let mut stream = proxy.receive_name_lost_with_args(&[(0, dbus::NAME)]).await?;
        std::future::poll_fn(|cx| std::pin::Pin::new(&mut stream).poll_next(cx)).await;
        zbus::Result::Ok(())
    };
    match lost.await {
        Ok(()) => {
            eprintln!("jimmy-clipboard perdeu o nome D-Bus; saindo");
            app.exit(0);
        }
        Err(e) => eprintln!("jimmy-clipboard: não deu para observar NameLost: {e}"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let db = db::Db::open(&data_dir())?;
            let handle = app.handle().clone();
            // Objeto registrado antes de pedir o nome: chamadas que ativaram o app não se perdem.
            let conn = tauri::async_runtime::block_on(async {
                // Sem substituição nos dois sentidos: a segunda instância recebe NameTaken
                // (o padrão do zbus deixa uma tomar o nome da outra).
                zbus::connection::Builder::session()?
                    .serve_at(dbus::PATH, dbus::Service { app: handle })?
                    .name(dbus::NAME)?
                    .allow_name_replacements(false)
                    .replace_existing_names(false)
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
            tauri::async_runtime::spawn(exit_on_name_lost(app.handle().clone(), conn.clone()));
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
