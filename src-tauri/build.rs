use std::path::PathBuf;
use std::process::Command;

fn main() {
    // A extensão vai embutida no binário com o schema já compilado: quem instala o AppImage
    // não precisa de glib-compile-schemas.
    println!("cargo:rerun-if-changed=../extension");
    let out = PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("schemas");
    std::fs::create_dir_all(&out).unwrap();
    let status = Command::new("glib-compile-schemas")
        .arg("--strict")
        .arg(format!("--targetdir={}", out.display()))
        .arg("../extension/schemas")
        .status()
        .expect("glib-compile-schemas não encontrado (pacote libglib2.0-bin)");
    assert!(status.success(), "glib-compile-schemas falhou");

    tauri_build::build()
}
