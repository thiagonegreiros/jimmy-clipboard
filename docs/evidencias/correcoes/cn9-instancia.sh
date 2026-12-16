#!/usr/bin/env bash
# Uso: docs/evidencias/correcoes/cn9-instancia.sh <dir-temporario-da-sessao>  (app já rodando na sessão)
# CN9: segunda instância sai com mensagem e código 0; a primeira continua dona do nome.
set -uo pipefail
T="$1"; R="$(cd "$(dirname "$0")/../../.." && pwd)"
source "$R/docs/evidencias/harness/env.sh" "$T"; source "$R/docs/evidencias/harness/input.sh"
owner() { local u; u=$(gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.GetNameOwner io.github.thiagonegreiros.JimmyClipboard | grep -oE ":[0-9.]+"); gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.GetConnectionUnixProcessID "$u" | grep -oE "[0-9]+\b" | tail -1; }
echo "# CN9"
echo "dono antes: PID $(owner)"
echo "processos antes: $(pgrep -f release/jimmy-clipboard | tr '\n' ' ')"
timeout 20 "$R/src-tauri/target/release/jimmy-clipboard"; echo "código de saída da segunda: $?"
echo "dono depois: PID $(owner)"
echo "processos depois: $(pgrep -f release/jimmy-clipboard | tr '\n' ' ')"
key "Super_L+v"; sleep 1.5; echo "Super+V depois: $(wins)"; key "Escape"; sleep 0.5
