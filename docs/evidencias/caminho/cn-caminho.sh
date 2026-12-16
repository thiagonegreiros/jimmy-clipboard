#!/usr/bin/env bash
# Uso: docs/evidencias/caminho/cn-caminho.sh <dir-temporario-da-sessao>  (sessão de harness/sessao.sh de pé, app de teste aberto)
# Salvar e copiar o caminho: pelo atalho Ctrl+Shift+C e pelo botão da barra.
set -uo pipefail
T="$1"; R="$(cd "$(dirname "$0")/../../.." && pwd)"; E="$R/docs/evidencias/caminho"
source "$R/docs/evidencias/harness/env.sh" "$T"; source "$R/docs/evidencias/harness/input.sh"
cliptext() { shell_eval 'const St=imports.gi.St; St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD,(c,t)=>globalThis.__ct=t); "ok"' >/dev/null; sleep 0.3; shell_eval 'globalThis.__ct' | sed -E "s/^\(true, '\"(.*)\"'\)$/\1/"; }
run() { # $1 = rótulo, $2 = como disparar
  move 50 50; key "Shift_L+Super_L+s"; sleep 2; drag 200 100 500 300; sleep 0.3
  [ "$2" = botao ] && shot "$E/$1-barra.png"
  if [ "$2" = atalho ]; then key "Control_L+Shift_L+c"; else click "$BX" "$BY"; fi
  sleep 2
  local c; c=$(cliptext)
  { echo "# $1: Salvar e copiar o caminho por $2"
    echo "clipboard (texto): $c"
    echo "mimetypes: $(clip_types)"
    echo "arquivo existe? $([ -f "$c" ] && echo sim || echo não)"; [ -f "$c" ] && file "$c"
    echo "Screenshots: $(ls "$T/Pictures/Screenshots" | tr '\n' ' ')"
    echo "histórico (texto mais recente): $(db "select text,source from items where kind='text' order by used_at desc limit 1")"
    echo "janelas: $(wins)"
    echo "temporários: $(ls -A $XDG_RUNTIME_DIR/jimmy-clipboard | wc -l)"; } | tee "$E/$1.txt"
}
run 01-atalho atalho
# botão: posição lida do DOM não está disponível; vem do print da barra (BX, BY no ambiente)
