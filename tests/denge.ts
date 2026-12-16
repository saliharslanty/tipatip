// Denge ve hız ölçümü: npm run denge -- [oyun sayısı] [başlangıç jokeri] [serbest/gunluk] [8/10 ya da tahta adı] [kolay/orta/zor].
// Bütün tahtalar, zorluk sırasıyla: npm run denge -- 200 1 tahtalar - [kolay/orta/zor]. Gerçek çekirdeği yapay oyuncularla oynatır.
import { applyMove, BOARD_KINDS, boardOf, isBoardKind, isLevel, newGame, type BoardKind, type GameState, type Slot } from '../src/core/index.ts';
import { countCells, fitsAt, isEmpty, placeOn, roughness, toGrid } from '../src/core/grid.ts';
import { getShape } from '../src/core/shapes.ts';
import { Rng } from '../src/core/rng.ts';

const GAMES = Number(process.argv[2] ?? 60);
const START_JOKERS = Number(process.argv[3] ?? 1);
const MODE = process.argv[4] === 'gunluk' ? 'gunluk' : 'serbest';
const SIZE = process.argv[5] === '10' ? 10 : 8;
const KIND: BoardKind = isBoardKind(process.argv[5]) ? process.argv[5] : 'kare';
const LEVEL = isLevel(process.argv[6]) ? process.argv[6] : 'orta';
const LIMIT = 1500;
const median = (a: number[]): number => a.slice().sort((p, q) => p - q)[a.length >> 1];
const gauss = (r: Rng): number => Math.sqrt(-2 * Math.log(1 - r.next())) * Math.cos(2 * Math.PI * r.next());
const times: number[] = [];

/** Altıgende komşuluk 3 yönlüdür; pürüz payı 2/3'e iner ki oyuncunun hata payı karedekiyle aynı kalsın. */
function step(s: GameState, r: Rng, noise: number): GameState {
  const b = boardOf(s);
  const g = toGrid(s.board, s.size);
  let best = -Infinity;
  let mv: { slot: Slot; x: number; y: number } | null = null;
  s.tray.forEach((p, slot) => {
    if (!p) return;
    const q = getShape(p.shape);
    for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) {
      if (!fitsAt(b, g, q, x, y)) continue;
      const { grid } = placeOn(b, g, q, x, y);
      const v = -13.5 * countCells(grid) / 4 - (b.hex ? 4 / 3 : 2) * roughness(b, grid) + (isEmpty(grid) ? 200 : 0) + gauss(r) * noise;
      if (v > best) { best = v; mv = { slot: slot as Slot, x, y }; }
    }
  });
  const t = performance.now();
  const { state, events } = applyMove(s, mv ? { t: 'place', ...(mv as { slot: Slot; x: number; y: number }) } : { t: 'joker' });
  if (events.some((e) => e.t === 'trayRefill' || e.t === 'jokerUsed')) times.push(performance.now() - t);
  return state;
}

function run(kind: BoardKind, noise: number): GameState[] {
  return Array.from({ length: GAMES }, (_, i) => {
    const r = new Rng(i * 977 + 5);
    let s: GameState = { ...newGame({ seed: i, mode: MODE, kind, level: LEVEL, size: SIZE }), jokers: START_JOKERS };
    while (!s.over && s.moveCount < LIMIT) s = step(s, r, noise);
    return s;
  });
}

const PLAYERS = [['acemi', 14], ['orta', 7], ['iyi', 2]] as const;

if (process.argv[4] === 'tahtalar') {
  const rows = BOARD_KINDS.map((kind) => {
    const [a, b, c] = PLAYERS.map(([, noise]) => run(kind, noise));
    const of = (g: GameState[], key: 'moveCount' | 'score'): number => median(g.map((s) => s[key]));
    return {
      tahta: kind, acemi: of(a, 'moveCount'), orta: of(b, 'moveCount'), iyi: of(c, 'moveCount'),
      'acemi puan': of(a, 'score'), 'orta puan': of(b, 'score'), 'iyi puan': of(c, 'score'),
      'boşaltma/oyun': +(b.reduce((n, s) => n + s.clears, 0) / GAMES).toFixed(2),
    };
  });
  // Kolaydan zora: acemi ve orta oyuncunun ortanca hamlesinin geometrik ortalaması.
  console.table(rows.sort((p, q) => q.acemi * q.orta - p.acemi * p.orta));
} else for (const [name, noise] of PLAYERS) {
  const end = run(KIND, noise);
  const moves = end.reduce((a, s) => a + s.moveCount, 0);
  const score = end.reduce((a, s) => a + s.score, 0);
  if (MODE === 'gunluk') console.log(`  ${name}: hamle sınırına ulaşan=%${Math.round(100 * end.filter((s) => s.moveCount >= s.limit).length / GAMES)}`);
  console.log(`${name}: puan~${median(end.map((s) => s.score))} hamle~${median(end.map((s) => s.moveCount))} hamle/1000p=${(1000 * moves / score).toFixed(1)}`
    + ` boşaltma/oyun=${(end.reduce((a, s) => a + s.clears, 0) / GAMES).toFixed(2)} hiç boşaltmayan=%${Math.round(100 * end.filter((s) => !s.clears).length / GAMES)}`
    + ` sınıra ulaşan=%${Math.round(100 * end.filter((s) => !s.over).length / GAMES)}`);
}
times.sort((a, b) => a - b);
console.log(`dağıtım süresi ms: ortanca ${median(times).toFixed(2)}, %95 ${times[Math.floor(times.length * 0.95)].toFixed(2)}, en çok ${times.at(-1)!.toFixed(2)}`);
