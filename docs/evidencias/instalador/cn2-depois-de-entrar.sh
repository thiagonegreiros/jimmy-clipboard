#!/usr/bin/env bash
# Uso: docs/evidencias/instalador/cn2-depois-de-entrar.sh <dir-temporario> [pasta-de-evidências]  (sessão reiniciada com --manter, depois do CN1)
# CN2: download apagado; copiar texto, Super+V, Shift+Super+S; o processo é a cópia de ~/Applications.
set -uo pipefail
T="$1"; R="$(cd "$(dirname "$0")/../../.." && pwd)"; E="${2:-$R/docs/evidencias/instalador}"; S="$(dirname "$T")"
source "$R/docs/evidencias/instalador/env.sh" "$T"; source "$R/docs/evidencias/harness/input.sh"
rm -f "$HOME"/Downloads/*.AppImage
(setsid gjs -m "$R/docs/evidencias/harness/alvo.js" "$S/alvo-out.txt" > "$S/alvo.log" 2>&1 & echo $! > "$S/alvo.pid"); sleep 3
click 800 450; typetext "primeira copia depois de entrar"; key "Control_L+a"; key "Control_L+c"; sleep 4
P=$(app_pids)
key "Super_L+v"; sleep 2; shot "$E/04-cn2-super-v.png"; W1=$(wins); key "Escape"; sleep 1
move 50 50; key "Shift_L+Super_L+s"; sleep 3; shot "$E/05-cn2-print.png"; W2=$(wins); key "Escape"; sleep 1
{ echo "# CN2: depois de sair e entrar (sessão reiniciada com a mesma home), download apagado"
  echo "Downloads: [$(ls -A "$HOME/Downloads")]"
  echo "extensões: $(shell_eval 'JSON.stringify(Main.extensionManager.getUuids().filter(u=>u.startsWith("jimmy")).map(u=>[u, Main.extensionManager.lookup(u).state]))')"
  echo "processos do app: $P"
  for p in $P; do echo "  $p exe=$(readlink /proc/$p/exe)"; tr '\0' '\n' < /proc/$p/environ | grep -E '^(APPIMAGE|DBUS_STARTER_ADDRESS)=' | sed 's/^/    /'; done
  echo "panics no shell.log: $(grep -c 'panicked' "$T/shell.log")"
  echo "histórico:"; db "select kind,text,source from items order by used_at desc"
  echo "janelas com Super+V: $W1"; echo "janelas com Shift+Super+S: $W2"; } | tee "$E/04-cn2.txt"
