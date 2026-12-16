export interface Point {
  x: number;
  y: number;
}

/** Retângulo normalizado (w, h >= 0). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Tool = "move" | "rect" | "arrow" | "pen" | "marker" | "text" | "pixelate";

export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export type Phase = "idle" | "select" | "edit";

export type Level = 0 | 1 | 2;

/**
 * Anotação, em coordenadas CSS da janela (as mesmas da tela congelada).
 * A espessura já vem resolvida, para tela e exportação desenharem igual.
 */
export type Shape =
  | { kind: "rect"; color: string; width: number; rect: Rect }
  | { kind: "arrow"; color: string; width: number; from: Point; to: Point }
  | { kind: "pen" | "marker"; color: string; width: number; points: Point[] }
  | { kind: "text"; color: string; size: number; x: number; y: number; text: string }
  | { kind: "pixelate"; block: number; rect: Rect };
