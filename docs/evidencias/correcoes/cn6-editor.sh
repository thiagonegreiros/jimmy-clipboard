#!/usr/bin/env bash
# Uso: docs/evidencias/correcoes/cn6-editor.sh <dir-temporario-da-sessao>  (sessão de harness/sessao.sh de pé, app de teste aberto)
# CN6 (texto + seta + retângulo + pixelizar + copiar), CN7 (salvar) e cancelar, pelo teclado e mouse virtuais.
set -uo pipefail
T="$1"; R="$(cd "$(dirname "$0")/../../.." && pwd)"; E="$R/docs/evidencias/correcoes"
source "$R/docs/evidencias/harness/env.sh" "$T"; source "$R/docs/evidencias/harness/input.sh"
cnt() { db "select count(*) from items where source='jimmy-clipboard'" | tr -dc 0-9; }

# CN6
n0=$(cnt)
move 50 50; key "Shift_L+Super_L+s"; sleep 2; drag 400 250 1000 600; sleep 0.3
key "a"; drag 520 420 800 520
click 653 630; key "r"; drag 820 350 970 450
key "b"; drag 445 300 545 325
key "t"; sleep 0.3; click 560 560; sleep 0.5; shot "$E/01a-campo-texto-aberto.png"
typetext "teste jimmy"; sleep 0.3; shot "$E/01b-texto-digitado.png"; key "Return"; sleep 0.5; shot "$E/01c-texto-confirmado.png"
{ echo "# CN6: depois de confirmar o texto, a captura continua aberta?"; wins; } > "$E/01-cn6.txt"
key "Return"; sleep 2
n1=$(cnt); f=$(db "select image_file from items where source='jimmy-clipboard' order by used_at desc limit 1" | tr -d "(),'")
cp "$XDG_DATA_HOME/jimmy-clipboard/images/$f" "$E/01d-recorte-copiado.png"
{ echo "## depois do Enter (copiar)"; echo "itens do jimmy-clipboard: antes $n0, depois $n1"; file "$E/01d-recorte-copiado.png"; echo "mimetypes: $(clip_types)"; echo "janelas: $(wins)"; echo "temporários: $(ls -A $XDG_RUNTIME_DIR/jimmy-clipboard | wc -l)"; } >> "$E/01-cn6.txt"

# CN7
move 50 50; key "Shift_L+Super_L+s"; sleep 2; drag 200 100 500 300; key "t"; click 260 200; typetext "salvo"; key "Return"; key "Control_L+s"; sleep 2
s=$(ls -t "$T/Pictures/Screenshots/" | head -1); cp "$T/Pictures/Screenshots/$s" "$E/02-salvo.png"
{ echo "# CN7: Ctrl+S com texto 'salvo'"; ls -la "$T/Pictures/Screenshots/"; file "$E/02-salvo.png"; echo "janelas: $(wins)"; echo "temporários: $(ls -A $XDG_RUNTIME_DIR/jimmy-clipboard | wc -l)"; } > "$E/02-cn7.txt"

# Cancelar (com campo de texto aberto: Esc fecha só o campo; o segundo Esc cancela)
n2=$(db "select count(*) from items" | tr -dc 0-9)
move 50 50; key "Shift_L+Super_L+s"; sleep 2; tmp=$(ls "$XDG_RUNTIME_DIR/jimmy-clipboard/"); drag 300 300 600 500
key "t"; click 400 400; typetext "nada"; key "Escape"; sleep 0.5
{ echo "# Cancelar"; echo "temporário durante: $tmp"; echo "depois do 1º Esc (campo aberto): $(wins)"; } > "$E/03-cancelar.txt"
shot "$E/03a-primeiro-esc.png"; key "Escape"; sleep 1.5
{ echo "depois do 2º Esc: $(wins)"; echo "temporários: $(ls -A $XDG_RUNTIME_DIR/jimmy-clipboard | wc -l)"; echo "itens antes $n2, depois $(db 'select count(*) from items' | tr -dc 0-9)"; echo "Screenshots: $(ls $T/Pictures/Screenshots | wc -l)"; } >> "$E/03-cancelar.txt"
cat "$E/01-cn6.txt" "$E/02-cn7.txt" "$E/03-cancelar.txt"
