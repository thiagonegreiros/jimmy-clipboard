#!/usr/bin/env bash
# Uso: docs/evidencias/instalador/cn6-terminal.sh <dir-temporario> <AppImage>  (sessão nova de instalador/sessao.sh)
# CN6: --install numa home limpa; app rodando; --uninstall remove tudo, devolve a bandeja e mantém histórico e prints.
set -uo pipefail
T="$1"; AI="$2"; R="$(cd "$(dirname "$0")/../../.." && pwd)"; E="$R/docs/evidencias/instalador"
source "$E/env.sh" "$T"
L="$HOME/.local/share"; X="$L/gnome-shell/extensions/jimmy-clipboard@thiagonegreiros.github.io"
SV="$L/dbus-1/services/io.github.thiagonegreiros.JimmyClipboard.service"; DK="$L/applications/jimmy-clipboard.desktop"
estado() {
  for f in "$HOME/Applications/jimmy-clipboard.AppImage" "$X/schemas/gschemas.compiled" "$SV" "$DK" "$L/icons/hicolor/128x128/apps/jimmy-clipboard.png" "$L/jimmy-clipboard/install.json" "$L/jimmy-clipboard/history.db" "$HOME/Pictures/Screenshots/jimmy-teste.png"; do
    printf '  %-70s %s\n' "${f/$HOME/~}" "$([ -e "$f" ] && echo existe || echo ausente)"; done
  echo "  enabled-extensions: $(gsettings get org.gnome.shell enabled-extensions)"
  echo "  toggle-message-tray: $(gsettings get org.gnome.shell.keybindings toggle-message-tray)"
  echo "  processos do app: [$(app_pids | tr '\n' ' ')]"; }
cp "$AI" "$HOME/Downloads/"; F="$HOME/Downloads/$(basename "$AI")"
{ echo "# CN6: terminal (HOME=<T>/home)"; echo "## antes"; estado
  echo "## $ <Downloads>/$(basename "$AI") --install"; "$F" --install; echo "código: $?"
  echo "## depois do --install"; estado; echo "  Exec do .service: $(grep Exec "$SV")"
  echo "  install.json: $(tr -d '\n ' < "$L/jimmy-clipboard/install.json")"
  echo "## dado: app aberto pelo menu (cria o histórico) e um print em Pictures/Screenshots"
  (setsid "$HOME/Applications/jimmy-clipboard.AppImage" > "$T/app.log" 2>&1 &); sleep 5
  mkdir -p "$HOME/Pictures/Screenshots"; cp "$R/docs/evidencias/10-salvo.png" "$HOME/Pictures/Screenshots/jimmy-teste.png"
  estado
  echo "## $ ~/Applications/jimmy-clipboard.AppImage --uninstall"; "$HOME/Applications/jimmy-clipboard.AppImage" --uninstall; echo "código: $?"
  sleep 1; echo "## depois do --uninstall"; estado
  echo "  pasta de dados: $(ls -A "$L/jimmy-clipboard" | tr '\n' ' ')"; } 2>&1 | sed "s|$T|<T>|g" | tee "$E/12-cn6.txt"
