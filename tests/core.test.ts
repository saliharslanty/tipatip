import { describe, expect, it } from 'vitest';
import {
  applyMove, BOARD_KINDS, boardOf, canPlace, canPlaceAnywhere, canTurn, canUndo, canUseJoker, comboStatus, getShapeCells, isStuck, LEVELS, newGame, parseState, previewMove, RULES, seenBy, standings, turnsOf, withBonus,
  type BoardKind, type Cell, type GameEvent, type GameState, type Level, type Slot,
} from '../src/core/index.ts';
import { dealDaily } from '../src/core/dealer.ts';
import { toGrid } from '../src/core/grid.ts';
import { HEX_SHAPES, SQUARE_SHAPES } from '../src/core/shapes.ts';

const at = (rows: string[]): Cell[] => rows.join('').split('').map((c) => (c === '.' ? 0 : Number(c)) as Cell);
const KARE = boardOf({});
const EMPTY = Array<string>(8).fill('........');
const setup = (rows: string[], shapes: (string | null)[], over: Partial<GameState> = {}): GameState => ({
  ...newGame({ seed: 1 }), jokers: 0, board: at(rows), tray: shapes.map((shape) => (shape ? { shape, color: 2 } : null)), ...over,
});
const legal = (s: GameState): { slot: Slot; x: number; y: number }[] => {
  const out: { slot: Slot; x: number; y: number }[] = [];
  for (let slot = 0; slot < 4; slot++)
    for (let y = 0; y < s.size; y++) for (let x = 0; x < s.size; x++) if (canPlace(s, slot, x, y)) out.push({ slot: slot as Slot, x, y });
  return out;
};
/** Arayüzden bağımsız, tohumlu rastgele oyun. */
function play(seed: number, opts: { size?: number; players?: number; kind?: BoardKind; level?: Level; mode?: 'gunluk' } = {}, each?: (s: GameState, events: GameEvent[]) => void): GameState {
  let s = newGame({ seed, ...opts });
  let r = seed + 7;
  each?.(s, [{ t: 'trayRefill' }]);
  for (let i = 0; i < 400 && !s.over; i++) {
    const l = legal(s);
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    const res = applyMove(s, l.length && !(canUseJoker(s) && r % 5 === 0) ? { t: 'place', ...l[(r >>> 8) % l.length] } : { t: 'joker' });
    s = res.state;
    each?.(s, res.events);
  }
  return s;
}

describe('yerleştirme ve patlatma', () => {
  it('yeni oyun boş tahta ve 4 parçayla başlar', () => {
    const s = newGame({ seed: 42 });
    expect(s.board.every((c) => c === 0)).toBe(true);
    expect(s.tray.filter(Boolean)).toHaveLength(4);
    expect(s.jokers).toBe(1);
  });
  it('hücre başına 1 puan verir ve önceki durumu değiştirmez', () => {
    const s = setup(EMPTY, ['kare2-0', 'tekli-0', null, null]);
    const before = JSON.stringify(s);
    const r = applyMove(s, { t: 'place', slot: 0, x: 3, y: 3 });
    expect(r.state.score).toBe(4);
    expect(r.state.board.filter(Boolean)).toHaveLength(4);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('dolu hücreye ve tahta dışına koydurmaz', () => {
    const s = setup(['1.......', ...EMPTY.slice(1)], ['ikili-0', null, null, null]);
    expect(canPlace(s, 0, 0, 0)).toBe(false);
    expect(canPlace(s, 0, 7, 0)).toBe(false);
    expect(canPlace(s, 0, -1, 0)).toBe(false);
    expect(canPlace(s, 1, 0, 1)).toBe(false);
    expect(() => applyMove(s, { t: 'place', slot: 0, x: 0, y: 0 })).toThrow();
  });
  it('satırı ve sütunu birlikte siler, eski renkleri bildirir, önizleme aynı sonucu verir', () => {
    const rows = ['.3333333', '4.......', '4.......', '4.......', '4.......', '4.......', '4.......', '45......'];
    const s = setup(rows, ['tekli-0', 'tekli-0', null, null]);
    expect(previewMove(s, 0, 0, 0)).toMatchObject({ valid: true, lines: 2, boardClear: false });
    expect(previewMove(s, 0, 0, 0).cells).toHaveLength(15);
    const { state, events } = applyMove(s, { t: 'place', slot: 0, x: 0, y: 0 });
    const e = events.find((q) => q.t === 'lines')!;
    expect(e).toMatchObject({ lines: 2, points: 90, combo: 1 });
    expect(e.t === 'lines' && e.clearedCells).toHaveLength(15);
    expect(e.t === 'lines' && e.clearedCells).toContainEqual({ x: 0, y: 3, color: 4 });
    expect(state.board.filter(Boolean)).toEqual([5]);
    expect(state.score).toBe(91);
  });
  it('tahta tamamen boşalınca bonus verir ve temayı ilerletir', () => {
    const s = setup(['.1111111', ...EMPTY.slice(1)], ['tekli-0', 'tekli-0', null, null]);
    const { state, events } = applyMove(s, { t: 'place', slot: 0, x: 0, y: 0 });
    expect(events.map((e) => e.t)).toEqual(['placed', 'lines', 'boardClear']);
    expect(state.clears).toBe(1);
    expect(state.score).toBe(1 + 30 + RULES.boardClearPoints);
  });
  it('son parça tahtayı boşaltırsa olaylar sırayla gelir', () => {
    const { state, events } = applyMove(setup(['.1111111', ...EMPTY.slice(1)], [null, null, 'tekli-0', null], { score: 900 }), { t: 'place', slot: 2, x: 0, y: 0 });
    expect(events.map((e) => e.t)).toEqual(['placed', 'lines', 'boardClear', 'jokerEarned', 'trayRefill']);
    expect(state.tray.every(Boolean)).toBe(true);
  });
  it('canPlaceAnywhere sığanı, sığmayanı ve boş gözü ayırır', () => {
    const s = setup(['.1111111', ...Array<string>(7).fill('11111111')], ['tekli-0', 'ikili-0', null, null]);
    expect([0, 1, 2].map((i) => canPlaceAnywhere(s, i))).toEqual([true, false, false]);
  });
  it('kombo en çok x4 olur, 3 boş hamlede sıfırlanır', () => {
    let s = setup(['.1111111', '2.......', ...EMPTY.slice(2)], ['tekli-0', 'tekli-0', 'tekli-0', 'tekli-0'], { combo: 4 });
    const r = applyMove(s, { t: 'place', slot: 0, x: 0, y: 0 });
    expect(r.events[1]).toMatchObject({ t: 'lines', combo: 4, points: 120 });
    s = r.state;
    for (let i = 1; i < 4; i++) s = applyMove(s, { t: 'place', slot: i as Slot, x: i * 2, y: 5 }).state;
    expect(s.combo).toBe(0);
  });
});

describe('joker', () => {
  it('1000 puanda bir kazanılır, 3 doluyken eklenmez', () => {
    const go = (jokers: number) => applyMove(setup(EMPTY, ['tekli-0', 'tekli-0', null, null], { score: 999, jokers }), { t: 'place', slot: 0, x: 0, y: 0 });
    expect(go(0).state.jokers).toBe(1);
    expect(go(3).state.jokers).toBe(3);
    expect(go(3).events).toContainEqual({ t: 'jokerEarned', jokers: 3, capped: true });
  });
  it('yalnız kalan parçaları yeniler', () => {
    const s = setup(EMPTY, [null, 'kare3-0', null, 'besli-0'], { jokers: 2 });
    const { state, events } = applyMove(s, { t: 'joker' });
    expect(state.tray.map(Boolean)).toEqual([false, true, false, true]);
    expect(state.jokers).toBe(1);
    expect(state.moveCount).toBe(s.moveCount);
    expect(events[0]).toEqual({ t: 'jokerUsed', slots: [1, 3], jokers: 1 });
  });
  it('joker yoksa oyun biter, varsa joker önerilir ve sığan parça gelir', () => {
    const checker = Array.from({ length: 8 }, (_, y) => (y % 2 ? '1.1.1.1.' : '.1.1.1.1'));
    const stuck = (jokers: number) => applyMove(setup(checker, ['tekli-0', 'kare3-0', null, null], { jokers }), { t: 'place', slot: 0, x: 0, y: 0 });
    expect(stuck(0).state.over).toBe(true);
    expect(stuck(0).events.at(-1)).toEqual({ t: 'over' });
    const s = stuck(1).state;
    expect(s.over).toBe(false);
    expect(isStuck(s)).toBe(true);
    expect(applyMove(s, { t: 'giveUp' })).toMatchObject({ state: { over: true, jokers: 1 }, events: [{ t: 'over' }] });
    expect(() => applyMove(newGame({ seed: 1 }), { t: 'giveUp' })).toThrow();
    expect(legal(applyMove(s, { t: 'joker' }).state).length).toBeGreaterThan(0);
  });
  it('tek hamlede birden çok joker kazanılabilir', () => {
    const { state, events } = applyMove(setup(EMPTY, ['tekli-0', 'tekli-0', null, null], { score: 2999 }), { t: 'place', slot: 0, x: 0, y: 0 });
    expect(state.jokers).toBe(3);
    expect(events.filter((e) => e.t === 'jokerEarned')).toHaveLength(3);
  });
  it('tamamen dolu tahtada önerilmez', () => {
    const s = setup(Array<string>(8).fill('11111111'), ['tekli-0', null, null, null], { jokers: 2 });
    expect(canUseJoker(s)).toBe(false);
    expect(canPlaceAnywhere(s, 0)).toBe(false);
  });
  it('hak yokken kullanılamaz', () => {
    const s = { ...newGame({ seed: 5 }), jokers: 0 };
    expect(canUseJoker(s)).toBe(false);
    expect(() => applyMove(s, { t: 'joker' })).toThrow();
  });
});

describe('geri alma ve çevirme', () => {
  const CHECKER = Array.from({ length: 8 }, (_, y) => (y % 2 ? '1.1.1.1.' : '.1.1.1.1'));
  const bonusGame = (rows: string[], shapes: (string | null)[], over: Partial<GameState> = {}): GameState => withBonus(setup(rows, shapes, over));
  const put = (s: GameState, slot: Slot, x: number, y: number) => applyMove(s, { t: 'place', slot, x, y }).state;
  const without = ({ bonus, past, ...s }: GameState) => s;

  it('bonus istenmezse hiç eklenmez', () => {
    for (const mode of ['serbest', 'gunluk'] as const) {
      const s = newGame({ seed: 4, mode });
      const next = applyMove(s, { t: 'place', ...legal(s)[0] }).state;
      for (const q of [s, next]) expect(['bonus', 'past', 'colorPoints'].some((k) => k in q)).toBe(false);
      expect(() => applyMove(next, { t: 'undo' })).toThrow();
    }
  });
  it('geri alma puanı, kombosu, tepsisi ve parça sırasıyla önceki ana döner', () => {
    let s = newGame({ seed: 9, bonus: true });
    let before = s;
    while (s.moveCount < 4 || s.tray.some((p) => !p)) { before = s; s = applyMove(s, { t: 'place', ...legal(s)[0] }).state; }
    const { state, events } = applyMove(s, { t: 'undo' });
    expect(without(state)).toEqual(without(before));
    expect(state.bonus!.undo).toBe(0);
    expect(events[0]).toEqual({ t: 'undone', points: s.score - before.score });
    expect(canUndo(state)).toBe(false);
  });
  it('geri alınan hamleyle kazanılan hak ikinci kez kazanılmaz', () => {
    let s = put(bonusGame(EMPTY, ['tekli-0', 'tekli-0', null, null], { score: 999 }), 0, 0, 0);
    expect(s.bonus).toMatchObject({ undo: 2, undoAt: 1 });
    s = applyMove(s, { t: 'undo' }).state;
    expect(s).toMatchObject({ score: 999, bonus: { undo: 1, undoAt: 1 } });
    expect(put(s, 0, 0, 0).bonus!.undo).toBe(1);
  });
  it('çevirme hakkı geri almayla çoğalmaz', () => {
    let s = put(bonusGame(EMPTY, ['tekli-0', 'tekli-0', null, null], { score: 1499 }), 0, 0, 0);
    expect(s.bonus).toMatchObject({ turn: 2, turnAt: 1 });
    s = applyMove(s, { t: 'undo' }).state;
    expect(s.bonus).toMatchObject({ turn: 1, turnAt: 0 });
  });
  it('haklar 3te durur; joker ve çevirmeden sonra öncesi geri alınamaz', () => {
    const s = put(bonusGame(EMPTY, ['tekli-0', 'ikili-0', null, null], { score: 0 }), 0, 0, 0);
    expect(put({ ...s, score: 8998 }, 1, 2, 2).bonus).toMatchObject({ undo: 3, undoAt: 9, turn: 3, turnAt: 6 });
    expect(canUndo(s)).toBe(true);
    expect(canUndo(applyMove({ ...s, jokers: 1 }, { t: 'joker' }).state)).toBe(false);
    expect(canUndo(applyMove(s, { t: 'rotate', slot: 1, shape: 'ikili-1' }).state)).toBe(false);
  });
  it('çevirme yalnız aynı parçanın sığan başka yönüne olur, sırayı ve puanı değiştirmez', () => {
    const s = bonusGame(EMPTY, ['l-0', 'kare2-0', null, null]);
    expect(turnsOf(s, 0).map((q) => q.shape)).toEqual(['l-1', 'l-2', 'l-3']);
    expect(turnsOf(s, 1)).toEqual([]);
    const { state, events } = applyMove(s, { t: 'rotate', slot: 0, shape: 'l-2' });
    expect(state).toMatchObject({ score: 0, moveCount: 0, turn: 0, bonus: { turn: 0 } });
    expect(state.tray[0]).toEqual({ shape: 'l-2', color: 2 });
    expect(events).toEqual([{ t: 'rotated', slot: 0 }]);
    for (const shape of ['l-0', 'j-1', 'yok']) expect(() => applyMove(s, { t: 'rotate', slot: 0, shape })).toThrow();
    expect(() => applyMove(state, { t: 'rotate', slot: 0, shape: 'l-1' })).toThrow();
  });
  it('sıkışınca herhangi biri kurtarıyorsa oyun sürer, hiçbiri kurtarmıyorsa biter', () => {
    // Yalnız dikey ikilinin sığdığı tahta.
    const rows = ['11111111', '1.111111', '1.111111', ...Array<string>(5).fill('11111111')];
    const turn = bonusGame(rows, ['ikili-0', null, null, null]);
    expect(isStuck(turn)).toBe(true);
    expect(canTurn(turn)).toBe(true);
    const s = bonusGame(CHECKER, ['tekli-0', 'kare3-0', null, null]);
    const stuck = put(s, 0, 0, 0);
    expect(stuck.over).toBe(false);
    expect(isStuck(stuck)).toBe(true);
    expect(applyMove(stuck, { t: 'undo' }).state.board).toEqual(s.board);
    expect(put({ ...s, bonus: { ...s.bonus!, undo: 0 } }, 0, 0, 0).over).toBe(true);
  });
  it('başka parça sığıyorsa sığmayan yöne de çevrilir; son çare yalnız sığan yöndür', () => {
    const rows = ['11111111', '1.111111', '1.111111', ...Array<string>(5).fill('11111111')];
    const ok = (s: GameState) => turnsOf(s, 0).map((q) => q.ok);
    expect(ok(bonusGame(rows, ['ikili-1', 'tekli-0', null, null]))).toEqual([true]);
    expect(ok(bonusGame(rows, ['ikili-1', null, null, null]))).toEqual([false]);
    expect(ok(bonusGame(rows, ['ikili-0', null, null, null]))).toEqual([true]);
  });
  it('ortak oyunda son koyan geri alır; sırası gelen yalnız sıkışınca alabilir', () => {
    const start = newGame({ seed: 3, players: 2, bonus: true });
    const s = put(start, 0, 0, 0);
    expect([canUndo(s, 0), canUndo(s, 1)]).toEqual([true, false]);
    expect(applyMove(s, { t: 'undo' }).state.turn).toBe(0);
    const stuck = put({ ...bonusGame(CHECKER, ['tekli-0', 'kare3-0', null, null]), players: 2 }, 0, 0, 0);
    expect([canUndo(stuck, 0), canUndo(stuck, 1)]).toEqual([true, true]);
  });
  it('rekabetçide silinen kare rengine göre puan getirir', () => {
    const s = setup(['1234512.', ...EMPTY.slice(1)], ['tekli-0', null, null, null], { colorPoints: true, combo: 1 });
    const { events } = applyMove(s, { t: 'place', slot: 0, x: 7, y: 0 });
    // 2+3+4+5+6+2+3 ve konan 2. renk 3 = 28, kombo x2
    expect(events[1]).toMatchObject({ t: 'lines', points: 56 });
  });
  it('kayıt geri döner; eski kayıt birer hak alır; bozuk geçmiş yalnız geçmişi siler', () => {
    let s = newGame({ seed: 12, bonus: true });
    for (let i = 0; i < 6; i++) s = applyMove(s, { t: 'place', ...legal(s)[0] }).state;
    expect(s.past).toHaveLength(3);
    expect(parseState(JSON.stringify(s))).toEqual(s);
    expect(parseState(JSON.stringify({ ...s, past: [{ ...s.past![0], board: [1] }] }))).toEqual({ ...s, past: [] });
    expect(parseState(JSON.stringify({ ...s, bonus: { ...s.bonus, undo: 9 } }))).toBeNull();
    expect(withBonus(parseState(JSON.stringify({ ...newGame({ seed: 1 }), score: 3100 }))!).bonus).toEqual({ undo: 1, undoAt: 3, turn: 1, turnAt: 2 });
  });
  it('rastgele oyunlarda haklar sınırda kalır ve her durum geçerli kayıttır', () => {
    for (let seed = 1; seed <= 24; seed++) {
      let s = newGame({ seed, bonus: true, kind: BOARD_KINDS[seed % BOARD_KINDS.length] });
      let r = seed;
      for (let i = 0; i < 250 && !s.over; i++) {
        r = (Math.imul(r, 1103515245) + 12345) >>> 0;
        const l = legal(s);
        const turns = canTurn(s) ? s.tray.flatMap((_, slot) => turnsOf(s, slot).filter((q) => q.ok).map((q) => ({ t: 'rotate' as const, slot: slot as Slot, shape: q.shape }))) : [];
        const rare = (r >>> 4) % 9 === 0 || !l.length;
        s = applyMove(s, rare && canUndo(s) ? { t: 'undo' } : rare && turns.length ? turns[(r >>> 8) % turns.length] : l.length ? { t: 'place', ...l[(r >>> 8) % l.length] } : { t: 'joker' }).state;
        expect(Math.max(s.bonus!.undo, s.bonus!.turn)).toBeLessThanOrEqual(3);
        expect(parseState(JSON.stringify(s))).toEqual(s);
      }
    }
  });
});

describe('aynı tahtada yarış', () => {
  const CHECKER = Array.from({ length: 8 }, (_, y) => (y % 2 ? '1.1.1.1.' : '.1.1.1.1'));
  const duel = (rows: string[], players: number, trays: (string | null)[][], over: Partial<GameState> = {}): GameState => {
    const tray = (i: number) => trays[i].map((shape) => (shape ? { shape, color: 2 as const } : null));
    const s = newGame({ seed: 1, players, duel: true, colorPoints: true });
    return { ...s, board: at(rows), tray: tray(0), jokers: 0, hands: s.hands!.map((h, i) => ({ ...h, tray: tray(i), jokers: 0 })), ...over };
  };
  const put = (s: GameState, slot: Slot, x: number, y: number) => applyMove(s, { t: 'place', slot, x, y });

  it('herkes aynı parçalarla başlar; el, puan ve hak ayrıdır, tahta ortaktır', () => {
    const s = newGame({ seed: 5, players: 3, duel: true });
    expect([1, 2].map((i) => seenBy(s, i).tray)).toEqual([s.tray, s.tray]);
    const next = put(s, 0, 0, 0).state;
    expect(next).toMatchObject({ turn: 1, score: 0, tray: s.tray });
    expect(seenBy(next, 0).score).toBeGreaterThan(0);
    expect(seenBy(next, 0).tray[0]).toBeNull();
    expect(seenBy(next, 2).board).toEqual(next.board);
    expect(canUndo(next, 0)).toBe(false);
  });
  it('patlatan bütün karelerin puanını alır ve bir daha oynar; yeri yoksa yalnız sıra geçer', () => {
    const four = ['tekli-0', 'tekli-0', null, null];
    const r = put(duel(['1111111.', ...EMPTY.slice(1, 7), '1.......'], 2, [four, four]), 0, 7, 0);
    expect(r.state).toMatchObject({ turn: 0, score: 1 + 7 * 2 + 3 });
    const none = put(duel(['1111111.', ...CHECKER.slice(1)], 2, [['tekli-0', 'kare3-0', null, null], four]), 0, 7, 0);
    expect(none.state).toMatchObject({ turn: 1, over: false });
    expect(none.state.hands!.map((h) => h.out)).toEqual([0, 0]);
  });
  it('koyamayan elenir; iki kişide öbürü kazanır, üç kişide kalanlar sürdürür', () => {
    const noTurn = { bonus: { undo: 0, undoAt: 0, turn: 0, turnAt: 0 } };
    const one = ['tekli-0', 'tekli-0', null, null];
    const two = put(duel(CHECKER, 2, [one, ['kare3-0', null, null, null]], noTurn), 0, 0, 0).state;
    expect(two.over).toBe(true);
    expect(standings(two)).toEqual([0, 1]);
    const s = duel(CHECKER, 3, [one, ['kare3-0', null, null, null], one]);
    const r = put(s, 0, 0, 0);
    expect(r.events).toContainEqual({ t: 'eliminated', player: 1 });
    expect(r.state).toMatchObject({ turn: 2, over: false });
    const end = applyMove(r.state, { t: 'quit', player: 0 });
    expect(end.state.over).toBe(true);
    expect(standings(end.state)).toEqual([2, 0, 1]);
  });
  it('sırası olmayan çıkınca sıra bozulmaz; çıkan bir daha çıkamaz', () => {
    const s = newGame({ seed: 5, players: 3, duel: true });
    const r = applyMove(s, { t: 'quit', player: 1 }).state;
    expect(r).toMatchObject({ turn: 0, over: false });
    expect(put(r, 0, 0, 0).state.turn).toBe(2);
    expect(() => applyMove(r, { t: 'quit', player: 1 })).toThrow();
    expect(applyMove(s, { t: 'quit', player: 0 }).state.turn).toBe(1);
  });
  it('süresi dolanın yerine oynanır, pas geçilmez', () => {
    const s = newGame({ seed: 5, players: 2, duel: true });
    const r = applyMove(s, { t: 'timeout' });
    expect(r.state).toMatchObject({ moveCount: 1, turn: 1 });
    expect(r.events[0].t).toBe('placed');
  });
  it('her tahtada, süre hep dolsa bile oyun tek kazananla biter', () => {
    for (const kind of BOARD_KINDS) for (const players of [2, 3, 4]) {
      let s = newGame({ seed: players * 31, players, kind, level: 'kolay', duel: true, colorPoints: true });
      for (let i = 0; i < 3000 && !s.over; i++) s = applyMove(s, { t: 'timeout' }).state;
      expect(s.over).toBe(true);
      expect(s.hands!.filter((h) => !h.out)).toHaveLength(1);
      expect(s.past).toBeUndefined();
    }
  });
});

describe('dağıtım ve determinizm', () => {
  it('aynı tohum ve hamleler aynı oyunu verir, kayıttan dönünce de', () => {
    for (let seed = 1; seed <= 10; seed++) expect(play(seed)).toEqual(play(seed));
    const s = play(3, {}, (q) => expect(parseState(JSON.stringify(q))).toEqual(q));
    expect(s.moveCount).toBeGreaterThan(5);
  });
  it('yeni tepside en az bir parça sığar ve aynı şekil 3 kez art arda gelmez', () => {
    const fam = (id: string) => id.slice(0, id.lastIndexOf('-'));
    let jokers = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const dealt: string[] = [];
      play(seed, {}, (s, events) => {
        const used = events.find((e) => e.t === 'jokerUsed');
        if (!used && !events.some((e) => e.t === 'trayRefill')) return;
        if (used) jokers++;
        expect(legal(s).length).toBeGreaterThan(0);
        const slots = used?.t === 'jokerUsed' ? used.slots : [0, 1, 2, 3];
        dealt.push(...slots.map((i) => fam(s.tray[i]!.shape)));
      });
      for (let i = 2; i < dealt.length; i++) expect(dealt[i] === dealt[i - 1] && dealt[i] === dealt[i - 2]).toBe(false);
    }
    expect(jokers).toBeGreaterThan(0);
  });
  it('şekil kimlikleri tekildir ve köşeye yaslıdır', () => {
    const all = [...SQUARE_SHAPES, ...HEX_SHAPES];
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(HEX_SHAPES.map((s) => JSON.stringify(s.cells))).size).toBe(HEX_SHAPES.length);
    for (const s of all) {
      expect(Math.min(...getShapeCells(s.id).map((c) => c.x))).toBe(0);
      expect(Math.min(...getShapeCells(s.id).map((c) => c.y))).toBe(0);
    }
  });
});

describe('günlük mod', () => {
  const first = (seed: number, pickMove: (l: ReturnType<typeof legal>) => number, joker = false): string[][] => {
    const trays: string[][] = [];
    let s = newGame({ seed, mode: 'gunluk' });
    trays.push(s.tray.map((p) => `${p!.shape}${p!.color}`));
    if (joker) s = applyMove(s, { t: 'joker' }).state;
    while (!s.over && legal(s).length) {
      const l = legal(s);
      const r = applyMove(s, { t: 'place', ...l[pickMove(l)] });
      s = r.state;
      if (r.events.some((e) => e.t === 'trayRefill')) trays.push(s.tray.map((p) => `${p!.shape}${p!.color}`));
    }
    return trays;
  };
  it('tepsiler oyuncunun hamlesine ve jokere bağlı değildir', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const a = first(seed, () => 0);
      const b = first(seed, (l) => l.length - 1);
      const c = first(seed, () => 0, true);
      // İlk üç tepside tahta neredeyse boş: sığmama kuralı devreye girmez.
      for (const other of [b, c]) expect(other.slice(0, 3)).toEqual(a.slice(0, 3));
    }
  });
  it('hamle sınırında biter, yeni tepsi dağıtmaz', () => {
    const s = { ...newGame({ seed: 3, mode: 'gunluk' }), moveCount: RULES.dailyMoves - 1 };
    const { state, events } = applyMove(s, { t: 'place', ...legal(s)[0] });
    expect(state.over).toBe(true);
    expect(events.at(-1)).toEqual({ t: 'over' });
    expect(events.some((e) => e.t === 'trayRefill')).toBe(false);
  });
  it('aynı şekil 3 kez art arda gelmez ve kayıttan sürer', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const fams = first(seed, () => 0).slice(0, 3).flat().map((id) => id.slice(0, id.lastIndexOf('-')));
      for (let i = 2; i < fams.length; i++) expect(fams[i] === fams[i - 1] && fams[i] === fams[i - 2]).toBe(false);
    }
    // Sığmayan tepsi onarılırken de önceki tepsinin son iki şekli hesaba katılır.
    const gap = toGrid(at(['..111111', '..111111', ...Array<string>(6).fill('11111111')]), 8);
    const fam = (id: string): string => id.slice(0, id.lastIndexOf('-'));
    for (let seed = 1; seed <= 20000; seed++) {
      const seq = [...dealDaily(KARE, toGrid(at(EMPTY), 8), seed, 0, 1).recent, ...dealDaily(KARE, gap, seed, 1, seed).pieces.map((p) => fam(p.shape))];
      if (seq.some((x, k) => k > 1 && x === seq[k - 1] && x === seq[k - 2])) throw new Error(`tohum ${seed}: ${seq.join(' ')}`);
    }
    const s = newGame({ seed: 8, mode: 'gunluk' });
    expect(parseState(JSON.stringify(s))).toEqual(s);
  });
  it('eski kayıtlar açılır', () => {
    const { mode: _m, limit: _l, deals: _d, ...old } = newGame({ seed: 4 });
    expect(parseState(JSON.stringify(old))).toMatchObject({ mode: 'serbest', limit: 0, board: old.board });
  });
});

describe('ortak oyun ve kayıt', () => {
  it('sıra hamlede ve süre dolunca geçer, jokerde geçmez', () => {
    let s: GameState = newGame({ seed: 9, players: 2 });
    s = applyMove(s, { t: 'joker' }).state;
    expect(s.turn).toBe(0);
    s = applyMove(s, { t: 'place', ...legal(s)[0] }).state;
    expect(s.turn).toBe(1);
    expect(applyMove(s, { t: 'timeout' }).state.turn).toBe(0);
    expect(() => applyMove(newGame({ seed: 9 }), { t: 'timeout' })).toThrow();
  });
  it('10x10 tahtada oynanır', () => {
    const s = play(4, { size: 10, players: 3 });
    expect(s.board).toHaveLength(100);
    expect(s.moveCount).toBeGreaterThan(5);
  });
  it('bozuk kaydı reddeder', () => {
    const s = newGame({ seed: 1 });
    for (const bad of [null, '', '{', 'null', '{}', JSON.stringify({ ...s, version: 2 }), JSON.stringify({ ...s, board: [1] }),
      JSON.stringify({ ...s, tray: [{ shape: 'yok-0', color: 1 }, null, null, null] }), JSON.stringify({ ...s, score: -1 }),
      JSON.stringify({ ...s, jokers: 4 }), JSON.stringify({ ...s, combo: 5 }), JSON.stringify({ ...s, turn: 1 }),
      JSON.stringify({ ...s, tray: [null, null, null, null] })])
      expect(parseState(bad)).toBeNull();
  });
});

describe('tahtalar', () => {
  const CELLS: Record<BoardKind, number> = { kare: 64, elmas: 69, arti: 65, simit: 72, pencere: 65, merdiven: 70, kovan: 61, yildiz: 65, ucgen: 66, halka: 54 };
  const fill = (s: GameState, but: (x: number, y: number) => boolean): GameState =>
    ({ ...s, board: s.board.map((_, i) => (boardOf(s).cells.some((c) => c.y * s.size + c.x === i) && !but(i % s.size, Math.floor(i / s.size)) ? 1 : 0) as Cell) });

  it('on tahta var; her hücre en az iki yönden (yıldızın uçları bir yönden) silinebilir, en kısa sıra 5', () => {
    expect(Object.keys(CELLS).sort()).toEqual([...BOARD_KINDS].sort());
    for (const kind of BOARD_KINDS) {
      const b = boardOf({ kind });
      expect(b.cells).toHaveLength(CELLS[kind]);
      expect(Math.min(...b.lines.map((l) => l.rows.length))).toBeGreaterThanOrEqual(5);
      for (const c of b.cells) expect(b.lines.filter((l) => l.rows.some((r, i) => r === c.y && l.bits[i] === 1 << c.x)).length).toBeGreaterThanOrEqual(kind === 'yildiz' ? 1 : 2);
    }
  });
  it.each(BOARD_KINDS)('%s: oynanır, tahta dışına taşmaz, kayıttan sürer', (kind) => {
    const b = boardOf({ kind });
    const inside = new Set(b.cells.map((c) => c.y * b.size + c.x));
    const ids = new Set(b.shapes.map((s) => s.id));
    let cleared = 0;
    for (const level of LEVELS) for (let seed = 1; seed <= 8; seed++) play(seed, { kind, level }, (s, events) => {
      expect(s.board.every((c, i) => !c || inside.has(i))).toBe(true);
      expect(s.tray.every((p) => !p || ids.has(p.shape))).toBe(true);
      expect(parseState(JSON.stringify(s))).toEqual(s);
      if (events.some((e) => e.t === 'trayRefill')) expect(legal(s).length).toBeGreaterThan(0);
      if (events.some((e) => e.t === 'lines')) cleared++;
    });
    expect(cleared).toBeGreaterThan(0);
  });
  it('boş tahtada hiçbir parça tek başına sıra silmez', () => {
    for (const kind of BOARD_KINDS) for (const { id } of boardOf({ kind }).shapes) {
      const s: GameState = { ...newGame({ seed: 1, kind }), tray: [{ shape: id, color: 1 }, null, null, null] };
      for (const { x, y } of legal(s)) expect(previewMove(s, 0, x, y).lines).toBe(0);
    }
  });
  it('simitte boşluktan geçen sıra tektir', () => {
    const s = { ...fill(newGame({ seed: 1, kind: 'simit' }), (x, y) => y !== 4 || x === 0), tray: [{ shape: 'tekli-0', color: 2 as const }, { shape: 'tekli-0', color: 2 as const }, null, null] };
    const { state, events } = applyMove(s, { t: 'place', slot: 0, x: 0, y: 4 });
    expect(events.find((e) => e.t === 'lines')).toMatchObject({ lines: 1 });
    expect(state.clears).toBe(1);
  });
  it('arı kovanında üç yön birden silinir', () => {
    const s = { ...fill(newGame({ seed: 1, kind: 'kovan' }), (x, y) => (x === 4 && y === 4) || (x !== 4 && y !== 4 && x + y !== 8)), tray: [{ shape: 'p-tekli-0', color: 2 as const }, { shape: 'p-tekli-0', color: 2 as const }, null, null] };
    const { state, events } = applyMove(s, { t: 'place', slot: 0, x: 4, y: 4 });
    const e = events.find((q) => q.t === 'lines');
    expect(e).toMatchObject({ lines: 3 });
    expect(e?.t === 'lines' && e.clearedCells).toHaveLength(25);
    expect(state.clears).toBe(1);
  });
  it('tahta dışındaki dolu hücreyi, yanlış parçayı ve bilinmeyen türü reddeder', () => {
    const s = newGame({ seed: 1, kind: 'elmas' });
    for (const bad of [{ ...s, board: s.board.map((c, i) => (i ? c : 1)) }, { ...s, tray: [{ shape: 'p-tekli-0', color: 1 }, null, null, null] },
      { ...s, kind: 'kalp' }, { ...s, level: 'cok' }, { ...s, size: 8 }]) expect(parseState(JSON.stringify(bad))).toBeNull();
  });
  it('0.3.0 kaydı Kare olarak sürer', () => {
    const { kind: _k, level: _l, ...old } = play(5);
    const s = parseState(JSON.stringify({ ...old, over: false, jokers: 1, board: old.board.map(() => 0) }))!;
    expect(s.size).toBe(8);
    expect(applyMove(s, { t: 'joker' }).state).not.toHaveProperty('kind');
  });
  it('Kare ve orta, 0.3.0 ile bit bit aynı oyunu verir (eski uygulamayla ortak oda buna bağlı)', () => {
    const hash = (t: string): number => {
      let h = 0x811c9dc5;
      for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
      return h >>> 0;
    };
    for (const [opts, want] of [[{ size: 8 }, 1109773234], [{ size: 10, players: 3 }, 4085195787], [{ mode: 'gunluk' }, 4141734433]] as const) {
      let all = '';
      for (let seed = 1; seed <= 20; seed++) play(seed, opts, (s) => { all += JSON.stringify([s.board, s.tray, s.score, s.rng, s.jokers, s.recentShapes]); });
      expect(hash(all)).toBe(want);
    }
  });
});

describe('kombo durumu', () => {
  const s = setup(EMPTY, ['tekli-0', 'tekli-0', 'tekli-0', 'tekli-0']);
  it('kombo yokken null', () => expect(comboStatus(s)).toBeNull());
  it('gösterilen çarpan bir sonraki patlamada gerçekten uygulanır', () => {
    for (const combo of [1, 2, 3, 4]) {
      const before = setup(['1111111.', ...EMPTY.slice(1, 7), '2.......'], ['tekli-0', 'tekli-0', null, null], { combo });
      const lines = applyMove(before, { t: 'place', slot: 0, x: 7, y: 0 }).events.find((e) => e.t === 'lines');
      expect(lines).toMatchObject({ combo: comboStatus(before)!.next });
    }
  });
  it('kalan hak boş hamlede azalır, bitince kombo söner', () => {
    let g: GameState = { ...s, combo: 2 };
    const left: (number | undefined)[] = [comboStatus(g)?.left];
    for (const slot of [0, 1, 2] as Slot[]) {
      g = applyMove(g, { t: 'place', slot, x: slot * 2, y: 0 }).state;
      left.push(comboStatus(g)?.left);
    }
    expect(left).toEqual([3, 2, 1, undefined]);
  });
});
