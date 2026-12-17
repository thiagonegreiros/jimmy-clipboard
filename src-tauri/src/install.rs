//! Instalação por usuário a partir do AppImage: cópia em ~/Applications, extensão do GNOME,
//! ativação D-Bus, atalho no menu e o Super+V. Plano em docs/plano-instalador.md.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const UUID: &str = "jimmy-clipboard@thiagonegreiros.github.io";
const SUPER_V: &str = "<Super>v";

/// Arquivos da extensão embutidos no binário (caminho relativo, conteúdo).
const EXTENSION_FILES: &[(&str, &[u8])] = &[
    ("metadata.json", include_bytes!("../../extension/metadata.json")),
    ("extension.js", include_bytes!("../../extension/extension.js")),
    (
        "schemas/org.gnome.shell.extensions.jimmy-clipboard.gschema.xml",
        include_bytes!("../../extension/schemas/org.gnome.shell.extensions.jimmy-clipboard.gschema.xml"),
    ),
    (
        "schemas/gschemas.compiled",
        include_bytes!(concat!(env!("OUT_DIR"), "/schemas/gschemas.compiled")),
    ),
];
const ICON: &[u8] = include_bytes!("../icons/128x128.png");

/// Onde cada coisa mora. Sai de HOME e XDG_DATA_HOME para os testes usarem uma home temporária.
#[derive(Debug, Clone)]
pub struct Paths {
    pub home: PathBuf,
    pub data: PathBuf,
}

impl Paths {
    pub fn from_env() -> Self {
        let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"));
        let data = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| home.join(".local/share"));
        Self { home, data }
    }
    pub fn target(&self) -> PathBuf {
        self.home.join("Applications/jimmy-clipboard.AppImage")
    }
    pub fn extension_dir(&self) -> PathBuf {
        self.data.join("gnome-shell/extensions").join(UUID)
    }
    pub fn service(&self) -> PathBuf {
        self.data
            .join("dbus-1/services/io.github.thiagonegreiros.JimmyClipboard.service")
    }
    pub fn desktop(&self) -> PathBuf {
        self.data.join("applications/jimmy-clipboard.desktop")
    }
    pub fn icon(&self) -> PathBuf {
        self.data.join("icons/hicolor/128x128/apps/jimmy-clipboard.png")
    }
    pub fn app_data(&self) -> PathBuf {
        self.data.join("jimmy-clipboard")
    }
    pub fn record(&self) -> PathBuf {
        self.app_data().join("install.json")
    }
    pub fn legacy_binary(&self) -> PathBuf {
        self.home.join(".local/bin/jimmy-clipboard")
    }
}

/// O que fica gravado em install.json.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub version: String,
    /// toggle-message-tray antes de tirarmos o Super+V; None se ele já estava livre.
    pub previous_message_tray: Option<Vec<String>>,
}

pub fn read_record(paths: &Paths) -> Option<Record> {
    serde_json::from_slice(&fs::read(paths.record()).ok()?).ok()
}

/// Lista de strings do GSettings (`as`).
pub trait Settings {
    fn get(&self, schema: &str, key: &str) -> Result<Vec<String>, String>;
    fn set(&self, schema: &str, key: &str, value: &[String]) -> Result<(), String>;
}

/// GSettings de verdade, pelo comando `gsettings`.
pub struct Gsettings;

impl Settings for Gsettings {
    fn get(&self, schema: &str, key: &str) -> Result<Vec<String>, String> {
        let out = Command::new("gsettings")
            .args(["get", schema, key])
            .output()
            .map_err(|e| format!("gsettings: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_owned());
        }
        parse_strv(&String::from_utf8_lossy(&out.stdout))
            .ok_or_else(|| format!("valor inesperado de {schema} {key}"))
    }

    fn set(&self, schema: &str, key: &str, value: &[String]) -> Result<(), String> {
        let out = Command::new("gsettings")
            .args(["set", schema, key, &format_strv(value)])
            .output()
            .map_err(|e| format!("gsettings: {e}"))?;
        if out.status.success() {
            Ok(())
        } else {
            Err(String::from_utf8_lossy(&out.stderr).trim().to_owned())
        }
    }
}

/// Lê a saída de `gsettings get` para um `as`: `['a', 'b']` ou `@as []`.
pub fn parse_strv(s: &str) -> Option<Vec<String>> {
    let s = s.trim();
    let s = s.strip_prefix("@as").map(str::trim).unwrap_or(s);
    let inner = s.strip_prefix('[')?.strip_suffix(']')?.trim();
    if inner.is_empty() {
        return Some(Vec::new());
    }
    let mut out = Vec::new();
    let mut rest = inner;
    loop {
        let q = rest.chars().next()?;
        if q != '\'' && q != '"' {
            return None;
        }
        let end = rest[1..].find(q)? + 1;
        out.push(rest[1..end].to_owned());
        rest = rest[end + 1..].trim_start();
        if rest.is_empty() {
            return Some(out);
        }
        rest = rest.strip_prefix(',')?.trim_start();
    }
}

pub fn format_strv(v: &[String]) -> String {
    let items: Vec<String> = v.iter().map(|s| format!("'{}'", s.replace('\'', ""))).collect();
    format!("[{}]", items.join(", "))
}

fn without(list: &[String], item: &str) -> Vec<String> {
    list.iter().filter(|s| *s != item).cloned().collect()
}

fn with(list: &[String], item: &str) -> Vec<String> {
    let mut out = list.to_vec();
    if !out.iter().any(|s| s == item) {
        out.push(item.to_owned());
    }
    out
}

/// Sessão em que o app funciona: GNOME Shell 50 no Wayland.
#[derive(Debug, Clone)]
pub struct Session {
    pub desktop: String,
    pub session_type: String,
    /// Saída de `gnome-shell --version`, ex. "GNOME Shell 50.1", ou vazio.
    pub shell_version: String,
}

impl Session {
    pub fn detect() -> Self {
        let shell_version = Command::new("gnome-shell")
            .arg("--version")
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
            .unwrap_or_default();
        Self {
            desktop: std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default(),
            session_type: std::env::var("XDG_SESSION_TYPE").unwrap_or_default(),
            shell_version,
        }
    }

    /// None se suportada; senão o motivo em pt-BR.
    pub fn unsupported_reason(&self) -> Option<String> {
        let gnome = self.desktop.split(':').any(|d| d.eq_ignore_ascii_case("GNOME"));
        let wayland = self.session_type == "wayland";
        let major = self
            .shell_version
            .rsplit(' ')
            .next()
            .and_then(|v| v.split('.').next())
            .and_then(|m| m.parse::<u32>().ok());
        if gnome && wayland && major == Some(50) {
            return None;
        }
        let shown = |s: &str| if s.is_empty() { "desconhecido".to_owned() } else { s.to_owned() };
        Some(format!(
            "Sessão detectada: {} ({}), {}. O Jimmy Clipboard é feito para GNOME 50 no Wayland.",
            shown(&self.desktop),
            shown(&self.session_type),
            if self.shell_version.is_empty() { "sem GNOME Shell".to_owned() } else { self.shell_version.clone() },
        ))
    }
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum State {
    NotInstalled,
    SameVersion,
    OtherVersion,
    Unsupported,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub state: State,
    pub running_version: String,
    pub installed_version: Option<String>,
    pub unsupported_reason: Option<String>,
    pub message_tray: Vec<String>,
    pub frees_super_v: bool,
    pub target: String,
}

pub fn status(paths: &Paths, settings: &dyn Settings, session: &Session) -> Status {
    let record = read_record(paths);
    let reason = session.unsupported_reason();
    let state = match (&reason, &record) {
        (Some(_), _) => State::Unsupported,
        (None, None) => State::NotInstalled,
        (None, Some(r)) if r.version == VERSION => State::SameVersion,
        (None, Some(_)) => State::OtherVersion,
    };
    let message_tray = settings
        .get("org.gnome.shell.keybindings", "toggle-message-tray")
        .unwrap_or_default();
    Status {
        state,
        running_version: VERSION.to_owned(),
        installed_version: record.map(|r| r.version),
        unsupported_reason: reason,
        frees_super_v: message_tray.iter().any(|k| k == SUPER_V),
        message_tray,
        target: paths.target().to_string_lossy().into_owned(),
    }
}

/// O modo boas-vindas só existe no AppImage, sem instalação ou com versão diferente (D9).
pub fn needs_welcome(appimage: Option<&str>, record: Option<&Record>) -> bool {
    appimage.is_some_and(|p| !p.is_empty()) && record.is_none_or(|r| r.version != VERSION)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub label: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub ok: bool,
    pub steps: Vec<Step>,
    pub needs_relogin: bool,
    pub legacy_binary: Option<String>,
}

impl Report {
    /// Registra o passo; devolve false se falhou, para parar a sequência.
    fn step(&mut self, label: &str, result: Result<String, String>) -> bool {
        let ok = result.is_ok();
        self.steps.push(Step {
            label: label.to_owned(),
            ok,
            detail: result.unwrap_or_else(|e| e),
        });
        ok
    }
}

fn io(e: std::io::Error) -> String {
    e.to_string()
}

fn write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(io)?;
    }
    fs::write(path, bytes).map_err(io)
}

fn home_relative(paths: &Paths, p: &Path) -> String {
    match p.strip_prefix(&paths.home) {
        Ok(rel) => format!("~/{}", rel.display()),
        Err(_) => p.display().to_string(),
    }
}

pub fn service_file(exec: &Path) -> String {
    format!(
        "[D-BUS Service]\nName=io.github.thiagonegreiros.JimmyClipboard\nExec={}\n",
        exec.display()
    )
}

pub fn desktop_file(exec: &Path) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName=Jimmy Clipboard\n\
         Comment=Histórico do clipboard e print com anotação\n\
         Exec=\"{}\"\nIcon=jimmy-clipboard\nTerminal=false\nCategories=Utility;\n\
         StartupNotify=false\n",
        exec.display()
    )
}

/// Instala ou atualiza a partir do AppImage em `source`. Para no primeiro passo que falhar.
/// `stop_running` encerra a instância que estiver com o nome D-Bus e devolve o PID dela.
pub fn install(
    paths: &Paths,
    settings: &dyn Settings,
    source: &Path,
    stop_running: &dyn Fn() -> Result<Option<u32>, String>,
) -> Report {
    let mut r = Report::default();
    let target = paths.target();
    let previous = read_record(paths);

    let copy = || -> Result<String, String> {
        let same = fs::canonicalize(source).ok() == fs::canonicalize(&target).ok();
        if same {
            return Ok("já está no lugar".into());
        }
        let dir = target.parent().unwrap();
        fs::create_dir_all(dir).map_err(io)?;
        // Copia para um temporário e renomeia: substitui mesmo com a versão antiga rodando.
        let tmp = dir.join(".jimmy-clipboard.AppImage.tmp");
        fs::copy(source, &tmp).map_err(io)?;
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o755)).map_err(io)?;
        fs::rename(&tmp, &target).map_err(io)?;
        Ok(home_relative(paths, &target))
    };
    if !r.step("Copiar o app para ~/Applications", copy()) {
        return r;
    }

    let ext = paths.extension_dir();
    let changed = EXTENSION_FILES
        .iter()
        .any(|(rel, bytes)| fs::read(ext.join(rel)).ok().as_deref() != Some(*bytes));
    let extension = || -> Result<String, String> {
        if changed {
            for (rel, bytes) in EXTENSION_FILES {
                write(&ext.join(rel), bytes)?;
            }
            Ok(home_relative(paths, &ext))
        } else {
            Ok("sem mudanças".into())
        }
    };
    if !r.step("Instalar a extensão do GNOME Shell", extension()) {
        return r;
    }
    r.needs_relogin = changed;

    let enable = || -> Result<String, String> {
        let enabled = settings.get("org.gnome.shell", "enabled-extensions")?;
        settings.set("org.gnome.shell", "enabled-extensions", &with(&enabled, UUID))?;
        let disabled = settings.get("org.gnome.shell", "disabled-extensions")?;
        if disabled.iter().any(|u| u == UUID) {
            settings.set("org.gnome.shell", "disabled-extensions", &without(&disabled, UUID))?;
        }
        Ok("ativa a partir da próxima sessão".into())
    };
    if !r.step("Ativar a extensão", enable()) {
        return r;
    }

    let service = || {
        write(&paths.service(), service_file(&target).as_bytes())?;
        Ok(home_relative(paths, &paths.service()))
    };
    if !r.step("Registrar a ativação D-Bus", service()) {
        return r;
    }

    let menu = || {
        write(&paths.icon(), ICON)?;
        write(&paths.desktop(), desktop_file(&target).as_bytes())?;
        Ok("Jimmy Clipboard".into())
    };
    if !r.step("Criar \"Jimmy Clipboard\" no menu", menu()) {
        return r;
    }

    // Na atualização, o valor original continua sendo o de antes da primeira instalação.
    let mut previous_tray = previous.as_ref().and_then(|p| p.previous_message_tray.clone());
    let mut superv = || -> Result<String, String> {
        let tray = settings.get("org.gnome.shell.keybindings", "toggle-message-tray")?;
        if !tray.iter().any(|k| k == SUPER_V) {
            return Ok("o Super+V já estava livre".into());
        }
        settings.set("org.gnome.shell.keybindings", "toggle-message-tray", &without(&tray, SUPER_V))?;
        if previous_tray.is_none() {
            previous_tray = Some(tray);
        }
        Ok("a bandeja de notificações fica sem o Super+V".into())
    };
    let ok = r.step("Liberar o Super+V", superv());
    if !ok {
        return r;
    }

    let record = Record {
        version: VERSION.to_owned(),
        previous_message_tray: previous_tray,
    };
    let save = || {
        write(&paths.record(), &serde_json::to_vec_pretty(&record).map_err(|e| e.to_string())?)?;
        Ok(home_relative(paths, &paths.record()))
    };
    if !r.step("Registrar a instalação", save()) {
        return r;
    }

    let stop = match stop_running() {
        Ok(Some(pid)) => Ok(format!("versão anterior encerrada (PID {pid})")),
        Ok(None) => Ok("nenhuma em execução".into()),
        Err(e) => Err(e),
    };
    if !r.step("Encerrar a versão em execução", stop) {
        return r;
    }

    r.legacy_binary = paths
        .legacy_binary()
        .exists()
        .then(|| paths.legacy_binary().to_string_lossy().into_owned());
    r.ok = true;
    r
}

/// Desfaz a instalação. Mantém ~/.local/share/jimmy-clipboard (histórico) e os prints.
pub fn uninstall(
    paths: &Paths,
    settings: &dyn Settings,
    stop_running: &dyn Fn() -> Result<Option<u32>, String>,
) -> Report {
    let mut r = Report::default();
    let record = read_record(paths);
    let target = paths.target();

    let stop = match stop_running() {
        Ok(Some(pid)) => Ok(format!("encerrado (PID {pid})")),
        Ok(None) => Ok("nenhuma em execução".into()),
        Err(e) => Err(e),
    };
    if !r.step("Encerrar o app em execução", stop) {
        return r;
    }

    let ext = || -> Result<String, String> {
        let enabled = settings.get("org.gnome.shell", "enabled-extensions")?;
        if enabled.iter().any(|u| u == UUID) {
            settings.set("org.gnome.shell", "enabled-extensions", &without(&enabled, UUID))?;
        }
        remove_dir(&paths.extension_dir())
    };
    if !r.step("Remover a extensão do GNOME Shell", ext()) {
        return r;
    }

    // Só apaga a ativação D-Bus se ela for nossa (a dos scripts aponta para ~/.local/bin).
    let service = || -> Result<String, String> {
        match fs::read_to_string(paths.service()) {
            Ok(s) if s == service_file(&target) => remove_file(&paths.service()),
            Ok(_) => Ok("é de outra instalação; mantida".into()),
            Err(_) => Ok("não existia".into()),
        }
    };
    if !r.step("Remover a ativação D-Bus", service()) {
        return r;
    }

    let menu = || -> Result<String, String> {
        remove_file(&paths.icon())?;
        remove_file(&paths.desktop())
    };
    if !r.step("Remover \"Jimmy Clipboard\" do menu", menu()) {
        return r;
    }

    let superv = || -> Result<String, String> {
        match record.as_ref().and_then(|r| r.previous_message_tray.as_ref()) {
            Some(prev) => {
                settings.set("org.gnome.shell.keybindings", "toggle-message-tray", prev)?;
                Ok(format!("bandeja de notificações de volta em {}", format_strv(prev)))
            }
            None => Ok("nada a devolver".into()),
        }
    };
    if !r.step("Devolver o Super+V à bandeja de notificações", superv()) {
        return r;
    }

    if !r.step("Apagar o app de ~/Applications", remove_file(&target)) {
        return r;
    }
    if !r.step("Apagar o registro da instalação", remove_file(&paths.record())) {
        return r;
    }
    r.ok = true;
    r
}

fn remove_file(p: &Path) -> Result<String, String> {
    match fs::remove_file(p) {
        Ok(()) => Ok("removido".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("não existia".into()),
        Err(e) => Err(e.to_string()),
    }
}

fn remove_dir(p: &Path) -> Result<String, String> {
    match fs::remove_dir_all(p) {
        Ok(()) => Ok("removida".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("não existia".into()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn history_notice(paths: &Paths) -> String {
    format!(
        "Seu histórico continua em {}; apague a pasta se não quiser mais.",
        home_relative(paths, &paths.app_data())
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;

    #[derive(Default)]
    struct FakeSettings(RefCell<HashMap<String, Vec<String>>>);

    impl FakeSettings {
        fn with(pairs: &[(&str, &[&str])]) -> Self {
            let s = Self::default();
            for (k, v) in pairs {
                s.0.borrow_mut().insert(k.to_string(), v.iter().map(|x| x.to_string()).collect());
            }
            s
        }
        fn value(&self, key: &str) -> Vec<String> {
            self.0.borrow().get(key).cloned().unwrap_or_default()
        }
    }

    impl Settings for FakeSettings {
        fn get(&self, schema: &str, key: &str) -> Result<Vec<String>, String> {
            Ok(self.value(&format!("{schema} {key}")))
        }
        fn set(&self, schema: &str, key: &str, value: &[String]) -> Result<(), String> {
            self.0.borrow_mut().insert(format!("{schema} {key}"), value.to_vec());
            Ok(())
        }
    }

    const TRAY: &str = "org.gnome.shell.keybindings toggle-message-tray";
    const ENABLED: &str = "org.gnome.shell enabled-extensions";

    fn sandbox() -> (Paths, PathBuf) {
        use std::sync::atomic::{AtomicU32, Ordering};
        static N: AtomicU32 = AtomicU32::new(0);
        let home = std::env::temp_dir().join(format!(
            "jimmy-install-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&home);
        fs::create_dir_all(home.join("Downloads")).unwrap();
        let src = home.join("Downloads/jimmy-clipboard_0.1.0_amd64.AppImage");
        fs::write(&src, b"appimage").unwrap();
        (Paths { data: home.join(".local/share"), home }, src)
    }

    fn no_running() -> Result<Option<u32>, String> {
        Ok(None)
    }

    fn settings() -> FakeSettings {
        FakeSettings::with(&[(TRAY, &["<Super>v", "<Super>m"]), (ENABLED, &["outra@ext"])])
    }

    #[test]
    fn parse_and_format_strv() {
        assert_eq!(parse_strv("['<Super>v', '<Super>m']\n"), Some(vec!["<Super>v".into(), "<Super>m".into()]));
        assert_eq!(parse_strv("@as []"), Some(vec![]));
        assert_eq!(parse_strv("[]"), Some(vec![]));
        assert_eq!(parse_strv("['a@b.c']"), Some(vec!["a@b.c".into()]));
        assert_eq!(parse_strv("nada"), None);
        assert_eq!(parse_strv("['a' 'b']"), None);
        assert_eq!(format_strv(&["<Super>m".into()]), "['<Super>m']");
        assert_eq!(format_strv(&[]), "[]");
    }

    #[test]
    fn install_creates_everything_and_frees_super_v() {
        let (paths, src) = sandbox();
        let s = settings();
        let r = install(&paths, &s, &src, &no_running);
        assert!(r.ok, "{:?}", r.steps);
        assert!(r.needs_relogin);
        use std::os::unix::fs::PermissionsExt;
        let meta = fs::metadata(paths.target()).unwrap();
        assert_eq!(fs::read(paths.target()).unwrap(), b"appimage");
        assert_eq!(meta.permissions().mode() & 0o111, 0o111);
        for (rel, bytes) in EXTENSION_FILES {
            assert_eq!(&fs::read(paths.extension_dir().join(rel)).unwrap(), bytes);
        }
        let service = fs::read_to_string(paths.service()).unwrap();
        assert!(service.contains(&format!("Exec={}", paths.target().display())));
        assert!(fs::read_to_string(paths.desktop()).unwrap().contains("Name=Jimmy Clipboard"));
        assert!(paths.icon().exists());
        assert_eq!(s.value(TRAY), vec!["<Super>m".to_string()]);
        assert_eq!(s.value(ENABLED), vec!["outra@ext".to_string(), UUID.to_string()]);
        let rec = read_record(&paths).unwrap();
        assert_eq!(rec.version, VERSION);
        assert_eq!(rec.previous_message_tray, Some(vec!["<Super>v".into(), "<Super>m".into()]));
        assert!(r.legacy_binary.is_none());
    }

    #[test]
    fn reinstall_keeps_original_tray_and_does_not_duplicate_uuid() {
        let (paths, src) = sandbox();
        let s = settings();
        assert!(install(&paths, &s, &src, &no_running).ok);
        let again = install(&paths, &s, &src, &no_running);
        assert!(again.ok);
        assert!(!again.needs_relogin, "extensão igual não pede sair e entrar");
        assert_eq!(s.value(ENABLED).iter().filter(|u| *u == UUID).count(), 1);
        assert_eq!(
            read_record(&paths).unwrap().previous_message_tray,
            Some(vec!["<Super>v".into(), "<Super>m".into()])
        );
    }

    #[test]
    fn install_from_the_installed_copy_does_not_copy_onto_itself() {
        let (paths, src) = sandbox();
        let s = settings();
        assert!(install(&paths, &s, &src, &no_running).ok);
        let r = install(&paths, &s, &paths.target(), &no_running);
        assert!(r.ok);
        assert_eq!(r.steps[0].detail, "já está no lugar");
        assert_eq!(fs::read(paths.target()).unwrap(), b"appimage");
    }

    #[test]
    fn uninstall_removes_artifacts_restores_tray_and_keeps_history() {
        let (paths, src) = sandbox();
        let s = settings();
        assert!(install(&paths, &s, &src, &no_running).ok);
        write(&paths.app_data().join("history.db"), b"db").unwrap();
        let r = uninstall(&paths, &s, &no_running);
        assert!(r.ok, "{:?}", r.steps);
        assert!(!paths.target().exists());
        assert!(!paths.extension_dir().exists());
        assert!(!paths.service().exists());
        assert!(!paths.desktop().exists());
        assert!(!paths.icon().exists());
        assert!(!paths.record().exists());
        assert!(paths.app_data().join("history.db").exists());
        assert_eq!(s.value(TRAY), vec!["<Super>v".to_string(), "<Super>m".to_string()]);
        assert_eq!(s.value(ENABLED), vec!["outra@ext".to_string()]);
        assert!(src.exists(), "o arquivo baixado não é nosso");
    }

    #[test]
    fn uninstall_keeps_a_service_file_from_the_scripts() {
        let (paths, _) = sandbox();
        let legacy = service_file(&paths.legacy_binary());
        write(&paths.service(), legacy.as_bytes()).unwrap();
        let r = uninstall(&paths, &settings(), &no_running);
        assert!(r.ok);
        assert_eq!(fs::read_to_string(paths.service()).unwrap(), legacy);
    }

    #[test]
    fn install_overwrites_the_scripts_service_and_reports_legacy_binary() {
        let (paths, src) = sandbox();
        write(&paths.service(), service_file(&paths.legacy_binary()).as_bytes()).unwrap();
        write(&paths.legacy_binary(), b"old").unwrap();
        let r = install(&paths, &settings(), &src, &no_running);
        assert!(r.ok);
        assert_eq!(fs::read_to_string(paths.service()).unwrap(), service_file(&paths.target()));
        assert_eq!(r.legacy_binary, Some(paths.legacy_binary().to_string_lossy().into_owned()));
    }

    #[test]
    fn super_v_already_free_is_left_alone_and_nothing_to_restore() {
        let (paths, src) = sandbox();
        let s = FakeSettings::with(&[(TRAY, &["<Super>m"])]);
        assert!(install(&paths, &s, &src, &no_running).ok);
        assert_eq!(read_record(&paths).unwrap().previous_message_tray, None);
        assert!(uninstall(&paths, &s, &no_running).ok);
        assert_eq!(s.value(TRAY), vec!["<Super>m".to_string()]);
    }

    #[test]
    fn failing_step_stops_and_reports() {
        let (paths, src) = sandbox();
        let r = install(&paths, &settings(), &src, &|| Err("sem barramento".into()));
        assert!(!r.ok);
        let last = r.steps.last().unwrap();
        assert!(!last.ok && last.detail == "sem barramento");
    }

    #[test]
    fn welcome_only_in_appimage_without_same_version() {
        let same = Record { version: VERSION.into(), previous_message_tray: None };
        let old = Record { version: "0.0.1".into(), previous_message_tray: None };
        assert!(needs_welcome(Some("/x.AppImage"), None));
        assert!(needs_welcome(Some("/x.AppImage"), Some(&old)));
        assert!(!needs_welcome(Some("/x.AppImage"), Some(&same)));
        assert!(!needs_welcome(None, None));
        assert!(!needs_welcome(Some(""), None));
    }

    #[test]
    fn status_states() {
        let (paths, src) = sandbox();
        let s = settings();
        let ok = Session { desktop: "ubuntu:GNOME".into(), session_type: "wayland".into(), shell_version: "GNOME Shell 50.1".into() };
        let st = status(&paths, &s, &ok);
        assert_eq!(st.state, State::NotInstalled);
        assert!(st.frees_super_v);
        assert!(install(&paths, &s, &src, &no_running).ok);
        assert_eq!(status(&paths, &s, &ok).state, State::SameVersion);
        write(&paths.record(), br#"{"version":"0.0.1","previousMessageTray":null}"#).unwrap();
        let st = status(&paths, &s, &ok);
        assert_eq!((st.state, st.installed_version.as_deref()), (State::OtherVersion, Some("0.0.1")));
    }

    #[test]
    fn session_support() {
        let s = |d: &str, t: &str, v: &str| Session { desktop: d.into(), session_type: t.into(), shell_version: v.into() };
        assert!(s("ubuntu:GNOME", "wayland", "GNOME Shell 50.1").unsupported_reason().is_none());
        assert!(s("GNOME", "wayland", "GNOME Shell 50").unsupported_reason().is_none());
        assert!(s("ubuntu:GNOME", "x11", "GNOME Shell 50.1").unsupported_reason().is_some());
        assert!(s("ubuntu:GNOME", "wayland", "GNOME Shell 49.2").unsupported_reason().is_some());
        let kde = s("KDE", "wayland", "").unsupported_reason().unwrap();
        assert!(kde.contains("KDE") && kde.contains("sem GNOME Shell"), "{kde}");
    }
}
