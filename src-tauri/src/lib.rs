mod commands;
mod db;
mod dbus;
pub mod install;
mod windows;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use tauri::{Manager, WindowEvent};
use zbus::fdo::{RequestNameFlags, RequestNameReply};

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

/// Caminho do AppImage em execução (variável que o AppRun define), se houver.
pub(crate) fn appimage_path() -> Option<PathBuf> {
    std::env::var_os("APPIMAGE")
        .filter(|p| !p.is_empty())
        .map(PathBuf::from)
}

/// Encerra a instância que tem o nome D-Bus (outra versão, D11) e devolve o PID dela.
pub(crate) fn stop_running() -> Result<Option<u32>, String> {
    tauri::async_runtime::block_on(async {
        let conn = zbus::Connection::session().await.map_err(|e| e.to_string())?;
        let proxy = zbus::fdo::DBusProxy::new(&conn).await.map_err(|e| e.to_string())?;
        let name = zbus::names::BusName::try_from(dbus::NAME).map_err(|e| e.to_string())?;
        let Ok(owner) = proxy.get_name_owner(name.clone()).await else {
            return Ok(None);
        };
        let pid = proxy
            .get_connection_unix_process_id(owner.into())
            .await
            .map_err(|e| e.to_string())?;
        if pid == std::process::id() {
            return Ok(None);
        }
        let status = std::process::Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("não consegui encerrar o PID {pid}"));
        }
        // Espera o nome ficar livre, para a próxima ativação subir a versão nova.
        for _ in 0..30 {
            if !proxy.name_has_owner(name.clone()).await.unwrap_or(false) {
                return Ok(Some(pid));
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        Err(format!("o PID {pid} não saiu"))
    })
}

fn print_report(report: &install::Report) {
    for step in &report.steps {
        let mark = if step.ok { "ok   " } else { "FALHA" };
        if step.detail.is_empty() {
            println!("[{mark}] {}", step.label);
        } else {
            println!("[{mark}] {}: {}", step.label, step.detail);
        }
    }
}

/// `--install` e `--uninstall`: sem janela, saída no terminal, código 0 ou 1.
fn run_cli(flag: &str) -> i32 {
    use install::{Gsettings, Paths, Session};
    let paths = Paths::from_env();
    if flag == "--install" {
        if let Some(reason) = Session::detect().unsupported_reason() {
            eprintln!("{reason}");
            return 1;
        }
        let Some(source) = appimage_path() else {
            eprintln!("Rode o --install a partir do AppImage.");
            return 1;
        };
        let report = install::install(&paths, &Gsettings, &source, &stop_running);
        print_report(&report);
        if !report.ok {
            return 1;
        }
        if let Some(legacy) = &report.legacy_binary {
            println!("O binário antigo em {legacy} deixou de ser usado; pode apagar.");
        }
        if report.needs_relogin {
            println!("Pronto. Saia e entre de novo na sessão para ativar a extensão.");
        } else {
            println!("Pronto.");
        }
        0
    } else {
        let report = install::uninstall(&paths, &Gsettings, &stop_running);
        print_report(&report);
        if !report.ok {
            return 1;
        }
        println!("{}", install::history_notice(&paths));
        0
    }
}

/// Modo boas-vindas (D8): só a janela "welcome", sem pedir o nome D-Bus.
fn run_welcome() {
    tauri::Builder::default()
        .setup(|app| {
            windows::create(app.handle(), "welcome")?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::install_status,
            commands::run_install,
            commands::logout,
            commands::quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Segunda instância (D7): abre o histórico na que está rodando e sai.
fn hand_over_to_running() -> ! {
    let opened = tauri::async_runtime::block_on(async {
        let conn = zbus::Connection::session().await?;
        conn.call_method(Some(dbus::NAME), dbus::PATH, Some(dbus::NAME), "ToggleHistory", &())
            .await
            .map(|_| ())
    });
    match opened {
        Ok(()) => eprintln!("jimmy-clipboard já está rodando; abri o histórico nele"),
        Err(e) => eprintln!("jimmy-clipboard já está rodando (não deu para abrir o histórico: {e})"),
    }
    std::process::exit(0);
}

/// Modo normal: histórico, editor de print e o serviço D-Bus.
fn run_daemon() {
    // Aberto pelo menu (e não pela ativação D-Bus, que define DBUS_STARTER_ADDRESS): mostra o histórico.
    let opened_by_user =
        appimage_path().is_some() && std::env::var_os("DBUS_STARTER_ADDRESS").is_none();
    tauri::Builder::default()
        .setup(move |app| {
            let db = db::Db::open(&data_dir())?;
            // As janelas existem antes do nome: as chamadas que ativaram o app as encontram.
            windows::create(app.handle(), "history")?;
            windows::create(app.handle(), "capture")?;
            let handle = app.handle().clone();
            // Objeto registrado antes de pedir o nome: chamadas que ativaram o app não se perdem.
            let conn = tauri::async_runtime::block_on(async {
                zbus::connection::Builder::session()?
                    .serve_at(dbus::PATH, dbus::Service { app: handle })?
                    .build()
                    .await
            })?;
            // O estado existe antes do nome: a chamada que ativou o app (o AddText da primeira
            // cópia) é entregue assim que o nome é nosso, e os métodos leem o AppState.
            app.manage(AppState {
                db: Mutex::new(db),
                capture: Mutex::new(None),
                conn: conn.clone(),
            });
            // Só DoNotQueue: sem substituição nos dois sentidos (o padrão do zbus deixa uma
            // instância tomar o nome da outra). Com o nome ocupado, o zbus 5 devolve
            // Err(NameTaken), e não Ok(Exists): a segunda instância entrega a chamada e sai.
            let reply = tauri::async_runtime::block_on(
                conn.request_name_with_flags(dbus::NAME, RequestNameFlags::DoNotQueue.into()),
            );
            match reply {
                Ok(RequestNameReply::PrimaryOwner | RequestNameReply::AlreadyOwner) => {}
                Ok(RequestNameReply::Exists | RequestNameReply::InQueue)
                | Err(zbus::Error::NameTaken) => hand_over_to_running(),
                Err(e) => return Err(e.into()),
            }
            tauri::async_runtime::spawn(exit_on_name_lost(app.handle().clone(), conn));
            if opened_by_user {
                windows::toggle_history(app.handle())?;
            }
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if let Some(flag) = std::env::args()
        .nth(1)
        .filter(|a| a == "--install" || a == "--uninstall")
    {
        std::process::exit(run_cli(&flag));
    }
    let record = install::read_record(&install::Paths::from_env());
    let appimage = appimage_path().map(|p| p.to_string_lossy().into_owned());
    if install::needs_welcome(appimage.as_deref(), record.as_ref()) {
        run_welcome();
    } else {
        run_daemon();
    }
}
