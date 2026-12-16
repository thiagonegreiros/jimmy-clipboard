// Uso: gjs -m docs/evidencias/harness/alvo.js <arquivo-saida> [png-para-F5]
// App de teste GTK4: origem (Ctrl+C no texto, F5 imagem, F6 texto marcado como senha,
// F7 rajada de 305 textos) e destino (grava o texto do buffer em <arquivo-saida> a cada mudança).
import Gtk from 'gi://Gtk?version=4.0';
import Gdk from 'gi://Gdk?version=4.0';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

const [out, png] = ARGV;
const app = new Gtk.Application({application_id: 'io.test.Alvo'});
app.connect('activate', () => {
  const win = new Gtk.ApplicationWindow({application: app, title: 'alvo', default_width: 700, default_height: 400});
  const view = new Gtk.TextView({monospace: true});
  view.buffer.connect('changed', () => {
    const b = view.buffer;
    GLib.file_set_contents(out, b.get_text(b.get_start_iter(), b.get_end_iter(), false));
  });
  const clip = Gdk.Display.get_default().get_clipboard();
  const enc = s => new GLib.Bytes(new TextEncoder().encode(s));
  const keys = new Gtk.EventControllerKey();
  keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE);
  keys.connect('key-pressed', (_c, keyval) => {
    if (keyval === Gdk.KEY_F5 && png) {
      const v = new GObject.Value();
      v.init(Gdk.Texture.$gtype);
      v.set_object(Gdk.Texture.new_from_filename(png));
      clip.set_content(Gdk.ContentProvider.new_for_value(v));
      return true;
    }
    if (keyval === Gdk.KEY_F6) {
      clip.set_content(Gdk.ContentProvider.new_union([
        Gdk.ContentProvider.new_for_bytes('text/plain;charset=utf-8', enc('senha-super-secreta')),
        Gdk.ContentProvider.new_for_bytes('x-kde-passwordManagerHint', enc('secret')),
      ]));
      return true;
    }
    if (keyval === Gdk.KEY_F7) {
      let i = 0;
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        clip.set_content(Gdk.ContentProvider.new_for_bytes('text/plain;charset=utf-8', enc(`rajada ${i}`)));
        return ++i < 305 ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
      });
      return true;
    }
    return false;
  });
  win.add_controller(keys);
  win.set_child(view);
  win.present();
});
app.run([]);
