/** "<Shift><Super>s" -> "Shift+Super+S"; vários atalhos separados por vírgula. */
export function formatShortcuts(accels: string[]): string {
  return accels.map(formatAccel).join(", ");
}

function formatAccel(accel: string): string {
  const mods: string[] = [];
  const key = accel.replace(/<([^>]+)>/g, (_, m: string) => {
    mods.push(m.charAt(0).toUpperCase() + m.slice(1).toLowerCase());
    return "";
  });
  const k = key.length === 1 ? key.toUpperCase() : key;
  return [...mods, k].filter(Boolean).join("+");
}
