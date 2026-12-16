import type { Board, Pos } from '../core/index.ts';

/**
 * Hücrelerin ekrandaki yeri. Birim: komşu iki hücrenin merkezleri arası; (0,0) hücresinin merkezi sıfırdır.
 * Altıgenler sivri ucu yukarıda durur, her satır bir öncekinden yarım hücre sağda başlar.
 */
export const HEX_ROW = Math.sqrt(3) / 2;
/** Eni 1 olan altıgenin boyu. */
export const HEX_TALL = 2 / Math.sqrt(3);

export const center = (hex: boolean, { x, y }: Pos): Pos => (hex ? { x: x + y / 2, y: y * HEX_ROW } : { x, y });

export interface Box { x: number; y: number; w: number; h: number }

/** Hücreleri saran kutu. */
export function bounds(hex: boolean, cells: readonly Pos[]): Box {
  const at = cells.map((c) => center(hex, c));
  const tall = hex ? HEX_TALL : 1;
  const x = Math.min(...at.map((p) => p.x)) - 0.5;
  const y = Math.min(...at.map((p) => p.y)) - tall / 2;
  return { x, y, w: Math.max(...at.map((p) => p.x)) + 0.5 - x, h: Math.max(...at.map((p) => p.y)) + tall / 2 - y };
}

/** Merkez uzayındaki noktanın çevresindeki hücreler, yakından uzağa. */
export function nearest(hex: boolean, p: Pos): (Pos & { d: number })[] {
  const out: (Pos & { d: number })[] = [];
  const v = hex ? p.y / HEX_ROW : p.y;
  for (const y of new Set([Math.floor(v), Math.ceil(v)])) {
    const u = hex ? p.x - y / 2 : p.x;
    for (const x of new Set([Math.floor(u), Math.ceil(u)])) {
      const c = center(hex, { x, y });
      out.push({ x, y, d: Math.hypot(c.x - p.x, c.y - p.y) });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Tahtanın kare alana ortalanmış hali: ekran = (x, y) + merkez * cell. */
export interface View { x: number; y: number; cell: number }
export function fitView(board: Board, side: number, pad: number): View {
  const b = bounds(board.hex, board.cells);
  const cell = (side - pad * 2) / Math.max(b.w, b.h);
  return { x: (side - b.w * cell) / 2 - b.x * cell, y: (side - b.h * cell) / 2 - b.y * cell, cell };
}
export const toScreen = (v: View, hex: boolean, p: Pos): Pos => {
  const c = center(hex, p);
  return { x: v.x + c.x * v.cell, y: v.y + c.y * v.cell };
};
