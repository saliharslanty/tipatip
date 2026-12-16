import type { BoardKind, Cell, Color, GameEvent, GameState, Hand, Level, Mode, Move, MovePreview, MoveResult, Pos, Snapshot } from './types.ts';
import { deal, dealDaily, dealDailyJoker, isLevel, type Deal } from './dealer.ts';
import { boardOf, fitsAnywhere, fitsAt, isBoardKind, isEmpty, lineCells, placeOn, toGrid } from './grid.ts';
import { getShape } from './shapes.ts';

export const RULES = {
  linePoints: 30,
  maxCombo: 4,
  comboGrace: 3,
  boardClearPoints: 300,
  jokerEvery: 1000,
  maxJokers: 3,
  startJokers: 1,
  undoEvery: 1000,
  turnEvery: 1500,
  /** Geri alma ve çevirme başta birer tanedir, her biri en çok bu kadar birikir. */
  maxBonus: 3,
  /** Aynı tahtada yarışta parçalar puanla değil hamleyle zorlaşır: her hamle bu kadar puan sayılır. */
  duelScore: 400,
  /** Bu kadar hamlede bir büyük parçalar belirgin sıklaşır; yoksa iyi oyuncularda yarış bitmiyordu (ölçüm: 400+ hamle). */
  duelPace: 20,
  dailyMoves: 40,
} as const;

export interface NewGameOptions { seed: number; kind?: BoardKind; level?: Level; /** Yalnız kare için: 8 ya da 10. */ size?: number; players?: number; mode?: Mode; /** Geri alma ve çevirme hakları verilsin. */ bonus?: boolean; colorPoints?: boolean; /** Ortak tahtada yarış: herkesin eli ve puanı ayrı, koyamayan elenir. */ duel?: boolean }

export function newGame({ seed, kind = 'kare', level = 'orta', size: want, players = 1, mode = 'serbest', bonus = false, colorPoints = false, duel = false }: NewGameOptions): GameState {
  const initialSeed = seed >>> 0;
  const { size } = boardOf({ kind, size: want });
  const board: Cell[] = new Array<Cell>(size * size).fill(0);
  const state: GameState = {
    version: 1, kind, level, size, board, tray: [null, null, null, null], score: 0, combo: 0, idleMoves: 0, jokers: RULES.startJokers, jokersEarned: 0,
    clears: 0, initialSeed, rng: mode === 'gunluk' ? (initialSeed ^ 0x9e3779b9) >>> 0 : initialSeed, recentShapes: [],
    moveCount: 0, over: false, turn: 0, players, mode, limit: mode === 'gunluk' ? RULES.dailyMoves : 0, deals: 0,
  };
  refill(state);
  if (colorPoints) state.colorPoints = true;
  if (duel) {
    // Geri alma yok (`past` yazılmaz): rakibin yanıtını gördükten sonra hamle geri alınmasın.
    state.bonus = { undo: 0, undoAt: 0, turn: 1, turnAt: 0 };
    state.hands = Array.from({ length: players }, () => ({ ...handOf(state), out: 0 }));
    return state;
  }
  return bonus ? withBonus(state) : state;
}

/** Bonusları olmayan oyuna (yeni oyun ya da önceki sürümün yarım oyunu) birer hak verir. */
export const withBonus = (s: GameState): GameState => (s.bonus ? s : {
  ...s, bonus: { undo: 1, undoAt: Math.floor(s.score / RULES.undoEvery), turn: 1, turnAt: Math.floor(s.score / RULES.turnEvery) }, past: [],
});

const handOf = ({ tray, score, combo, idleMoves, jokers, jokersEarned, recentShapes, bonus }: GameState): Omit<Hand, 'out'> =>
  ({ tray, score, combo, idleMoves, jokers, jokersEarned, recentShapes, bonus });

/** Oyunun bir oyuncuya görünen hali: ortak tahta, kendi parçaları ve puanı. */
export function seenBy(s: GameState, player: number): GameState {
  if (!s.hands || player === s.turn) return s;
  const { out, ...hand } = s.hands[player];
  return { ...s, ...hand };
}

/** Ortak tahtada yarışın sıralaması: kazanan başta, ilk elenen sonda. */
export const standings = (s: GameState): number[] =>
  s.hands!.map((_, i) => i).sort((a, b) => (s.hands![b].out || Infinity) - (s.hands![a].out || Infinity) || a - b);

/** Silinen karenin rekabetçi oyundaki puanı. */
export const colorWorth = (c: Color): number => c + 1;

/** Yeni tepsi dağıtır; `slots` verilirse (joker) yalnız o gözleri yeniler. */
function refill(s: GameState, slots?: readonly number[]): void {
  const b = boardOf(s);
  const g = toGrid(s.board, s.size);
  let d: Deal;
  if (s.mode === 'gunluk') d = slots ? dealDailyJoker(b, g, slots.length, s.rng, s.recentShapes) : dealDaily(b, g, s.initialSeed, s.deals, s.rng);
  else if (s.hands) d = deal(b, s.level ?? 'orta', g, slots ? slots.length : 4, s.moveCount * RULES.duelScore, s.rng, s.recentShapes, 1 + (s.moveCount / RULES.duelPace) ** 2);
  else d = deal(b, s.level ?? 'orta', g, slots ? slots.length : 4, s.score, s.rng, s.recentShapes);
  (slots ?? [0, 1, 2, 3]).forEach((slot, i) => { s.tray[slot] = d.pieces[i]; });
  s.rng = d.rng;
  s.recentShapes = d.recent;
  if (!slots) s.deals++;
}

export const getShapeCells = (shape: string): Pos[] => getShape(shape).cells.map((c) => ({ ...c }));
export const isHexShape = (shape: string): boolean => getShape(shape).hex;

export function canPlace(s: GameState, slot: number, x: number, y: number): boolean {
  const p = s.tray[slot];
  if (s.over || !p || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  return fitsAt(boardOf(s), toGrid(s.board, s.size), getShape(p.shape), x, y);
}

/** Parça tahtada herhangi bir yere sığıyor mu (arayüz sığmayanı soluk gösterebilir). */
export function canPlaceAnywhere(s: GameState, slot: number): boolean {
  const p = s.tray[slot];
  return !s.over && !!p && fitsAnywhere(boardOf(s), toGrid(s.board, s.size), getShape(p.shape));
}

export function previewMove(s: GameState, slot: number, x: number, y: number): MovePreview {
  if (!canPlace(s, slot, x, y)) return { valid: false, lines: 0, cells: [], boardClear: false };
  const b = boardOf(s);
  const r = placeOn(b, toGrid(s.board, s.size), getShape(s.tray[slot]!.shape), x, y);
  return { valid: true, lines: r.lines.length, cells: lineCells(b, r.lines), boardClear: isEmpty(r.grid) };
}

export function canUseJoker(s: GameState): boolean {
  if (s.over || s.jokers < 1 || !s.tray.some(Boolean)) return false;
  const b = boardOf(s);
  const g = toGrid(s.board, s.size);
  return b.shapes.some((q) => fitsAnywhere(b, g, q));
}

const anyFits = (s: GameState): boolean => s.tray.some((_, i) => canPlaceAnywhere(s, i));

/**
 * Son hamle geri alınabilir mi. Ortak oyunda parçayı koyan, kendisinden sonra oynanana kadar geri alabilir;
 * parçalar sığmıyorsa sırası gelen de alabilir. `by`: soran oyuncu.
 */
export function canUndo(s: GameState, by = s.turn): boolean {
  const last = s.past?.at(-1);
  return !s.over && !!last && s.bonus!.undo > 0 && (last.turn === by || (s.turn === by && !anyFits(s)));
}

/** Gözdeki parçanın öbür yönleri. `ok`: çevrilince oynanacak bir yer kalıyor (bu parçaya ya da öbürlerinden birine). */
export function turnsOf(s: GameState, slot: number): { shape: string; ok: boolean }[] {
  const p = s.tray[slot];
  if (!p) return [];
  const b = boardOf(s);
  const g = toGrid(s.board, s.size);
  const { family } = getShape(p.shape);
  const others = s.tray.some((_, i) => i !== slot && canPlaceAnywhere(s, i));
  return b.shapes.filter((q) => q.family === family && q.id !== p.shape).map((q) => ({ shape: q.id, ok: others || fitsAnywhere(b, g, q) }));
}

export const canTurn = (s: GameState): boolean =>
  !s.over && !!s.bonus && s.bonus.turn > 0 && s.tray.some((_, i) => turnsOf(s, i).some((q) => q.ok));

const canRescue = (s: GameState): boolean => canUseJoker(s) || canUndo(s) || canTurn(s);

/** Hiçbir parça sığmıyor ama joker, geri alma ya da çevirme oyunu kurtarabilir: arayüz sorar. */
export const isStuck = (s: GameState): boolean => !s.over && !anyFits(s) && canRescue(s);

/** Süren kombo: sıradaki patlamanın çarpanı ve kombo sönmeden kalan hamle; kombo yoksa null. */
export const comboStatus = (s: GameState): { next: number; left: number } | null =>
  s.combo ? { next: Math.min(s.combo + 1, RULES.maxCombo), left: RULES.comboGrace - s.idleMoves } : null;

function finish(s: GameState, events: GameEvent[]): MoveResult {
  if (s.hands) return settleDuel(s, events);
  if ((s.limit && s.moveCount >= s.limit) || (!anyFits(s) && !canRescue(s))) {
    s.over = true;
    events.push({ t: 'over' });
  }
  return { state: s, events };
}

const aliveCount = (s: GameState): number => s.hands!.filter((h) => !h.out).length;

/** Oyuncuyu eler; tek kişi kaldıysa oyun biter. */
function eliminate(s: GameState, player: number, events: GameEvent[]): void {
  const order = s.hands!.length - aliveCount(s) + 1;
  s.hands = s.hands!.map((h, i) => (i === player ? { ...h, out: order } : h));
  events.push({ t: 'eliminated', player });
  if (aliveCount(s) === 1) {
    s.over = true;
    events.push({ t: 'over' });
  } else if (player === s.turn) nextTurn(s, events);
}

/** Sırası gelen koyamıyorsa ve joker ya da çevirme de kurtarmıyorsa elenir. */
function settleDuel(s: GameState, events: GameEvent[]): MoveResult {
  while (!s.over && !anyFits(s) && !canRescue(s)) eliminate(s, s.turn, events);
  return { state: s, events };
}

/** Süresi dolanın yerine oynanan hamle: patlatan yer, yoksa sığan ilk yer, o da yoksa kurtaran hak. */
function autoMove(s: GameState): Move {
  let best = -1;
  let move: Move = { t: 'joker' };
  for (const slot of [0, 1, 2, 3] as const) for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) {
    const p = previewMove(s, slot, x, y);
    if (p.valid && p.lines > best) { best = p.lines; move = { t: 'place', slot, x, y }; }
  }
  if (best >= 0 || canUseJoker(s)) return move;
  for (const slot of [0, 1, 2, 3] as const) for (const { shape, ok } of turnsOf(s, slot)) if (ok) return { t: 'rotate', slot, shape };
  return move;
}

function nextTurn(s: GameState, events: GameEvent[]): void {
  if (s.players < 2) return;
  if (s.hands) {
    s.hands = s.hands.map((h, i) => (i === s.turn ? { ...handOf(s), out: h.out } : h));
    do s.turn = (s.turn + 1) % s.players; while (s.hands[s.turn].out);
    const { out, ...hand } = s.hands[s.turn];
    Object.assign(s, hand);
    s.tray = s.tray.slice();
    events.push({ t: 'turn', turn: s.turn });
    return;
  }
  s.turn = (s.turn + 1) % s.players;
  events.push({ t: 'turn', turn: s.turn });
}

function snapshot({ board, tray, score, combo, idleMoves, jokers, jokersEarned, clears, rng, recentShapes, moveCount, turn, deals, bonus }: GameState): Snapshot {
  return { board, tray, score, combo, idleMoves, jokers, jokersEarned, clears, rng, recentShapes, moveCount, turn, deals, turns: bonus!.turn, turnAt: bonus!.turnAt };
}

/** Puanla kazanılan geri alma ve çevirmeler. */
function earnBonus(s: GameState, events: GameEvent[]): void {
  if (!s.bonus) return;
  const b = { ...s.bonus };
  s.bonus = b;
  for (const [kind, at, every] of [['undo', 'undoAt', RULES.undoEvery], ['turn', 'turnAt', RULES.turnEvery]] as const) {
    if (kind === 'undo' && !s.past) continue;
    while (Math.floor(s.score / every) > b[at]) {
      b[at]++;
      const capped = b[kind] >= RULES.maxBonus;
      if (!capped) b[kind]++;
      events.push({ t: 'bonusEarned', kind, capped });
    }
  }
}

export function applyMove(prev: GameState, m: Move): MoveResult {
  if (prev.over) throw new Error('Oyun bitti');
  const s: GameState = { ...prev, board: prev.board.slice(), tray: prev.tray.slice(), recentShapes: prev.recentShapes.slice() };
  const events: GameEvent[] = [];

  if (m.t === 'giveUp') {
    if (!isStuck(prev)) throw new Error('Oynanacak hamle varken oyun bitirilemez');
    if (s.hands) {
      eliminate(s, s.turn, events);
      return finish(s, events);
    }
    s.over = true;
    return { state: s, events: [{ t: 'over' }] };
  }

  if (m.t === 'timeout') {
    if (s.players < 2) throw new Error('Süre dolması yalnız online modda olur');
    // Yarışta pas geçmek kazanç olurdu; süresi dolanın yerine oynanır.
    if (s.hands) return applyMove(prev, autoMove(prev));
    nextTurn(s, events);
    return finish(s, events);
  }

  if (m.t === 'quit') {
    if (!s.hands || s.hands[m.player]?.out !== 0) throw new Error('Oyuncu oyunda değil');
    eliminate(s, m.player, events);
    return finish(s, events);
  }

  if (m.t === 'joker') {
    if (!canUseJoker(s)) throw new Error('Joker kullanılamaz');
    const slots = s.tray.flatMap((p, i) => (p ? [i] : []));
    refill(s, slots);
    s.jokers--;
    // Öncesine dönülürse harcanan joker geri gelirdi; çevirmede de aynı.
    if (s.past) s.past = [];
    events.push({ t: 'jokerUsed', slots, jokers: s.jokers });
    return finish(s, events);
  }

  if (m.t === 'undo') {
    const last = s.past?.at(-1);
    if (!last || !s.bonus?.undo) throw new Error('Geri alınamaz');
    const { turns, turnAt, ...before } = last;
    // `undoAt` geri gitmez: geri alınan hamleyle kazanılmış hak ikinci kez kazanılmasın.
    const state: GameState = { ...s, ...before, bonus: { ...s.bonus, undo: s.bonus.undo - 1, turn: turns, turnAt }, past: s.past!.slice(0, -1) };
    events.push({ t: 'undone', points: s.score - state.score });
    if (state.turn !== s.turn) events.push({ t: 'turn', turn: state.turn });
    return finish(state, events);
  }

  if (m.t === 'rotate') {
    if (!s.bonus?.turn || !turnsOf(s, m.slot).some((q) => q.shape === m.shape && q.ok)) throw new Error('Çevrilemez');
    s.tray[m.slot] = { ...s.tray[m.slot]!, shape: m.shape };
    s.bonus = { ...s.bonus, turn: s.bonus.turn - 1 };
    if (s.past) s.past = [];
    events.push({ t: 'rotated', slot: m.slot });
    return finish(s, events);
  }

  if (!canPlace(s, m.slot, m.x, m.y)) throw new Error('Geçersiz hamle');
  if (s.past) s.past = [...s.past, snapshot(prev)].slice(-RULES.maxBonus);
  const piece = s.tray[m.slot]!;
  const shape = getShape(piece.shape);
  const b = boardOf(s);
  const { lines } = placeOn(b, toGrid(s.board, s.size), shape, m.x, m.y);

  const cells = shape.cells.map((c) => ({ x: c.x + m.x, y: c.y + m.y }));
  for (const c of cells) s.board[c.y * s.size + c.x] = piece.color;
  s.tray[m.slot] = null;
  s.moveCount++;
  s.score += cells.length;
  events.push({ t: 'placed', slot: m.slot, cells, color: piece.color, points: cells.length });

  const n = lines.length;
  if (n) {
    s.combo = Math.min(s.combo + 1, RULES.maxCombo);
    s.idleMoves = 0;
    const clearedCells = lineCells(b, lines).map((c) => ({ ...c, color: s.board[c.y * s.size + c.x] as Color }));
    for (const c of clearedCells) s.board[c.y * s.size + c.x] = 0;
    const base = s.colorPoints ? Math.round((clearedCells.reduce((sum, c) => sum + colorWorth(c.color), 0) * (n + 1)) / 2) : (RULES.linePoints * n * (n + 1)) / 2;
    const points = base * s.combo;
    s.score += points;
    events.push({ t: 'lines', lines: n, clearedCells, combo: s.combo, points });
    if (s.board.every((c) => c === 0)) {
      s.clears++;
      s.score += RULES.boardClearPoints;
      events.push({ t: 'boardClear', points: RULES.boardClearPoints, clears: s.clears });
    }
  } else if (++s.idleMoves >= RULES.comboGrace) {
    s.combo = 0;
  }

  while (Math.floor(s.score / RULES.jokerEvery) > s.jokersEarned) {
    s.jokersEarned++;
    const capped = s.jokers >= RULES.maxJokers;
    if (!capped) s.jokers++;
    events.push({ t: 'jokerEarned', jokers: s.jokers, capped });
  }
  earnBonus(s, events);

  if (!s.tray.some(Boolean) && !(s.limit && s.moveCount >= s.limit)) {
    refill(s);
    events.push({ t: 'trayRefill' });
  }
  // Yarışta patlatan bir kez daha oynar; koyacak yeri yoksa bu ek hak düşer, oyuncu elenmez.
  if (!(s.hands && n && anyFits(s))) nextTurn(s, events);
  return finish(s, events);
}

/** Kayıttan okunan veriyi doğrular; bozuk ya da eski sürümse null döner. */
export function parseState(json: string | null): GameState | null {
  if (!json) return null;
  try {
    // Aşama 3'ten önceki kayıtlarda son üç alan yok.
    const s: GameState = { mode: 'serbest', limit: 0, deals: 1, ...(JSON.parse(json) as Omit<GameState, 'mode' | 'limit' | 'deals'>) };
    const num = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0;
    if ((s.kind !== undefined && !isBoardKind(s.kind)) || (s.level !== undefined && !isLevel(s.level))) return null;
    const b = boardOf({ ...s, size: s.size === 10 ? 10 : 8 });
    const inside = new Set(b.cells.map((c) => c.y * b.size + c.x));
    const ok = s.version === 1 && s.size === b.size
      && Array.isArray(s.board) && s.board.length === s.size * s.size && s.board.every((c, i) => num(c) && c <= 5 && (!c || inside.has(i)))
      && Array.isArray(s.tray) && s.tray.length === 4
      && s.tray.every((p) => p === null || (b.shapes.some((q) => q.id === p.shape) && num(p.color) && p.color >= 1 && p.color <= 5))
      && [s.score, s.combo, s.idleMoves, s.jokers, s.jokersEarned, s.clears, s.initialSeed, s.rng, s.moveCount, s.turn, s.limit, s.deals].every(num)
      && (s.mode === 'serbest' || s.mode === 'gunluk')
      && s.combo <= RULES.maxCombo && s.jokers <= RULES.maxJokers
      && num(s.players) && s.players >= 1 && s.turn < s.players && typeof s.over === 'boolean'
      && Array.isArray(s.recentShapes) && s.recentShapes.every((x) => typeof x === 'string')
      && (s.bonus === undefined || (Array.isArray(s.past) && s.past.length <= RULES.maxBonus
        && [s.bonus.undo, s.bonus.turn].every((v) => num(v) && v <= RULES.maxBonus) && num(s.bonus.undoAt) && num(s.bonus.turnAt)));
    // Devam eden oyunda oynanacak bir şey yoksa kayıt bozuktur; yüklenirse oyun kilitlenir.
    if (!ok || (!s.over && !anyFits(s) && !canRescue(s))) return null;
    // Geri dönülecek anlar da oynanabilir olmalı; biri bozuksa yalnız geri alma geçmişi silinir.
    if (s.past?.some(({ turns, turnAt, ...before }) => !num(turns) || turns > RULES.maxBonus || !num(turnAt)
      || !parseState(JSON.stringify({ ...s, ...before, over: false, past: [] })))) s.past = [];
    return s;
  } catch {
    return null;
  }
}
