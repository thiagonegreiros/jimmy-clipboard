#!/usr/bin/env bash
# Instala a extensão Bateria dos Dispositivos no GNOME Shell.
set -euo pipefail

UUID="bateria-dispositivos@negreiros.local"
SRC="$(cd "$(dirname "$0")" && pwd)/extension"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

mkdir -p "$DEST"
cp -r "$SRC"/. "$DEST"/
echo "Extensão copiada para $DEST"

if gnome-extensions enable "$UUID" 2>/dev/null; then
  echo "Extensão ativada."
else
  echo "O GNOME no Wayland só enxerga extensão nova depois de sair e entrar na sessão."
  echo "Depois de entrar de novo, rode: gnome-extensions enable $UUID"
fi
