#!/usr/bin/env bash
# Instala a extensão do GNOME Shell e libera o Super+V para o histórico.
set -euo pipefail

UUID="jimmy-clipboard@thiagonegreiros.github.io"
SRC="$(cd "$(dirname "$0")/.." && pwd)/extension"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

mkdir -p "$DEST"
cp -r "$SRC"/. "$DEST"/
glib-compile-schemas "$DEST/schemas"
echo "Extensão copiada para $DEST"

# No GNOME, Super+V abre a bandeja de notificações. Tira só essa tecla da lista.
current="$(gsettings get org.gnome.shell.keybindings toggle-message-tray)"
if [[ "$current" == *"'<Super>v'"* ]]; then
  updated="$(python3 -c 'import ast,sys; l=[k for k in ast.literal_eval(sys.argv[1]) if k != "<Super>v"]; print(l)' "$current")"
  gsettings set org.gnome.shell.keybindings toggle-message-tray "$updated"
  echo "Super+V não abre mais a bandeja de notificações (agora: $updated)."
  echo "Para desfazer: gsettings set org.gnome.shell.keybindings toggle-message-tray \"$current\""
fi

if gnome-extensions enable "$UUID" 2>/dev/null; then
  echo "Extensão ativada."
else
  echo "O GNOME no Wayland só enxerga extensão nova depois de sair e entrar na sessão."
  echo "Depois de entrar de novo, rode: gnome-extensions enable $UUID"
fi
