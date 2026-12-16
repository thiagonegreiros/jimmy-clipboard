#!/usr/bin/env bash
# Compila o app e registra a ativação D-Bus (a extensão sobe o app quando precisa).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$HOME/.local/bin/jimmy-clipboard"
SERVICE="$HOME/.local/share/dbus-1/services/io.github.thiagonegreiros.JimmyClipboard.service"

cd "$ROOT"
pnpm install --frozen-lockfile
pnpm tauri build --no-bundle

install -Dm755 src-tauri/target/release/jimmy-clipboard "$BIN"
mkdir -p "$(dirname "$SERVICE")"
cat > "$SERVICE" <<SERVICE
[D-BUS Service]
Name=io.github.thiagonegreiros.JimmyClipboard
Exec=$BIN
SERVICE

echo "App instalado em $BIN"
echo "Ativação D-Bus em $SERVICE"
# Se uma versão antiga estiver rodando, ela continua dona do nome até sair.
pkill -x jimmy-clipboard 2>/dev/null && echo "Versão anterior encerrada." || true
