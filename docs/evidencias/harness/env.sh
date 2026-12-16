# Uso: source docs/evidencias/harness/env.sh <dir-temporario>
# Põe o shell atual no ambiente da sessão isolada e define helpers.
T="$1"
export XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" XDG_CACHE_HOME="$T/cache" XDG_RUNTIME_DIR="$T/run"
export WAYLAND_DISPLAY=jimmy-test GDK_BACKEND=wayland
unset DISPLAY
export DBUS_SESSION_BUS_ADDRESS="$(cat "$T/bus")"
# shell_eval 'código JS' -> imprime o retorno do Eval do GNOME Shell
shell_eval() {
  gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.gnome.Shell.Eval "$1"
}
# shot arquivo.png -> print da tela da sessão isolada
shot() {
  gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Screenshot \
    --method org.gnome.Shell.Screenshot.Screenshot false false "$(realpath -m "$1")" >/dev/null
}
db() { python3 - "$XDG_DATA_HOME/jimmy-clipboard/history.db" "$1" <<'PY'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
for row in c.execute(sys.argv[2]): print(row)
PY
}
