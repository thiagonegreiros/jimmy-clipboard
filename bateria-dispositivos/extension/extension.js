import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import UPower from 'gi://UPowerGlib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const K = UPower.DeviceKind;
const ICONS = new Map([
    [K.MOUSE, 'input-mouse-symbolic'],
    [K.KEYBOARD, 'input-keyboard-symbolic'],
    [K.HEADPHONES, 'audio-headphones-symbolic'],
    [K.HEADSET, 'audio-headset-symbolic'],
    [K.SPEAKERS, 'audio-speakers-symbolic'],
    [K.GAMING_INPUT, 'input-gaming-symbolic'],
    [K.PHONE, 'phone-symbolic'],
    [K.TABLET, 'input-tablet-symbolic'],
    [K.TOUCHPAD, 'input-touchpad-symbolic'],
    [K.PEN, 'input-tablet-symbolic'],
]);

const L = UPower.DeviceLevel;
const LEVEL_TEXT = new Map([
    [L.CRITICAL, 'crítica'],
    [L.LOW, 'baixa'],
    [L.NORMAL, 'normal'],
    [L.HIGH, 'alta'],
    [L.FULL, 'cheia'],
]);

// Dispositivos externos: tudo que não alimenta o próprio computador.
function isPeripheral(dev) {
    return !dev.power_supply && dev.kind !== K.LINE_POWER && dev.kind !== K.UNKNOWN;
}

function levelText(dev) {
    // Alguns dispositivos só informam um nível aproximado, sem porcentagem.
    if (dev.battery_level !== L.NONE && dev.battery_level !== L.UNKNOWN && LEVEL_TEXT.has(dev.battery_level))
        return LEVEL_TEXT.get(dev.battery_level);
    return `${Math.round(dev.percentage)}%`;
}

function iconName(dev) {
    return ICONS.get(dev.kind) ?? 'battery-symbolic';
}

function isLow(dev) {
    if (dev.battery_level === L.LOW || dev.battery_level === L.CRITICAL)
        return true;
    return (dev.battery_level === L.NONE || dev.battery_level === L.UNKNOWN) && dev.percentage <= 20;
}

const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Bateria dos Dispositivos');

        this._box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this.add_child(this._box);

        this._signals = new Map(); // object path -> {dev, id}
        this._client = null;
        this._clientIds = [];
        this._destroyed = false;
        this.visible = false;

        UPower.Client.new_async(null, (_obj, res) => {
            let client;
            try {
                client = UPower.Client.new_finish(res);
            } catch (e) {
                console.error(`[bateria-dispositivos] UPower indisponível: ${e.message}`);
                return;
            }
            if (this._destroyed)
                return;
            this._client = client;
            this._clientIds = [
                client.connect('device-added', (_c, dev) => {
                    this._watch(dev);
                    this._refresh();
                }),
                client.connect('device-removed', (_c, path) => {
                    this._unwatch(path);
                    this._refresh();
                }),
            ];
            for (const dev of client.get_devices())
                this._watch(dev);
            this._refresh();
        });
    }

    _watch(dev) {
        const path = dev.get_object_path();
        if (this._signals.has(path))
            return;
        const id = dev.connect('notify', () => this._refresh());
        this._signals.set(path, {dev, id});
    }

    _unwatch(path) {
        const entry = this._signals.get(path);
        if (!entry)
            return;
        entry.dev.disconnect(entry.id);
        this._signals.delete(path);
    }

    _refresh() {
        if (this._destroyed)
            return;

        const devices = [...this._signals.values()]
            .map(e => e.dev)
            .filter(isPeripheral)
            .sort((a, b) => (a.model || '').localeCompare(b.model || ''));

        this._box.destroy_all_children();
        this.menu.removeAll();
        this.visible = devices.length > 0;

        for (const dev of devices) {
            const text = levelText(dev);
            const low = isLow(dev);

            this._box.add_child(new St.Icon({
                icon_name: iconName(dev),
                style_class: 'system-status-icon',
            }));
            this._box.add_child(new St.Label({
                text,
                y_align: Clutter.ActorAlign.CENTER,
                style: low ? 'color: #ff7b63; margin-right: 6px;' : 'margin-right: 6px;',
            }));

            const item = new PopupMenu.PopupImageMenuItem(
                `${dev.model || 'Dispositivo'}  —  ${text}`, iconName(dev));
            item.reactive = false;
            this.menu.addMenuItem(item);
        }
    }

    destroy() {
        this._destroyed = true;
        for (const path of [...this._signals.keys()])
            this._unwatch(path);
        if (this._client) {
            for (const id of this._clientIds)
                this._client.disconnect(id);
            this._client = null;
        }
        super.destroy();
    }
});

export default class BateriaDispositivos extends Extension {
    enable() {
        this._indicator = new Indicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
