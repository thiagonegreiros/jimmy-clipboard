#!/usr/bin/env bash
# Uso: docs/evidencias/instalador/sessao.sh <dir-temporario> [--manter]
# GNOME Shell 50 headless isolado com HOME=<dir>/home (D13), SEM a extensão do app nem a ativação
# D-Bus: quem instala é o AppImage. Só a extensão auxiliar de teste (unsafe_mode) vem pronta.
# --manter: não apaga a home (equivale a sair e entrar de novo na sessão).
set -euo pipefail
T="$1"; H="$T/home"
if [ "${2:-}" != --manter ]; then
  rm -rf "$T"; mkdir -p "$H"/{Downloads,Pictures,.config} "$T/run"; chmod 700 "$T/run"
  echo "XDG_PICTURES_DIR=\"$H/Pictures\"" > "$H/.config/user-dirs.dirs"
  X="$H/.local/share/gnome-shell/extensions/jimmy-test-helper@local"; mkdir -p "$X"
  echo '{"uuid":"jimmy-test-helper@local","name":"jimmy test helper","description":"so para teste","shell-version":["50"]}' > "$X/metadata.json"
  echo 'export default class { enable() { global.context.unsafe_mode = true; } disable() {} }' > "$X/extension.js"
  FRESH=1
else FRESH=0; fi
# dbus-daemon acha a home pelo getpwuid, não pelo $HOME: XDG_DATA_HOME explícito.
export XDG_DATA_HOME="$H/.local/share" XDG_CONFIG_HOME="$H/.config" XDG_CACHE_HOME="$H/.cache"
export HOME="$H" XDG_RUNTIME_DIR="$T/run" XDG_CURRENT_DESKTOP=ubuntu:GNOME XDG_SESSION_TYPE=wayland
export WAYLAND_DISPLAY=jimmy-test GDK_BACKEND=wayland
unset DISPLAY DBUS_SESSION_BUS_ADDRESS APPIMAGE
exec dbus-run-session -- bash -c '
  echo "$DBUS_SESSION_BUS_ADDRESS" > "'"$T"'/bus"
  if [ '"$FRESH"' = 1 ]; then
    gsettings set org.gnome.shell enabled-extensions "[\"jimmy-test-helper@local\"]"
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell welcome-dialog-last-shown-version "99"
    gsettings set org.gnome.desktop.interface enable-animations false
    gsettings set org.gnome.shell.keybindings toggle-message-tray "[\"<Super>v\", \"<Super>m\"]"
  fi
  exec gnome-shell --headless --wayland --no-x11 --virtual-monitor 1600x900 --wayland-display jimmy-test
' >> "$T/shell.log" 2>&1
