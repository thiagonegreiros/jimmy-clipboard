# Uso: source docs/evidencias/instalador/env.sh <dir-temporario>  (sessão de instalador/sessao.sh)
T="$1"
export XDG_DATA_HOME="$T/home/.local/share" XDG_CONFIG_HOME="$T/home/.config" XDG_CACHE_HOME="$T/home/.cache"
export HOME="$T/home" XDG_RUNTIME_DIR="$T/run" XDG_CURRENT_DESKTOP=ubuntu:GNOME XDG_SESSION_TYPE=wayland
export WAYLAND_DISPLAY=jimmy-test GDK_BACKEND=wayland
unset DISPLAY APPIMAGE
export DBUS_SESSION_BUS_ADDRESS="$(cat "$T/bus")"
shell_eval() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "$1"; }
shot() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Screenshot \
    --method org.gnome.Shell.Screenshot.Screenshot false false "$(realpath -m "$1")" >/dev/null; }
db() { python3 - "$HOME/.local/share/jimmy-clipboard/history.db" "$1" <<'PY'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
for row in c.execute(sys.argv[2]): print(row)
PY
}
# pids do app nesta sessão (processos cujo HOME é o desta sessão)
app_pids() { for p in $(pgrep -u "$(id -u)" -f 'jimmy-clipboard'); do
  grep -qz "^HOME=$HOME\$" /proc/$p/environ 2>/dev/null && [ "$(cat /proc/$p/comm)" = jimmy-clipboard ] && echo $p; done; }
