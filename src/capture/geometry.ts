// Geometria pura do editor: sem DOM, sem estado. Coordenadas em pixels CSS da janela,
// exceto onde o nome diz "image" (pixels reais do print).
import type { Handle, Phase, Point, Rect, Tool } from "./types";

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

export const clampPoint = (p: Point, W: number, H: number): Point => ({
  x: clamp(p.x, 0, W),
  y: clamp(p.y, 0, H),
});

export const pointInRect = (p: Point, r: Rect) =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function handlePoints(r: Rect): Record<Handle, Point> {
  const l = r.x, t = r.y, rr = r.x + r.w, b = r.y + r.h, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return {
    nw: { x: l, y: t }, n: { x: cx, y: t }, ne: { x: rr, y: t }, e: { x: rr, y: cy },
    se: { x: rr, y: b }, s: { x: cx, y: b }, sw: { x: l, y: b }, w: { x: l, y: cy },
  };
}

/** Alça sob o ponto. Cantos têm prioridade sobre lados. */
export function hitHandle(r: Rect, p: Point, tol = 8): Handle | null {
  const pts = handlePoints(r);
  for (const h of ["nw", "ne", "se", "sw"] as const) {
    if (Math.abs(p.x - pts[h].x) <= tol && Math.abs(p.y - pts[h].y) <= tol) return h;
  }
  const l = r.x, t = r.y, rr = r.x + r.w, b = r.y + r.h;
  const inX = p.x >= l && p.x <= rr;
  const inY = p.y >= t && p.y <= b;
  if (inX && Math.abs(p.y - t) <= tol) return "n";
  if (inX && Math.abs(p.y - b) <= tol) return "s";
  if (inY && Math.abs(p.x - l) <= tol) return "w";
  if (inY && Math.abs(p.x - rr) <= tol) return "e";
  return null;
}

/** Redimensiona a partir do retângulo do início do arrasto; cruzar a borda oposta inverte. */
export function resizeRect(orig: Rect, h: Handle, p: Point, W: number, H: number): Rect {
  const q = clampPoint(p, W, H);
  let l = orig.x, t = orig.y, r = orig.x + orig.w, b = orig.y + orig.h;
  if (h.includes("w")) l = q.x;
  if (h.includes("e")) r = q.x;
  if (h.includes("n")) t = q.y;
  if (h.includes("s")) b = q.y;
  return normalizeRect({ x: l, y: t }, { x: r, y: b });
}

/** Move sem sair da tela. */
export const moveRect = (orig: Rect, dx: number, dy: number, W: number, H: number): Rect => ({
  ...orig,
  x: clamp(orig.x + dx, 0, Math.max(0, W - orig.w)),
  y: clamp(orig.y + dy, 0, Math.max(0, H - orig.h)),
});

/** Seleção em pixels reais da imagem: arredonda as bordas e limita à imagem. */
export function toImageRect(sel: Rect, scale: number, imgW: number, imgH: number): Rect {
  const x0 = clamp(Math.round(sel.x * scale), 0, imgW);
  const y0 = clamp(Math.round(sel.y * scale), 0, imgH);
  const x1 = clamp(Math.round((sel.x + sel.w) * scale), 0, imgW);
  const y1 = clamp(Math.round((sel.y + sel.h) * scale), 0, imgH);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Barra abaixo da seleção; se não couber, acima; senão dentro, no rodapé. Sempre na tela. */
export function toolbarPosition(
  sel: Rect, tw: number, th: number, W: number, H: number, gap = 8, margin = 8,
): Point {
  let y: number;
  if (sel.y + sel.h + gap + th <= H - margin) y = sel.y + sel.h + gap;
  else if (sel.y - gap - th >= margin) y = sel.y - gap - th;
  else y = sel.y + sel.h - gap - th;
  const x = sel.x + sel.w / 2 - tw / 2;
  return {
    x: clamp(x, margin, Math.max(margin, W - tw - margin)),
    y: clamp(y, margin, Math.max(margin, H - th - margin)),
  };
}

/** Rótulo "L × A": acima do canto superior esquerdo, ou dentro se não houver espaço. */
export function labelPosition(sel: Rect, bw: number, bh: number, W: number, gap = 6): Point {
  const x = clamp(sel.x, 0, Math.max(0, W - bw));
  if (sel.y - gap - bh >= 0) return { x, y: sel.y - gap - bh };
  return { x: clamp(sel.x + gap, 0, Math.max(0, W - bw)), y: sel.y + gap };
}

export const HANDLE_CURSOR: Record<Handle, string> = {
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
};

export function cursorAt(phase: Phase, tool: Tool, sel: Rect | null, p: Point): string {
  if (phase !== "edit" || !sel) return "crosshair";
  const inside = pointInRect(p, sel);
  if (tool === "move") {
    const h = hitHandle(sel, p);
    if (h) return HANDLE_CURSOR[h];
    return inside ? "move" : "crosshair";
  }
  if (!inside) return "default";
  return tool === "text" ? "text" : "crosshair";
}
