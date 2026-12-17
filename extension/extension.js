import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

// Contrato D-Bus com o app (docs/plano-mvp.md, seção "Arquitetura").
const APP_NAME = 'io.github.thiagonegreiros.JimmyClipboard';
const APP_PATH = '/io/github/thiagonegreiros/JimmyClipboard';
const APP_IFACE = APP_NAME;

const SHELL_NAME = 'io.github.thiagonegreiros.JimmyClipboard.Shell';
const SHELL_PATH = '/io/github/thiagonegreiros/JimmyClipboard/Shell';
const SHELL_IFACE_XML = `
<node>
  <interface name="io.github.thiagonegreiros.JimmyClipboard.Shell">
    <method name="SetText">
      <arg type="s" name="text" direction="in"/>
    </method>
    <method name="SetImage">
      <arg type="ay" name="png" direction="in"/>
    </method>
    <method name="Paste"/>
  </interface>
</node>`;

const TITLE_PREFIX = 'jimmy-clipboard:';
const TITLE_HISTORY = 'jimmy-clipboard:history';
const TITLE_CAPTURE = 'jimmy-clipboard:capture';

const CLIPBOARD_DEBOUNCE_MS = 150;
const PASTE_DELAY_MS = 120;
const APP_CALL_TIMEOUT_MS = 10000;

const PASSWORD_HINT = 'x-kde-passwordManagerHint';
const TEXT_MIMETYPES = ['text/plain', 'text/plain;charset=utf-8', 'UTF8_STRING', 'STRING', 'TEXT'];
const TERMINALS = ['terminal', 'ptyxis', 'kitty', 'alacritty', 'wezterm', 'ghostty', 'foot', 'konsole', 'tilix', 'terminator'];

function isOurWindow(win) {
    return (win?.get_title() ?? '').startsWith(TITLE_PREFIX);
}

function looksLikeTerminal(win) {
    const wmClass = (win?.get_wm_class() ?? '').toLowerCase();
    return TERMINALS.some(t => wmClass.includes(t));
}

export default class JimmyClipboardExtension extends Extension {
    enable() {
        this._clipboard = St.Clipboard.get_default();
        this._timeouts = new Set();
        this._clipboardTimeoutId = 0;
        this._pendingSource = '';
        this._lastWindow = null;
        this._lastWindowUnmanagedId = 0;
        this._captureMonitor = -1;
        this._windowHandlers = new Map();

        this._selection = global.display.get_selection();
        this._ownerChangedId = this._selection.connect('owner-changed',
            (_sel, type) => this._onOwnerChanged(type));

        this._windowCreatedId = global.display.connect('window-created',
            (_display, win) => this._trackWindow(win));
        for (const actor of global.get_window_actors())
            this._trackWindow(actor.get_meta_window());

        this._settings = this.getSettings();
        const modes = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;
        Main.wm.addKeybinding('toggle-history', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, modes, () => this._toggleHistory());
        Main.wm.addKeybinding('capture', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, modes, () => {
                this._capture().catch(e => console.error(`jimmy-clipboard: falha no print: ${e}`));
            });

        this._dbusImpl = Gio.DBusExportedObject.wrapJSObject(SHELL_IFACE_XML, this._shellService());
        this._dbusImpl.export(Gio.DBus.session, SHELL_PATH);
        this._nameId = Gio.bus_own_name_on_connection(Gio.DBus.session, SHELL_NAME,
            Gio.BusNameOwnerFlags.NONE, null,
            () => console.warn(`jimmy-clipboard: não consegui o nome ${SHELL_NAME} no D-Bus`));
    }

    disable() {
        Main.wm.removeKeybinding('toggle-history');
        Main.wm.removeKeybinding('capture');
        this._settings = null;

        if (this._nameId) {
            Gio.bus_unown_name(this._nameId);
            this._nameId = 0;
        }
        this._dbusImpl?.unexport();
        this._dbusImpl = null;

        this._selection.disconnect(this._ownerChangedId);
        this._selection = null;

        global.display.disconnect(this._windowCreatedId);
        for (const [win, ids] of this._windowHandlers)
            ids.forEach(id => win.disconnect(id));
        this._windowHandlers = null;

        this._setLastWindow(null);

        for (const id of this._timeouts)
            GLib.source_remove(id);
        this._timeouts = null;
        this._clipboardTimeoutId = 0;

        this._keyboard = null;
        this._clipboard = null;
    }

    // Timeout de uma vez só, removido no disable se ainda estiver pendente.
    _timeout(ms, fn) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._timeouts.delete(id);
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._timeouts.add(id);
        return id;
    }

    // --- Clipboard -> app ---

    _onOwnerChanged(type) {
        if (type !== Meta.SelectionType.SELECTION_CLIPBOARD)
            return;

        // A origem é a janela em foco no momento da cópia, não no fim do debounce.
        this._pendingSource = global.display.get_focus_window()?.get_wm_class() ?? '';

        if (this._clipboardTimeoutId) {
            GLib.source_remove(this._clipboardTimeoutId);
            this._timeouts.delete(this._clipboardTimeoutId);
        }
        this._clipboardTimeoutId = this._timeout(CLIPBOARD_DEBOUNCE_MS, () => {
            this._clipboardTimeoutId = 0;
            this._readClipboard(this._pendingSource);
        });
    }

    _readClipboard(source) {
        const mimetypes = this._clipboard.get_mimetypes(St.ClipboardType.CLIPBOARD) ?? [];
        if (mimetypes.includes(PASSWORD_HINT))
            return;

        if (mimetypes.some(m => TEXT_MIMETYPES.includes(m))) {
            this._clipboard.get_text(St.ClipboardType.CLIPBOARD, (_clip, text) => {
                if (text)
                    this._callApp('AddText', new GLib.Variant('(ss)', [text, source]));
            });
        } else if (mimetypes.includes('image/png')) {
            this._clipboard.get_content(St.ClipboardType.CLIPBOARD, 'image/png', (_clip, bytes) => {
                if (!bytes || bytes.get_size() === 0)
                    return;
                const png = GLib.Variant.new_from_bytes(new GLib.VariantType('ay'), bytes, true);
                this._callApp('AddImage', GLib.Variant.new_tuple([png, new GLib.Variant('s', source)]));
            });
        }
    }

    _callApp(method, params = null) {
        // Sem NO_AUTO_START: o app sobe por ativação D-Bus.
        Gio.DBus.session.call(APP_NAME, APP_PATH, APP_IFACE, method, params, null,
            Gio.DBusCallFlags.NONE, APP_CALL_TIMEOUT_MS, null, (conn, res) => {
                try {
                    conn.call_finish(res);
                } catch (e) {
                    console.warn(`jimmy-clipboard: ${method} falhou: ${e.message}`);
                }
            });
    }

    // --- Atalhos ---

    _toggleHistory() {
        const focus = global.display.get_focus_window();
        if (focus && !isOurWindow(focus))
            this._setLastWindow(focus);
        this._callApp('ToggleHistory');
    }

    _setLastWindow(win) {
        if (this._lastWindow === win)
            return;
        if (this._lastWindow)
            this._lastWindow.disconnect(this._lastWindowUnmanagedId);
        this._lastWindow = win;
        this._lastWindowUnmanagedId = win
            ? win.connect('unmanaged', () => this._setLastWindow(null))
            : 0;
    }

    async _capture() {
        const dir = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'jimmy-clipboard']);
        if (GLib.mkdir_with_parents(dir, 0o700) !== 0)
            throw new Error(`não consegui criar ${dir}`);

        // O print é do monitor em que está o ponteiro, e o editor abre nesse monitor.
        const monitor = global.display.get_current_monitor();
        const {x, y, width, height} = global.display.get_monitor_geometry(monitor);
        this._captureMonitor = monitor;

        const path = GLib.build_filenamev([dir, `capture-${Date.now()}.png`]);
        const file = Gio.File.new_for_path(path);
        const stream = file.replace(null, false, Gio.FileCreateFlags.PRIVATE, null);
        try {
            // Shell.Screenshot.prototype.screenshot_area já é promisificado pelo shell (ui/screenshot.js).
            await new Shell.Screenshot().screenshot_area(x, y, width, height, stream);
        } catch (e) {
            stream.close(null);
            file.delete(null);
            throw e;
        }
        stream.close(null);
        this._callApp('OpenCapture', new GLib.Variant('(s)', [path]));
    }

    // --- Interface .Shell exportada para o app ---

    _shellService() {
        return {
            SetText: text => {
                this._clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
            },
            SetImage: png => {
                this._clipboard.set_content(St.ClipboardType.CLIPBOARD, 'image/png', new GLib.Bytes(png));
            },
            Paste: () => this._paste(),
        };
    }

    _paste() {
        const win = this._lastWindow;
        const terminal = looksLikeTerminal(win);
        win?.activate(global.display.get_current_time_roundtrip());

        this._timeout(PASTE_DELAY_MS, () => {
            // Um teclado virtual só, reaproveitado entre colagens e solto no disable.
            this._keyboard ??= global.stage.context.get_backend().get_default_seat()
                .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const keyboard = this._keyboard;
            const mods = terminal
                ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L]
                : [Clutter.KEY_Control_L];
            const send = (keyval, state) =>
                keyboard.notify_keyval(GLib.get_monotonic_time(), keyval, state);

            mods.forEach(k => send(k, Clutter.KeyState.PRESSED));
            send(Clutter.KEY_v, Clutter.KeyState.PRESSED);
            send(Clutter.KEY_v, Clutter.KeyState.RELEASED);
            mods.slice().reverse().forEach(k => send(k, Clutter.KeyState.RELEASED));
        });
    }

    // --- Janelas do app ---

    _trackWindow(win) {
        if (!win || this._windowHandlers.has(win))
            return;
        const onChange = () => {
            if (!win.is_hidden())
                this._placeWindow(win);
        };
        const ids = [
            win.connect('shown', onChange),
            // No Wayland o título pode chegar depois de window-created/shown.
            win.connect('notify::title', onChange),
            win.connect('unmanaged', () => {
                ids.forEach(id => win.disconnect(id));
                this._windowHandlers.delete(win);
            }),
        ];
        this._windowHandlers.set(win, ids);
        onChange();
    }

    _placeWindow(win) {
        const title = win.get_title();
        if (title === TITLE_CAPTURE) {
            win.make_above();
            if (this._captureMonitor >= 0 && win.get_monitor() !== this._captureMonitor)
                win.move_to_monitor(this._captureMonitor);
            win.activate(global.display.get_current_time_roundtrip());
        } else if (title === TITLE_HISTORY) {
            win.make_above();
            this._moveNearPointer(win);
            win.activate(global.display.get_current_time_roundtrip());
        }
    }

    _moveNearPointer(win) {
        const [px, py] = global.get_pointer();
        const monitor = global.display.get_current_monitor();
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const frame = win.get_frame_rect();
        const x = Math.max(area.x, Math.min(px, area.x + area.width - frame.width));
        const y = Math.max(area.y, Math.min(py, area.y + area.height - frame.height));
        win.move_frame(true, x, y);
    }
}
