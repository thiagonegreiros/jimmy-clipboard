#!/usr/bin/env bash
# Gera o AppImage do jimmy-clipboard e mostra o comando para publicar a release (não publica).
# Na primeira vez o Tauri baixa o AppRun e o linuxdeploy do GitHub (precisa de rede).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
VERSION="$(python3 -c 'import json; print(json.load(open("src-tauri/tauri.conf.json"))["version"])')"
FILE="src-tauri/target/release/bundle/appimage/jimmy-clipboard_${VERSION}_amd64.AppImage"

pnpm install --frozen-lockfile
pnpm tauri build --bundles appimage

[[ -f "$FILE" ]] || { echo "AppImage não encontrado em $FILE" >&2; exit 1; }
echo
echo "AppImage: $ROOT/$FILE ($(du -h "$FILE" | cut -f1))"
echo
echo "Para publicar (confira antes, a release fica pública):"
echo "  gh release create v${VERSION} \"$FILE\" --title \"jimmy-clipboard ${VERSION}\" --notes \"Baixe o AppImage, dê dois cliques e siga a janela de boas-vindas.\""
