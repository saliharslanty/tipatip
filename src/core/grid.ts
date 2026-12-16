import type { BoardKind, Cell, Pos } from './types.ts';
import { HEX_SHAPES, SQUARE_SHAPES, type Shape } from './shapes.ts';

/** Arama için hızlı tahta: satır başına bit maskesi. Tahtada olmayan hücrelerin biti hep 0'dır. */
export type Grid = number[];

/** Silinebilen sıra; hücreler satır numarası ve bit olarak tutulur. Boşluktan geçen sıra tektir. */
interface Line { rows: number[]; bits: number[] }

export interface Board {
  kind: BoardKind;
  /** Kapsayan kutunun kenarı; altıgen tahtada eksen koordinatlarının kutusudur. */
  size: number;
  hex: boolean;
  cells: Pos[];
  mask: number[];
  lines: Line[];
  /** Bu tahtaya gelen parçalar. */
  shapes: readonly Shape[];
}

/** Bundan kısa sıra silinmez; yoksa uçlar tek parçayla patlardı. */
const MIN_LINE = 5;

type Keep = (x: number, y: number) => boolean;
/** Kenara uzaklık. */
const edge = (v: number, n: number): number => Math.min(v, n - 1 - v);
const inHole = (v: number): boolean => v === 2 || v === 3 || v === 5 || v === 6;
/** Altıgen tahtanın ortasına uzaklık. */
const ring = (q: number, r: number): number => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

const FIXED: Record<Exclude<BoardKind, 'kare'>, { size: number; hex?: true; keep: Keep }> = {
  elmas: { size: 9, keep: (x, y) => edge(x, 9) + edge(y, 9) >= 2 },
  arti: { size: 9, keep: (x, y) => edge(x, 9) >= 2 || edge(y, 9) >= 2 },
  simit: { size: 9, keep: (x, y) => ring(x - 4, 0) > 1 || ring(y - 4, 0) > 1 },
  pencere: { size: 9, keep: (x, y) => !(inHole(x) && inHole(y)) },
  merdiven: { size: 10, keep: (x, y) => Math.abs(x - y) <= 4 },
  kovan: { size: 9, hex: true, keep: (x, y) => ring(x - 4, y - 4) <= 4 },
  /** Sekiz köşeli (Selçuklu) yıldız: düz kare ile köşesi üstünde duran karenin birleşimi. */
  yildiz: {
    size: 11,
    keep: (x, y) => {
      const [a, b] = [Math.abs(x - 5), Math.abs(y - 5)];
      return Math.max(a, b) <= 3 || a + b <= 5;
    },
  },
  ucgen: { size: 11, hex: true, keep: (x, y) => x + y >= 10 },
  halka: { size: 9, hex: true, keep: (x, y) => ring(x - 4, y - 4) <= 4 && ring(x - 4, y - 4) >= 2 },
};
export const BOARD_KINDS = ['kare', ...Object.keys(FIXED)] as BoardKind[];
export const isBoardKind = (v: unknown): v is BoardKind => BOARD_KINDS.includes(v as BoardKind);

function build(kind: BoardKind, size: number, hex: boolean, keep: Keep): Board {
  const cells: Pos[] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (keep(x, y)) cells.push({ x, y });
  const mask = Array.from({ length: size }, (_, y) => cells.reduce((m, c) => (c.y === y ? m | (1 << c.x) : m), 0));
  const axes: ((c: Pos) => number)[] = [(c) => c.y, (c) => c.x, ...(hex ? [(c: Pos) => c.x + c.y] : [])];
  const lines = axes.flatMap((axis) => Array.from({ length: size * 2 }, (_, i) => cells.filter((c) => axis(c) === i)))
    .filter((line) => line.length >= MIN_LINE)
    .map((line): Line => ({ rows: line.map((c) => c.y), bits: line.map((c) => 1 << c.x) }));
  const board: Board = { kind, size, hex, cells, mask, lines, shapes: [] };
  // Bir sırayı tek başına dolduran parça gelmez: boş tahtada bedava patlatır ve "tahta tertemiz" ödülü alırdı.
  const empty: Grid = mask.map(() => 0);
  board.shapes = (hex ? HEX_SHAPES : SQUARE_SHAPES).filter((s) =>
    !cells.some((c) => fitsAt(board, empty, s, c.x, c.y) && placeOn(board, empty, s, c.x, c.y).lines.length));
  return board;
}

const cache = new Map<string, Board>();
/** Tahtanın şekli. 0.3.0 ve öncesinin kayıtlarında tür yazmaz; onlar karedir. Kare 8 ya da 10'luktur. */
export function boardOf({ kind = 'kare', size }: { kind?: BoardKind; size?: number }): Board {
  const n = kind === 'kare' ? size ?? 8 : FIXED[kind].size;
  const key = `${kind}${n}`;
  let b = cache.get(key);
  if (!b) cache.set(key, b = kind === 'kare' ? build(kind, n, false, () => true) : build(kind, n, !!FIXED[kind].hex, FIXED[kind].keep));
  return b;
}

export function toGrid(board: readonly Cell[], size: number): Grid {
  const g: Grid = [];
  for (let y = 0; y < size; y++) {
    let m = 0;
    for (let x = 0; x < size; x++) if (board[y * size + x]) m |= 1 << x;
    g.push(m);
  }
  return g;
}

export function fitsAt(b: Board, g: Grid, s: Shape, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + s.w > b.size || y + s.h > b.size) return false;
  for (let i = 0; i < s.h; i++) if ((s.rows[i] << x) & (g[y + i] | ~b.mask[y + i])) return false;
  return true;
}

export function fitsAnywhere(b: Board, g: Grid, s: Shape): boolean {
  for (let y = 0; y + s.h <= b.size; y++)
    for (let x = 0; x + s.w <= b.size; x++) if (fitsAt(b, g, s, x, y)) return true;
  return false;
}

function isFull(g: Grid, { rows, bits }: Line): boolean {
  for (let i = 0; i < rows.length; i++) if (!(g[rows[i]] & bits[i])) return false;
  return true;
}

/** Yerleştirir, dolan bütün sıraları birlikte siler; yeni tahtayı ve silinen sıraları döndürür. */
export function placeOn(b: Board, g: Grid, s: Shape, x: number, y: number): { grid: Grid; lines: Line[] } {
  const grid = g.slice();
  for (let i = 0; i < s.h; i++) grid[y + i] |= s.rows[i] << x;
  const lines = b.lines.filter((line) => isFull(grid, line));
  for (const { rows, bits } of lines) for (let i = 0; i < rows.length; i++) grid[rows[i]] &= ~bits[i];
  return { grid, lines };
}

/** Sıraların hücreleri, her hücre bir kez ve tahta sırasıyla. */
export const lineCells = (b: Board, lines: readonly Line[]): Pos[] =>
  b.cells.filter((c) => lines.some(({ rows, bits }) => rows.some((r, i) => r === c.y && bits[i] === 1 << c.x)));

export function popcount(n: number): number {
  let c = 0;
  while (n) { n &= n - 1; c++; }
  return c;
}

export const isEmpty = (g: Grid): boolean => g.every((r) => r === 0);
export const countCells = (g: Grid): number => g.reduce((a, r) => a + popcount(r), 0);

/** Dolu/boş komşu geçişlerinin sayısı: düşükse tahta derli toplu. */
export function roughness({ mask, hex }: Board, g: Grid): number {
  let n = 0;
  for (let i = 0; i < g.length; i++) {
    n += popcount((g[i] ^ (g[i] >> 1)) & mask[i] & (mask[i] >> 1));
    if (!i) continue;
    n += popcount((g[i] ^ g[i - 1]) & mask[i] & mask[i - 1]);
    if (hex) n += popcount((g[i] ^ (g[i - 1] >> 1)) & mask[i] & (mask[i - 1] >> 1));
  }
  return n;
}
