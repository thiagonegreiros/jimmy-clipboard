# Uso: source docs/evidencias/harness/input.sh (depois do env.sh)
# Teclado e mouse virtuais do Clutter na sessão isolada, como um usuário.
_ji='const C=imports.gi.Clutter,G=imports.gi.GLib;const s=global.stage.context.get_backend().get_default_seat();globalThis.__k??=s.create_virtual_device(C.InputDeviceType.KEYBOARD_DEVICE);globalThis.__p??=s.create_virtual_device(C.InputDeviceType.POINTER_DEVICE);const t=()=>G.get_monotonic_time();'
# _play '[[keyval,1|0],...]': toca a sequência no teclado virtual, 30 ms entre eventos
_play() {
  shell_eval "$_ji const seq=$1; let i=0; G.timeout_add(0,30,()=>{const [k,p]=seq[i]; __k.notify_keyval(t(),k,p?C.KeyState.PRESSED:C.KeyState.RELEASED); return ++i<seq.length;}); seq.length" \
    | grep -oE "[0-9]+" | tail -1 | { read n; sleep "$(python3 -c "print(${n:-0}*0.03+0.3)")"; }
}
# key "Control_L+Shift_L+v" | key Return (nomes de Clutter.KEY_*)
key() {
  local seq
  seq=$(shell_eval "$_ji const ks='$1'.split('+').map(n=>C['KEY_'+n]); ks.some(k=>k===undefined)?'ERRO':JSON.stringify([...ks.map(k=>[k,1]),...ks.slice().reverse().map(k=>[k,0])])" | sed -E "s/^\(true, '\"(.*)\"'\)$/\1/; s/\\\\//g")
  [[ "$seq" == *ERRO* || -z "$seq" ]] && { echo "falha key $1"; return 1; }
  _play "$seq"
}
# typetext "texto ascii"
typetext() {
  local seq
  seq=$(python3 -c 'import json,sys; print(json.dumps([e for c in sys.argv[1] for e in ([ord(c),1],[ord(c),0])]))' "$1")
  _play "$seq"
}
move() { shell_eval "$_ji __p.notify_absolute_motion(t(),$1,$2); 'ok'" >/dev/null; sleep 0.05; }
down() { shell_eval "$_ji __p.notify_button(t(),C.BUTTON_PRIMARY,C.ButtonState.PRESSED); 'ok'" >/dev/null; sleep 0.05; }
up()   { shell_eval "$_ji __p.notify_button(t(),C.BUTTON_PRIMARY,C.ButtonState.RELEASED); 'ok'" >/dev/null; sleep 0.1; }
# drag x1 y1 x2 y2: arrasta em passos, como uma mão
drag() {
  move "$1" "$2"; down
  for i in 1 2 3 4 5 6 7 8; do move $(( $1 + ($3-$1)*i/8 )) $(( $2 + ($4-$2)*i/8 )); done
  up
}
click() { move "$1" "$2"; down; up; }
# wins: janelas abertas (título, wm_class, foco, posição)
wins() {
  shell_eval 'JSON.stringify(global.get_window_actors().map(a=>a.get_meta_window()).map(w=>{const r=w.get_frame_rect();return [w.get_title(),w.get_wm_class(),w.has_focus(),w.is_above(),r.x,r.y,r.width,r.height,w.is_fullscreen()]}))'
}
# clip_types: mimetypes do clipboard agora
clip_types() {
  shell_eval 'const St=imports.gi.St; JSON.stringify(St.Clipboard.get_default().get_mimetypes(St.ClipboardType.CLIPBOARD))'
}
