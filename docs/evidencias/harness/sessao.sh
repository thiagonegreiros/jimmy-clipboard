#!/usr/bin/env bash
# Uso: docs/evidencias/harness/sessao.sh <dir-temporario>
# Sobe um GNOME Shell 50 headless isolado (D-Bus, dconf, dados e runtime próprios) com a extensão
# do repo, a extensão auxiliar de teste (unsafe_mode) e a ativação D-Bus do app de release.
set -euo pipefail
T="$1"; REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
rm -rf "$T"; mkdir -p "$T"/{data,config,cache,run,Pictures}; chmod 700 "$T/run"
export XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" XDG_CACHE_HOME="$T/cache" XDG_RUNTIME_DIR="$T/run"
export WAYLAND_DISPLAY=jimmy-test GDK_BACKEND=wayland
unset DISPLAY DBUS_SESSION_BUS_ADDRESS
echo "XDG_PICTURES_DIR=\"$T/Pictures\"" > "$T/config/user-dirs.dirs"

EXT="$T/data/gnome-shell/extensions"
mkdir -p "$EXT"
cp -r "$REPO/extension" "$EXT/jimmy-clipboard@thiagonegreiros.github.io"
glib-compile-schemas "$EXT/jimmy-clipboard@thiagonegreiros.github.io/schemas"
mkdir -p "$EXT/jimmy-test-helper@local"
cat > "$EXT/jimmy-test-helper@local/metadata.json" <<J
{"uuid":"jimmy-test-helper@local","name":"jimmy test helper","description":"so para teste","shell-version":["50"]}
J
cat > "$EXT/jimmy-test-helper@local/extension.js" <<J
export default class { enable() { global.context.unsafe_mode = true; } disable() {} }
J
mkdir -p "$T/data/dbus-1/services"
cat > "$T/data/dbus-1/services/io.github.thiagonegreiros.JimmyClipboard.service" <<J
[D-BUS Service]
Name=io.github.thiagonegreiros.JimmyClipboard
Exec=$REPO/src-tauri/target/release/jimmy-clipboard
J

exec dbus-run-session -- bash -c '
  echo "$DBUS_SESSION_BUS_ADDRESS" > "'"$T"'/bus"
  gsettings set org.gnome.shell enabled-extensions "[\"jimmy-clipboard@thiagonegreiros.github.io\", \"jimmy-test-helper@local\"]"
  gsettings set org.gnome.shell disable-user-extensions false
  gsettings set org.gnome.shell welcome-dialog-last-shown-version "99"
  gsettings set org.gnome.desktop.interface enable-animations false
  gsettings set org.gnome.shell.keybindings toggle-message-tray "[\"<Super>m\"]"
  exec gnome-shell --headless --wayland --no-x11 --virtual-monitor 1600x900 --wayland-display jimmy-test
' > "$T/shell.log" 2>&1
