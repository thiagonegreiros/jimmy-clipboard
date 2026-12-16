// Desenho das anotações (a mesma função na tela e na exportação) e geração do PNG.
import { handlePoints, labelPosition, toImageRect } from "./geometry";
import type { Phase, Point, Rect, Shape } from "./types";

export const ACCENT = "#3584e4";
const DIM = "rgba(0, 0, 0, 0.45)";
const FONT = "system-ui, 'Cantarell', sans-serif";
export const textFont = (size: number) => `600 ${size}px ${FONT}`;
/** Altura da linha do texto; o input usa a mesma para casar com o canvas. */
export const lineHeight = (size: number) => Math.round(size * 1.25);

export type Source = CanvasImageSource & { width: number; height: number };

const pixelCache = new WeakMap<Shape, HTMLCanvasElement>();

/** Versão reduzida do trecho da imagem original; ampliada sem suavização vira blocos. */
function pixelated(s: Extract<Shape, { kind: "pixelate" }>, img: Source, scale: number) {
  const hit = pixelCache.get(s);
  if (hit) return hit;
  const r = s.rect;
  const blockImg = Math.max(1, s.block * scale);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round((r.w * scale) / blockImg));
  c.height = Math.max(1, Math.round((r.h * scale) / blockImg));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  ctx.drawImage(img, r.x * scale, r.y * scale, r.w * scale, r.h * scale, 0, 0, c.width, c.height);
  pixelCache.set(s, c);
  return c;
}

function strokePath(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, img: Source, scale: number) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (s.kind) {
    case "rect":
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineJoin = "miter";
      ctx.strokeRect(s.rect.x, s.rect.y, s.rect.w, s.rect.h);
      break;
    case "arrow": {
      const dx = s.to.x - s.from.x, dy = s.to.y - s.from.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) break;
      const ang = Math.atan2(dy, dx);
      const head = Math.min(len, Math.max(12, s.width * 4));
      const spread = Math.PI / 7;
      const base = { x: s.to.x - Math.cos(ang) * head * 0.8, y: s.to.y - Math.sin(ang) * head * 0.8 };
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.width;
      strokePath(ctx, [s.from, base]);
      ctx.beginPath();
      ctx.moveTo(s.to.x, s.to.y);
      ctx.lineTo(s.to.x - Math.cos(ang - spread) * head, s.to.y - Math.sin(ang - spread) * head);
      ctx.lineTo(s.to.x - Math.cos(ang + spread) * head, s.to.y - Math.sin(ang + spread) * head);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "pen":
    case "marker":
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      if (s.kind === "marker") ctx.globalAlpha = 0.4;
      strokePath(ctx, s.points);
      break;
    case "text":
      ctx.fillStyle = s.color;
      ctx.font = textFont(s.size);
      ctx.textBaseline = "middle";
      ctx.fillText(s.text, s.x, s.y + lineHeight(s.size) / 2);
      break;
    case "pixelate":
      if (s.rect.w < 1 || s.rect.h < 1) break;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(pixelated(s, img, scale), s.rect.x, s.rect.y, s.rect.w, s.rect.h);
      break;
  }
  ctx.restore();
}

export function drawShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], img: Source, scale: number) {
  for (const s of shapes) drawShape(ctx, s, img, scale);
}

export interface ScreenState {
  img: Source;
  scale: number;
  W: number;
  H: number;
  dpr: number;
  phase: Phase;
  sel: Rect | null;
  shapes: Shape[];
  draft: Shape | null;
  showHandles: boolean;
}

/** Desenha a tela inteira: print, anotações recortadas à seleção, escurecimento, borda, rótulo. */
export function renderScreen(ctx: CanvasRenderingContext2D, st: ScreenState) {
  const { img, scale, W, H, sel } = st;
  ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, img.width / scale, img.height / scale);

  const hasSel = !!sel && sel.w > 0 && sel.h > 0;
  if (hasSel) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(sel.x, sel.y, sel.w, sel.h);
    ctx.clip();
    drawShapes(ctx, st.shapes, img, scale);
    if (st.draft) drawShape(ctx, st.draft, img, scale);
    ctx.restore();
  }

  ctx.fillStyle = DIM;
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  if (hasSel) ctx.rect(sel.x, sel.y, sel.w, sel.h);
  ctx.fill("evenodd");

  if (!hasSel) return;
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1;
  ctx.strokeRect(sel.x - 0.5, sel.y - 0.5, sel.w + 1, sel.h + 1);

  if (st.showHandles) {
    const pts = handlePoints(sel);
    ctx.fillStyle = "#ffffff";
    for (const p of Object.values(pts)) {
      ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
      ctx.strokeRect(p.x - 4.5, p.y - 4.5, 9, 9);
    }
  }

  const real = toImageRect(sel, scale, img.width, img.height);
  const label = `${real.w} × ${real.h}`;
  ctx.font = `500 12px ${FONT}`;
  const bw = Math.ceil(ctx.measureText(label).width) + 12;
  const bh = 20;
  const lp = labelPosition(sel, bw, bh, W);
  ctx.fillStyle = "#242424";
  ctx.beginPath();
  ctx.roundRect(lp.x, lp.y, bw, bh, 4);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(label, lp.x + 6, lp.y + bh / 2 + 0.5);
}

/** PNG do recorte em pixels reais, com as anotações desenhadas pela mesma drawShape. */
export async function exportPng(img: Source, scale: number, sel: Rect, shapes: Shape[]): Promise<Uint8Array> {
  const r = toImageRect(sel, scale, img.width, img.height);
  if (r.w < 1 || r.h < 1) throw new Error("Seleção vazia");
  const c = document.createElement("canvas");
  c.width = r.w;
  c.height = r.h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  // scale(escala) + translate(-sel) usando a origem já arredondada, para casar com o recorte.
  ctx.setTransform(scale, 0, 0, scale, -r.x, -r.y);
  drawShapes(ctx, shapes, img, scale);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("Falha ao gerar o PNG");
  return new Uint8Array(await blob.arrayBuffer());
}

let measureCtx: CanvasRenderingContext2D | null = null;
export function measureText(text: string, size: number) {
  measureCtx ??= document.createElement("canvas").getContext("2d")!;
  measureCtx.font = textFont(size);
  return measureCtx.measureText(text).width;
}
