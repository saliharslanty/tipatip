import type { Color, Level, Piece } from './types.ts';
import { Rng } from './rng.ts';
import type { Shape } from './shapes.ts';
import { countCells, fitsAnywhere, fitsAt, isEmpty, placeOn, roughness, type Board, type Grid } from './grid.ts';

const KIND_CANDIDATES = 8;
const CLEAR_MAX_CELLS = 24;

interface DealRules {
  /** Yardımcı tepsi gelme olasılığı: puan arttıkça kindStart'tan kindEnd'e iner. */
  kindStart: number; kindEnd: number; kindFadeScore: number;
  /** Az dolu tahtada tam boşaltan tepsi bu kadar denemeyle aranır. */
  clearTries: number;
  /** Büyük parçaların ağırlığı: hardFrom puanda bigStart, hardTo puanda bigStart x bigGrow. */
  bigStart: number; bigGrow: number; hardFrom: number; hardTo: number;
}
/** `orta` 0.3.0'ın dağıtımıdır; değişirse eski uygulamayla ortak oda bozulur. */
const DEAL: Record<Level, DealRules> = {
  kolay: { kindStart: 1, kindEnd: 0.5, kindFadeScore: 12000, clearTries: 60, bigStart: 0.7, bigGrow: 2, hardFrom: 10000, hardTo: 30000 },
  orta: { kindStart: 0.9, kindEnd: 0.1, kindFadeScore: 6000, clearTries: 40, bigStart: 1, bigGrow: 2.5, hardFrom: 6000, hardTo: 20000 },
  zor: { kindStart: 0.5, kindEnd: 0, kindFadeScore: 3000, clearTries: 15, bigStart: 1.4, bigGrow: 2.5, hardFrom: 2000, hardTo: 10000 },
};
export const LEVELS = Object.keys(DEAL) as Level[];
export const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level);

const ramp = (v: number, a: number, b: number): number => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** `strain`: büyük parçaların ağırlığını ayrıca artırır; aynı tahtada yarış uzadıkça yükselir. */
function weightsFor(b: Board, r: DealRules, score: number, strain: number): number[] {
  const k = strain * r.bigStart * (1 + (r.bigGrow - 1) * ramp(score, r.hardFrom, r.hardTo));
  return b.shapes.map((s) => (s.big ? s.weight * k : s.weight));
}

function pick(rng: Rng, shapes: readonly Shape[], weights: readonly number[], allowed: (s: Shape) => boolean): Shape | null {
  let total = 0;
  for (let i = 0; i < shapes.length; i++) if (allowed(shapes[i])) total += weights[i];
  if (total === 0) return null;
  let r = rng.next() * total;
  let last: Shape | null = null;
  for (let i = 0; i < shapes.length; i++) {
    if (!allowed(shapes[i])) continue;
    last = shapes[i];
    r -= weights[i];
    if (r < 0) break;
  }
  return last;
}

const hasTriple = (f: readonly string[]): boolean => f.some((x, i) => i > 1 && x === f[i - 1] && x === f[i - 2]);

const familiesOf = (t: readonly Shape[]): string[] => t.map((s) => s.family);

/** `count` şekil çeker; aynı aile 3 kez art arda gelmez. */
function drawTray(rng: Rng, shapes: readonly Shape[], weights: readonly number[], count: number, recent: readonly string[]): Shape[] {
  const fams = recent.slice();
  return Array.from({ length: count }, () => {
    const n = fams.length;
    const banned = n > 1 && fams[n - 1] === fams[n - 2] ? fams[n - 1] : '';
    const s = pick(rng, shapes, weights, (q) => q.family !== banned)!;
    fams.push(s.family);
    return s;
  });
}

/** Hiçbir parça sığmıyorsa ilkini sığan bir şekille değiştirir. */
function ensureFit(b: Board, grid: Grid, tray: Shape[], rng: Rng, weights: readonly number[], recent: readonly string[]): Shape[] {
  if (tray.some((s) => fitsAnywhere(b, grid, s))) return tray;
  const rest = tray.slice(1);
  const s = pick(rng, b.shapes, weights, (q) => fitsAnywhere(b, grid, q) && !hasTriple([...recent, q.family, ...familiesOf(rest)]))
    ?? pick(rng, b.shapes, weights, (q) => fitsAnywhere(b, grid, q));
  return s ? [s, ...rest] : tray;
}

/** Tepsi hırslı oynanırsa tahtada kalan hücre; -1: tahta tamamen boşalıyor, Infinity: hepsi sığmıyor. */
function rollout(b: Board, start: Grid, tray: readonly Shape[]): number {
  let g = start;
  const left = tray.slice();
  while (left.length) {
    let best = Infinity;
    let bestGrid: Grid | null = null;
    let bestIndex = 0;
    for (let k = 0; k < left.length; k++) {
      const s = left[k];
      if (left.indexOf(s) < k) continue;
      for (let y = 0; y + s.h <= g.length; y++)
        for (let x = 0; x + s.w <= g.length; x++) {
          if (!fitsAt(b, g, s, x, y)) continue;
          const { grid } = placeOn(b, g, s, x, y);
          const v = countCells(grid) + 0.5 * roughness(b, grid);
          if (v < best) { best = v; bestGrid = grid; bestIndex = k; }
        }
    }
    if (!bestGrid) return Infinity;
    if (isEmpty(bestGrid)) return -1;
    g = bestGrid;
    left.splice(bestIndex, 1);
  }
  return countCells(g);
}

export interface Deal { pieces: Piece[]; rng: number; recent: string[] }

export function deal(b: Board, level: Level, grid: Grid, count: number, score: number, rngState: number, recent: readonly string[], strain = 1): Deal {
  const rng = new Rng(rngState);
  const rules = DEAL[level];
  const weights = weightsFor(b, rules, score, strain);
  const draw = (): Shape[] => drawTray(rng, b.shapes, weights, count, recent);

  let tray: Shape[] | null = null;
  const filled = countCells(grid);
  if (filled > 0 && filled <= CLEAR_MAX_CELLS) {
    for (let i = 0; i < rules.clearTries && !tray; i++) {
      const t = draw();
      if (rollout(b, grid, t) === -1) tray = t;
    }
  }
  if (!tray) {
    tray = draw();
    const kind = rules.kindStart + (rules.kindEnd - rules.kindStart) * ramp(score, 0, rules.kindFadeScore);
    if (rng.next() < kind) {
      let best = rollout(b, grid, tray);
      for (let i = 1; i < KIND_CANDIDATES; i++) {
        const t = draw();
        const v = rollout(b, grid, t);
        if (v < best) { best = v; tray = t; }
      }
    }
  }
  tray = ensureFit(b, grid, tray, rng, weights, recent);
  return { pieces: paint(tray, rng), rng: rng.state, recent: [...recent, ...familiesOf(tray)].slice(-2) };
}

const paint = (tray: readonly Shape[], rng: Rng): Piece[] => tray.map((s) => ({ shape: s.id, color: (1 + rng.int(5)) as Color }));

/** Günlük modda büyük şekiller seyrek gelir: dağıtım yardım etmediği için oyun erken bitmesin. */
const dailyWeights = (b: Board): number[] => b.shapes.map((s) => (s.big ? s.weight * 0.35 : s.weight));

/**
 * Günlük mod: `index` numaralı tepsi yalnız tohumdan üretilir, oyuncunun hamlelerine bağlı değildir.
 * `rngState` yalnız hiçbir parça sığmadığında kullanılır; böylece sonraki tepsiler kaymaz.
 */
export function dealDaily(b: Board, grid: Grid, seed: number, index: number, rngState: number): Deal {
  const rng = new Rng(seed);
  const weights = dailyWeights(b);
  let tray: Shape[] = [];
  let pieces: Piece[] = [];
  let before: string[] = [];
  for (let i = 0; i <= index; i++) {
    before = familiesOf(tray).slice(-2);
    tray = drawTray(rng, b.shapes, weights, 4, before);
    pieces = paint(tray, rng);
  }
  const spare = new Rng(rngState);
  const fixed = ensureFit(b, grid, tray, spare, weights, before);
  if (fixed !== tray) pieces = [...paint(fixed.slice(0, 1), spare), ...pieces.slice(1)];
  return { pieces, rng: spare.state, recent: familiesOf(fixed).slice(-2) };
}

/** Günlük modda joker: ayrı akıştan çeker, tepsi sırasını değiştirmez. */
export function dealDailyJoker(b: Board, grid: Grid, count: number, rngState: number, recent: readonly string[]): Deal {
  const rng = new Rng(rngState);
  const weights = dailyWeights(b);
  const tray = ensureFit(b, grid, drawTray(rng, b.shapes, weights, count, recent), rng, weights, recent);
  return { pieces: paint(tray, rng), rng: rng.state, recent: [...recent, ...familiesOf(tray)].slice(-2) };
}
