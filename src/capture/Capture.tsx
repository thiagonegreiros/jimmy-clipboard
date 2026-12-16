// Editor de print em tela cheia. O estado mutável do editor vive num ref (o canvas é
// redesenhado a cada movimento do ponteiro); o React só re-renderiza a barra e o input.
//
// Decisões:
// - As anotações ficam presas à tela congelada, não à seleção: mover ou redimensionar a
//   seleção não move as anotações, e arrastar fora dela com Mover cria uma seleção nova
//   mantendo as anotações (as que ficarem fora somem do recorte, mas voltam se a seleção voltar).
// - Desfazer remove a última anotação; não desfaz mudanças da seleção.
// - Ferramentas de desenho só começam dentro da seleção.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { finishCapture, onCaptureOpen, pendingCapture, presentCapture, readCapture } from "../api";
import { exportPng, lineHeight, measureText, renderScreen, textFont } from "./draw";
import {
  clampPoint, cursorAt, hitHandle, moveRect, normalizeRect, pointInRect, resizeRect, toolbarPosition,
} from "./geometry";
import type { Handle, Level, Phase, Point, Rect, Shape, Tool } from "./types";
import "./capture.css";

const COLORS = [
  { value: "#e01b24", name: "Vermelho" },
  { value: "#f6d32d", name: "Amarelo" },
  { value: "#33d17a", name: "Verde" },
  { value: "#3584e4", name: "Azul" },
  { value: "#ffffff", name: "Branco" },
  { value: "#000000", name: "Preto" },
];
const STROKE = [2, 4, 8];
const MARKER = [12, 20, 32];
const TEXT = [16, 24, 36];
const BLOCK = [6, 10, 16];
const MIN_SEL = 3;

type Drag =
  | { kind: "newsel"; start: Point; prev: Rect | null; prevPhase: Phase }
  | { kind: "move"; start: Point; orig: Rect }
  | { kind: "resize"; handle: Handle; orig: Rect }
  | { kind: "draw"; start: Point };

interface Editor {
  token: number;
  path: string | null;
  img: ImageBitmap | null;
  scale: number;
  W: number;
  H: number;
  dpr: number;
  phase: Phase;
  sel: Rect | null;
  shapes: Shape[];
  draft: Shape | null;
  drag: Drag | null;
  tool: Tool;
  color: string;
  level: Level;
  text: { x: number; y: number; size: number; color: string; value: string } | null;
  busy: boolean;
  error: string | null;
}

const fresh = (token: number): Editor => ({
  token, path: null, img: null, scale: 1, W: window.innerWidth, H: window.innerHeight,
  dpr: window.devicePixelRatio || 1, phase: "idle", sel: null, shapes: [], draft: null,
  drag: null, tool: "move", color: COLORS[0].value, level: 1, text: null, busy: false, error: null,
});

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

const TOOLS: { tool: Tool; key: string; label: string; icon: ReactNode }[] = [
  { tool: "move", key: "m", label: "Mover e redimensionar", icon: icon(<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />) },
  { tool: "rect", key: "r", label: "Retângulo", icon: icon(<rect x="4" y="6" width="16" height="12" rx="1" />) },
  { tool: "arrow", key: "a", label: "Seta", icon: icon(<path d="M5 19L19 5M10 5h9v9" />) },
  { tool: "pen", key: "p", label: "Caneta", icon: icon(<path d="M4 20l4-1L19 8l-3-3L5 16z" />) },
  { tool: "marker", key: "h", label: "Marca-texto", icon: icon(<path d="M14 4l6 6-8 8H6v-6zM4 21h16" />) },
  { tool: "text", key: "t", label: "Texto", icon: icon(<path d="M5 7V4h14v3M12 4v16M9 20h6" />) },
  { tool: "pixelate", key: "b", label: "Pixelizar", icon: icon(<path d="M4 4h5v5H4zM15 4h5v5h-5zM9.5 9.5h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z" fill="currentColor" stroke="none" />) },
];

const ICON_UNDO = icon(<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />);
const ICON_COPY = icon(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>);
const ICON_SAVE = icon(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />);
const ICON_SAVE_PATH = icon(<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />);
const ICON_CANCEL = icon(<path d="M6 6l12 12M18 6L6 18" />);

export default function Capture() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const ed = useRef<Editor>(fresh(0));
  const frame = useRef(0);
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);

  const paint = () => {
    const c = canvasRef.current;
    const e = ed.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    if (!e.img) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      return;
    }
    renderScreen(ctx, {
      img: e.img, scale: e.scale, W: e.W, H: e.H, dpr: e.dpr, phase: e.phase, sel: e.sel,
      shapes: e.shapes, draft: e.draft, showHandles: e.phase === "edit" && e.tool === "move" && !e.drag,
    });
  };

  const schedule = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      paint();
    });
  };

  const layout = () => {
    const e = ed.current;
    const c = canvasRef.current;
    e.W = window.innerWidth;
    e.H = window.innerHeight;
    e.dpr = window.devicePixelRatio || 1;
    if (e.img) e.scale = e.img.width / e.W;
    if (c) {
      c.width = Math.round(e.W * e.dpr);
      c.height = Math.round(e.H * e.dpr);
    }
    paint();
  };

  const reset = () => {
    ed.current.img?.close();
    ed.current = fresh(ed.current.token + 1);
    if (canvasRef.current) canvasRef.current.style.cursor = "crosshair";
    layout();
    refresh();
  };

  const open = async (path: string) => {
    if (ed.current.path === path) return;
    reset();
    const e = ed.current;
    const token = e.token;
    e.path = path;
    try {
      const bytes = await readCapture(path);
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      if (ed.current.token !== token) {
        bmp.close();
        return;
      }
      e.img = bmp;
      e.phase = "select";
      layout();
      refresh();
      await presentCapture();
    } catch (err) {
      console.error("capture: falha ao abrir o print", err);
      if (ed.current.token !== token) return;
      try {
        await finishCapture(new Uint8Array(), "cancel");
      } catch (err2) {
        console.error("capture: falha ao cancelar", err2);
      }
      reset();
    }
  };

  const finish = async (action: "copy" | "save" | "save_path" | "cancel") => {
    const e = ed.current;
    if (e.busy || !e.img) return;
    if (action !== "cancel" && (e.phase !== "edit" || !e.sel)) return;
    e.busy = true;
    e.error = null;
    refresh();
    try {
      const bytes = action === "cancel" ? new Uint8Array() : await exportPng(e.img, e.scale, e.sel!, e.shapes);
      await finishCapture(bytes, action);
      if (ed.current === e) reset();
    } catch (err) {
      e.busy = false;
      const what =
        action === "copy" ? "copiar"
        : action === "save" ? "salvar"
        : action === "save_path" ? "salvar e copiar o caminho"
        : "cancelar";
      e.error = `Não foi possível ${what}: ${errorText(err)}`;
      refresh();
    }
  };

  const undo = () => {
    const e = ed.current;
    if (e.shapes.length === 0) return;
    e.shapes = e.shapes.slice(0, -1);
    schedule();
    refresh();
  };

  const setTool = (tool: Tool) => {
    const e = ed.current;
    commitText();
    e.tool = tool;
    schedule();
    refresh();
  };

  const commitText = () => {
    const e = ed.current;
    const t = e.text;
    if (!t) return;
    e.text = null;
    if (t.value.trim()) {
      e.shapes = [...e.shapes, { kind: "text", color: t.color, size: t.size, x: t.x, y: t.y, text: t.value }];
    }
    schedule();
    refresh();
  };

  const cancelText = () => {
    ed.current.text = null;
    refresh();
  };

  // capture:open e pending_capture (o evento pode ter saído antes de a janela montar).
  useEffect(() => {
    let alive = true;
    let un: (() => void) | undefined;
    onCaptureOpen((path) => void open(path)).then(async (u) => {
      if (!alive) return u();
      un = u;
      try {
        const path = await pendingCapture();
        if (alive && path) void open(path);
      } catch (err) {
        console.error("capture: pending_capture falhou", err);
      }
    });
    return () => {
      alive = false;
      un?.();
    };
  }, []);

  useEffect(() => {
    layout();
    const onResize = () => {
      layout();
      refresh();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const e = ed.current;
      if (e.text || e.phase === "idle") return; // o input de texto trata as próprias teclas
      const key = ev.key.toLowerCase();
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ev.key === "Escape") {
        ev.preventDefault();
        void finish("cancel");
        return;
      }
      if (e.phase !== "edit") return;
      if (ctrl && ev.shiftKey && key === "c") {
        ev.preventDefault();
        void finish("save_path");
      } else if (ev.key === "Enter" || (ctrl && key === "c")) {
        ev.preventDefault();
        void finish("copy");
      } else if (ctrl && key === "s") {
        ev.preventDefault();
        void finish("save");
      } else if (ctrl && key === "z") {
        ev.preventDefault();
        undo();
      } else if (!ctrl && !ev.altKey) {
        const t = TOOLS.find((x) => x.key === key);
        if (t) {
          ev.preventDefault();
          setTool(t.tool);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pos = (ev: React.PointerEvent): Point => ({ x: ev.clientX, y: ev.clientY });

  const onPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const e = ed.current;
    if (ev.button !== 0 || e.busy || e.phase === "idle") return;
    if (e.text) {
      commitText();
      return;
    }
    const p = clampPoint(pos(ev), e.W, e.H);
    const sel = e.sel;
    let drag: Drag | null = null;
    if (e.phase === "select" || !sel) {
      drag = { kind: "newsel", start: p, prev: null, prevPhase: e.phase };
    } else if (e.tool === "move") {
      const h = hitHandle(sel, p);
      if (h) drag = { kind: "resize", handle: h, orig: sel };
      else if (pointInRect(p, sel)) drag = { kind: "move", start: p, orig: sel };
      else drag = { kind: "newsel", start: p, prev: sel, prevPhase: e.phase };
    } else if (pointInRect(p, sel)) {
      if (e.tool === "text") {
        // Sem isto o mousedown devolve o foco ao canvas, o campo perde o foco na hora e o
        // onBlur descarta o texto vazio.
        ev.preventDefault();
        const size = TEXT[e.level];
        e.text = { x: p.x, y: p.y - lineHeight(size) / 2, size, color: e.color, value: "" };
        refresh();
        return;
      }
      drag = { kind: "draw", start: p };
      e.draft = makeShape(e, p, p);
    }
    if (!drag) return;
    if (drag.kind === "newsel") e.sel = { x: p.x, y: p.y, w: 0, h: 0 };
    e.drag = drag;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    schedule();
    refresh();
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const e = ed.current;
    const raw = pos(ev);
    const d = e.drag;
    if (!d) {
      ev.currentTarget.style.cursor = cursorAt(e.phase, e.tool, e.sel, raw);
      return;
    }
    const p = clampPoint(raw, e.W, e.H);
    if (d.kind === "newsel") e.sel = normalizeRect(d.start, p);
    else if (d.kind === "move") e.sel = moveRect(d.orig, p.x - d.start.x, p.y - d.start.y, e.W, e.H);
    else if (d.kind === "resize") e.sel = resizeRect(d.orig, d.handle, p, e.W, e.H);
    else e.draft = makeShape(e, d.start, raw, e.draft);
    schedule();
  };

  const onPointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const e = ed.current;
    const d = e.drag;
    if (!d) return;
    e.drag = null;
    if (ev.currentTarget.hasPointerCapture(ev.pointerId)) ev.currentTarget.releasePointerCapture(ev.pointerId);
    if (d.kind === "draw") {
      if (e.draft && isMeaningful(e.draft)) e.shapes = [...e.shapes, e.draft];
      e.draft = null;
    } else if (e.sel && (e.sel.w < MIN_SEL || e.sel.h < MIN_SEL)) {
      // Clique sem arrasto: volta para a seleção anterior (ou nenhuma).
      if (d.kind === "newsel") {
        e.sel = d.prev;
        e.phase = d.prevPhase;
      } else e.sel = d.orig;
    } else {
      e.phase = "edit";
    }
    ev.currentTarget.style.cursor = cursorAt(e.phase, e.tool, e.sel, pos(ev));
    schedule();
    refresh();
  };

  // Posiciona a barra depois de medir o tamanho real dela.
  useLayoutEffect(() => {
    const tb = toolbarRef.current;
    const e = ed.current;
    if (!tb || !e.sel) return;
    const p = toolbarPosition(e.sel, tb.offsetWidth, tb.offsetHeight, e.W, e.H);
    tb.style.left = `${p.x}px`;
    tb.style.top = `${p.y}px`;
  });

  const e = ed.current;
  const showToolbar = e.phase === "edit" && !!e.sel && !e.drag;

  return (
    <div className="jc-cap">
      <canvas
        ref={canvasRef}
        className="jc-cap-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(ev) => ev.preventDefault()}
      />

      {e.text && (
        <input
          className="jc-cap-text"
          autoFocus
          aria-label="Texto da anotação"
          value={e.text.value}
          style={{
            left: e.text.x,
            top: e.text.y,
            color: e.text.color,
            font: textFont(e.text.size),
            height: lineHeight(e.text.size),
            lineHeight: `${lineHeight(e.text.size)}px`,
            width: Math.ceil(measureText(e.text.value || "M", e.text.size)) + 6,
          }}
          onChange={(ev) => {
            if (ed.current.text) ed.current.text.value = ev.target.value;
            refresh();
          }}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") {
              ev.preventDefault();
              commitText();
            } else if (ev.key === "Escape") {
              ev.preventDefault();
              cancelText();
            }
          }}
          onBlur={() => commitText()}
        />
      )}

      {showToolbar && (
        <div
          ref={toolbarRef}
          className="jc-cap-toolbar"
          role="toolbar"
          aria-label="Ferramentas do print"
          onMouseDown={(ev) => ev.preventDefault() /* não rouba o foco: Enter continua sendo "copiar" */}
        >
          <div className="jc-cap-group">
            {TOOLS.map((t) => (
              <button
                key={t.tool}
                type="button"
                className="jc-cap-btn"
                aria-pressed={e.tool === t.tool}
                aria-label={t.label}
                title={`${t.label} (${t.key.toUpperCase()})`}
                disabled={e.busy}
                onClick={() => setTool(t.tool)}
              >
                {t.icon}
              </button>
            ))}
          </div>
          <span className="jc-cap-sep" />
          <div className="jc-cap-group" role="radiogroup" aria-label="Cor">
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                className="jc-cap-swatch"
                aria-checked={e.color === c.value}
                aria-label={c.name}
                title={c.name}
                disabled={e.busy}
                style={{ background: c.value }}
                onClick={() => {
                  ed.current.color = c.value;
                  refresh();
                }}
              />
            ))}
          </div>
          <span className="jc-cap-sep" />
          <div className="jc-cap-group" role="radiogroup" aria-label="Espessura">
            {(["Fina", "Média", "Grossa"] as const).map((name, i) => (
              <button
                key={name}
                type="button"
                role="radio"
                className="jc-cap-btn"
                aria-checked={e.level === i}
                aria-label={`Espessura ${name.toLowerCase()}`}
                title={`Espessura ${name.toLowerCase()}`}
                disabled={e.busy}
                onClick={() => {
                  ed.current.level = i as Level;
                  refresh();
                }}
              >
                <span className="jc-cap-dot" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
              </button>
            ))}
          </div>
          <span className="jc-cap-sep" />
          <div className="jc-cap-group">
            <button type="button" className="jc-cap-btn" aria-label="Desfazer" title="Desfazer (Ctrl+Z)"
              disabled={e.busy || e.shapes.length === 0} onClick={undo}>{ICON_UNDO}</button>
            <button type="button" className="jc-cap-btn" aria-label="Copiar" title="Copiar (Enter ou Ctrl+C)"
              disabled={e.busy} onClick={() => void finish("copy")}>{ICON_COPY}</button>
            <button type="button" className="jc-cap-btn" aria-label="Salvar" title="Salvar (Ctrl+S)"
              disabled={e.busy} onClick={() => void finish("save")}>{ICON_SAVE}</button>
            <button type="button" className="jc-cap-btn" aria-label="Salvar e copiar o caminho"
              title="Salvar e copiar o caminho (Ctrl+Shift+C)"
              disabled={e.busy} onClick={() => void finish("save_path")}>{ICON_SAVE_PATH}</button>
            <button type="button" className="jc-cap-btn" aria-label="Cancelar" title="Cancelar (Esc)"
              disabled={e.busy} onClick={() => void finish("cancel")}>{ICON_CANCEL}</button>
          </div>
        </div>
      )}

      {e.error && (
        <div className="jc-cap-error" role="alert">
          <span>{e.error}</span>
          <button type="button" className="jc-cap-btn" aria-label="Fechar aviso" title="Fechar aviso"
            onClick={() => {
              ed.current.error = null;
              refresh();
            }}>{ICON_CANCEL}</button>
        </div>
      )}
    </div>
  );
}

function makeShape(e: Editor, a: Point, b: Point, prev?: Shape | null): Shape {
  const color = e.color;
  switch (e.tool) {
    case "rect":
      return { kind: "rect", color, width: STROKE[e.level], rect: normalizeRect(a, b) };
    case "arrow":
      return { kind: "arrow", color, width: STROKE[e.level], from: a, to: b };
    case "pen":
    case "marker": {
      const points = prev && prev.kind === e.tool ? [...prev.points, b] : [a];
      return { kind: e.tool, color, width: (e.tool === "pen" ? STROKE : MARKER)[e.level], points };
    }
    default:
      return { kind: "pixelate", block: BLOCK[e.level], rect: normalizeRect(a, b) };
  }
}

function isMeaningful(s: Shape): boolean {
  switch (s.kind) {
    case "rect":
    case "pixelate":
      return s.rect.w >= 2 && s.rect.h >= 2;
    case "arrow":
      return Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) >= 4;
    default:
      return true;
  }
}
