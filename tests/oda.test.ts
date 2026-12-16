import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng.ts';
import { canPlace, parseState, type GameState, type Move, type Slot } from '../src/core/index.ts';
import { cleanChat, cleanName, isRoomCode, parseClient, parseOptions, CLIENT, type AppliedMove, type Duration, type PlayerCount, type TurnLimit } from '../src/net/protocol.ts';
import {
  again, chatView, createRoom, disconnect, expiresAt, hello, hostOf, leave, move, nextTick, pickBoard, pickTheme, ROOM, say, solo, start, tick, view, type ChatEntry, type RoomState,
} from '../src/net/room.ts';

const T = 1_000_000;
const room = (turnLimit: TurnLimit = 15, players: PlayerCount = 2): RoomState => createRoom('482915', { turnLimit, players, themeSeed: 1, themePick: null }, T);
function playing(turnLimit: TurnLimit = 15): RoomState {
  const r = room(turnLimit);
  hello(r, 'Ali', null, 'a', T);
  hello(r, 'Veli', null, 'b', T);
  expect(start(r, 0, 7, T)).toBe(true);
  return r;
}
function anyMove(g: GameState): Move {
  for (const slot of [0, 1, 2, 3] as Slot[]) for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (canPlace(g, slot, x, y)) return { t: 'place', slot, x, y };
  return { t: g.jokers ? 'joker' : 'giveUp' };
}

describe('odaya giriş', () => {
  it('iki kişi alır, üçüncüyü almaz', () => {
    const r = room();
    expect(hello(r, 'Ali', null, 'a', T)).toBe(0);
    expect(hello(r, 'Veli', null, 'b', T)).toBe(1);
    expect(hello(r, 'Can', null, 'c', T)).toBe('dolu');
  });
  it('başlamış odaya yabancı giremez, anahtarı olan yerine döner', () => {
    const r = playing();
    disconnect(r, 1, T);
    expect(hello(r, 'Can', null, 'c', T)).toBe('basladi');
    expect(hello(r, 'Can', 'uydurma', 'c', T)).toBe('basladi');
    expect(hello(r, 'x', 'b', 'c', T)).toBe(1);
    expect(r.seats[1]).toMatchObject({ name: 'Veli', online: true });
  });
  it('boş ad girmez, aynı ad ayrılır', () => {
    const r = room();
    expect(hello(r, '  ​ ', null, 'a', T)).toBe('isim');
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Ali', null, 'b', T);
    expect(r.seats.map((s) => s.name)).toEqual(['Ali', 'Ali 2']);
  });
  it('yalnız kurucu, iki kişi bağlıyken başlatır', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    expect(start(r, 0, 1, T)).toBe(false);
    hello(r, 'Veli', null, 'b', T);
    expect(start(r, 1, 1, T)).toBe(false);
    disconnect(r, 1, T);
    expect(start(r, 0, 1, T)).toBe(false);
    hello(r, '', 'b', 'x', T);
    expect(start(r, 0, 1, T)).toBe(true);
  });
  it('kurucu çıkınca yetki geçer; numara göndermeye giden kurucunun yeri 5 dk durur', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Veli', null, 'b', T);
    disconnect(r, 0, T);
    expect(hostOf(r)).toBe(1);
    tick(r, T + 60_000);
    expect(r.seats).toHaveLength(2);
    hello(r, '', 'a', 'x', T + 61_000);
    expect(hostOf(r)).toBe(0);
    leave(r, 0, T + 62_000);
    expect(r.seats.map((s) => s.name)).toEqual(['Veli']);
    disconnect(r, 0, T + 70_000);
    tick(r, T + 70_000 + ROOM.lobbyGraceMs);
    expect(r.seats).toHaveLength(0);
  });
});

describe('tema ve sohbet', () => {
  it('temayı yalnız kurucu ve yalnız lobide seçer; null otomatiktir', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Veli', null, 'b', T);
    expect(pickTheme(r, 1, 'lokum')).toBe(false);
    expect(pickTheme(r, 0, 'lokum')).toBe(true);
    expect(view(r, 1, [], T).options.themePick).toBe('lokum');
    expect(pickTheme(r, 0, null)).toBe(true);
    start(r, 0, 1, T);
    expect(pickTheme(r, 0, 'lokum')).toBe(false);
  });
  it('kurucu başlatmadıkça oyun hiçbir yolla başlamaz', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Veli', null, 'b', T);
    expect([start(r, 1, 1, T), again(r, 1, 1, T), solo(r, 1, T)]).toEqual([false, false, null]);
    disconnect(r, 0, T);
    expect(start(r, 1, 1, T)).toBe(false);
    tick(r, T + 60_000);
    expect(r.phase).toBe('lobby');
  });
  it('ileti temizlenir, sıklığı ve sayısı sınırlıdır, anahtar sızmaz', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Veli', null, 'b', T);
    const chat: ChatEntry[] = [];
    expect(say(chat, r.seats[0], '  \n ', T)).toBeNull();
    expect(say(chat, r.seats[0], 'selam\n  <b>\u202e!', T)).toMatchObject({ name: 'Ali', text: 'selam <b>!' });
    for (let i = 0; i < 4; i++) say(chat, r.seats[0], 'x', T);
    expect(say(chat, r.seats[0], 'x', T)).toBe('mesaj');
    expect(say(chat, r.seats[1], 'y', T)).toMatchObject({ name: 'Veli' });
    expect(say(chat, r.seats[0], 'x', T + 10_000)).toMatchObject({ text: 'x' });
    for (let i = 0; i < 40; i++) say(chat, r.seats[0], `${i}`, T + 20_000 + i * 5000);
    expect(chat).toHaveLength(ROOM.chatKeep);
    expect(chatView(chat, 'a').every((c) => c.me)).toBe(true);
    expect(JSON.stringify(chatView(chat, 'b'))).not.toContain('token');
    expect([...cleanChat('a'.repeat(500))]).toHaveLength(120);
    expect(cleanChat('👩‍🚀')).toBe('👩‍🚀');
    expect(parseClient('{"t":"chat","text":5}')).toBeNull();
    expect(parseClient('{"t":"theme","pick":"<b>"}')).toBeNull();
  });
});

describe('tahta seçimi', () => {
  const join = (r: RoomState, name: string, v = CLIENT): void => void hello(r, name, null, name, T, [], v);
  it('yalnız kurucu ve yalnız oyun oynanmıyorken seçer; oyun o tahtada başlar', () => {
    const r = room();
    join(r, 'Ali');
    join(r, 'Veli');
    expect(pickBoard(r, 1, 'kovan', 'zor')).toBe(false);
    expect(pickBoard(r, 0, 'kovan', 'zor')).toBe(true);
    expect(view(r, 1, [], T).options).toMatchObject({ kind: 'kovan', level: 'zor' });
    start(r, 0, 1, T);
    expect(r.game).toMatchObject({ kind: 'kovan', level: 'zor', size: 9, players: 2 });
    expect(pickBoard(r, 0, 'elmas', 'orta')).toBe(false);
    r.phase = 'over';
    expect(pickBoard(r, 0, 'elmas', 'orta')).toBe(true);
    again(r, 0, 2, T);
    expect(r.game).toMatchObject({ kind: 'elmas', level: 'orta' });
  });
  it('eski uygulama varken Kare ve orta oynanır; o çıkınca seçim geri gelir', () => {
    const r = room();
    join(r, 'Ali');
    pickBoard(r, 0, 'yildiz', 'kolay');
    join(r, 'Veli', 1);
    expect(view(r, 0, [], T)).toMatchObject({ options: { kind: 'kare', level: 'orta' }, players: [{ old: false }, { old: true }] });
    leave(r, 1, T);
    expect(view(r, 0, [], T).options).toMatchObject({ kind: 'yildiz', level: 'kolay' });
    join(r, 'Can', 1);
    start(r, 0, 1, T);
    expect(r.game).toMatchObject({ kind: 'kare', level: 'orta', size: 8 });
  });
  it('yalnız kare üç kişide büyür', () => {
    for (const [kind, size] of [['kare', 10], ['elmas', 9]] as const) {
      const r = room(15, 3);
      for (const n of ['Ali', 'Veli', 'Can']) join(r, n);
      pickBoard(r, 0, kind, 'orta');
      start(r, 0, 1, T);
      expect(r.game!.size).toBe(size);
    }
  });
  it('iletileri denetler; 11 kutuluk tahtanın uç konumları geçer', () => {
    expect(parseClient('{"t":"board","kind":"simit","level":"zor"}')).toEqual({ t: 'board', kind: 'simit', level: 'zor' });
    expect(parseClient('{"t":"board","kind":"kalp","level":"zor"}')).toBeNull();
    expect(parseClient('{"t":"board","kind":"simit"}')).toBeNull();
    expect(parseClient('{"t":"move","n":0,"move":{"t":"place","slot":0,"x":10,"y":0}}')).not.toBeNull();
    expect(parseClient('{"t":"move","n":0,"move":{"t":"place","slot":0,"x":11,"y":0}}')).toBeNull();
    expect(parseOptions({ turnLimit: 15, themeSeed: 5, themePick: null, kind: 'kalp' })).toBeNull();
  });
});

describe('sıra ve süre', () => {
  it('yalnız sırası gelen, güncel numarayla oynar', () => {
    const r = playing();
    const m = anyMove(r.game!);
    expect(move(r, 1, 0, m, T)).toBeNull();
    expect(move(r, 0, 5, m, T)).toBeNull();
    expect(move(r, 0, 0, { t: 'timeout' }, T)).toBeNull();
    expect(move(r, 0, 0, { t: 'place', slot: 0, x: 9, y: 9 }, T)).toBeNull();
    expect(r.n).toBe(0);
    expect(move(r, 0, 0, m, T)).toEqual([{ move: m, by: 0 }]);
    expect(r.game!.turn).toBe(1);
    expect(r.n).toBe(1);
  });
  it('süre dolunca sıra geçer, erken geçmez', () => {
    const r = playing();
    expect(nextTick(r)).toBe(T + 15_000);
    expect(tick(r, T + 14_999)).toEqual([]);
    expect(tick(r, T + 15_000)).toEqual([{ move: { t: 'timeout' }, by: 0 }]);
    expect(r.game!.turn).toBe(1);
    expect(r.deadline).toBe(T + 30_000);
  });
  it('joker sırayı harcamaz, kalan süre en az 10 sn olur', () => {
    const r = playing();
    move(r, 0, 0, { t: 'joker' }, T + 12_000);
    expect(r.game!.turn).toBe(0);
    expect(r.deadline).toBe(T + 22_000);
  });
  it('kimse oynamazsa sayaç durur, ilk hamleyle yeniden başlar', () => {
    const r = playing();
    let now = T;
    for (let i = 0; i < 4; i++) tick(r, now = r.deadline);
    expect(r.deadline).toBe(0);
    expect(nextTick(r)).toBe(Infinity);
    move(r, r.game!.turn, r.n, anyMove(r.game!), now);
    expect(r.deadline).toBe(now + 15_000);
  });
  it('süresiz odada sayaç yok', () => {
    const r = playing(0);
    expect(view(r, 0, [], T).leftMs).toBeNull();
    expect(nextTick(r)).toBe(Infinity);
  });
});

describe('kopma', () => {
  for (const limit of [0, 15] as TurnLimit[]) it(`20 sn dönmezse kalana sorulur, tek başına sürdürür (süre ${limit})`, () => {
    const r = playing(limit);
    disconnect(r, 1, T);
    tick(r, T + 19_999);
    expect(r.phase).toBe('playing');
    tick(r, T + 20_000);
    expect(r.phase).toBe('ask');
    expect(solo(r, 1, T + 21_000)).toBeNull();
    expect(solo(r, 0, T + 21_000)).not.toBeNull();
    expect(r.game!.turn).toBe(0);
    const done = move(r, 0, r.n, anyMove(r.game!), T + 22_000);
    expect(done!.map((m) => [m.move.t, m.by])).toEqual([['place', 0], ['timeout', 1]]);
    expect(r.game!.turn).toBe(0);
  });
  it('tek başına sürerken dönen yerine girer ve sırası gelir', () => {
    const r = playing();
    leave(r, 1, T);
    expect(r.phase).toBe('ask');
    solo(r, 0, T);
    expect(hello(r, '', 'b', 'x', T + 60_000)).toBe(1);
    move(r, 0, r.n, anyMove(r.game!), T + 60_000);
    expect(r.game!.turn).toBe(1);
  });
  it('soru ekranındayken dönen olursa oyun kaldığı yerden sürer', () => {
    const r = playing();
    disconnect(r, 0, T);
    tick(r, T + 20_000);
    hello(r, '', 'a', 'x', T + 25_000);
    expect(r.phase).toBe('playing');
    expect(r.deadline).toBe(T + 40_000);
  });
  it('ikisi de kopar, biri dönerse ona sorulur', () => {
    const r = playing();
    disconnect(r, 0, T);
    disconnect(r, 1, T);
    tick(r, T + 20_000);
    hello(r, '', 'b', 'x', T + 30_000);
    expect(r.phase).toBe('ask');
    solo(r, 1, T + 31_000);
    expect(r.game!.turn).toBe(1);
  });
  it('kimse kalmayınca oda 30 dk sonra silinir; hiç girilmeyen oda 1 dk sonra', () => {
    expect(expiresAt(room())).toBe(T + ROOM.unusedMs);
    const r = playing();
    expect(expiresAt(r)).toBe(Infinity);
    disconnect(r, 0, T);
    disconnect(r, 1, T + 5000);
    expect(expiresAt(r)).toBe(T + 5000 + ROOM.emptyMs);
  });
});

describe('denetimde bulunanlar', () => {
  it('lobide anahtarını yitiren oyuncu adıyla yerini geri alır', () => {
    const r = room();
    hello(r, 'Ali', null, 'a', T);
    hello(r, 'Veli', null, 'b', T);
    disconnect(r, 1, T);
    expect(hello(r, 'Can', null, 'c', T)).toBe('dolu');
    expect(hello(r, 'Veli', null, 'd', T)).toBe(1);
    expect(hello(r, 'Veli', 'b', 'e', T)).toBe('dolu');
    expect(r.seats[1].token).toBe('d');
  });
  it('kopanın süresi dolduktan sonra dönünce sayaç yeniden işler', () => {
    const r = playing();
    disconnect(r, 0, T);
    tick(r, T + 15_000);
    tick(r, T + 20_000);
    expect(r.phase).toBe('ask');
    hello(r, '', 'a', 'x', T + 25_000);
    expect(r).toMatchObject({ phase: 'playing', deadline: T + 40_000 });
  });
});

describe('3-4 kişi', () => {
  const NAMES = ['Ali', 'Veli', 'Can', 'Ece'];
  function table(count: PlayerCount, join = count as number): RoomState {
    const r = room(15, count);
    NAMES.slice(0, join).forEach((n, i) => hello(r, n, null, 'abcd'[i], T));
    start(r, 0, 7, T);
    return r;
  }
  it('seçilen sayıda dolar, tahta kişi sayısına göre açılır', () => {
    const r = table(4);
    expect(r.game).toMatchObject({ size: 10, players: 4 });
    const three = room(15, 3);
    NAMES.slice(0, 3).forEach((n, i) => hello(three, n, null, 'abc'[i], T));
    expect(hello(three, 'Ece', null, 'd', T)).toBe('dolu');
    expect(table(4, 2).game).toMatchObject({ size: 8, players: 2 });
    expect(table(4, 1).phase).toBe('lobby');
  });
  it('sıra herkesi dolaşır', () => {
    const r = table(4);
    const order: number[] = [];
    for (let i = 0; i < 8; i++) { order.push(r.game!.turn); move(r, r.game!.turn, r.n, anyMove(r.game!), T); }
    expect(order).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });
  it('dönmeyen atlanır, soru yalnız tek kalana sorulur', () => {
    const r = table(4);
    disconnect(r, 1, T);
    disconnect(r, 2, T);
    tick(r, T + 15_000);
    expect(r.game!.turn).toBe(1);
    expect(tick(r, T + 20_000).map((m) => m.by)).toEqual([1, 2]);
    expect(r).toMatchObject({ phase: 'playing', deadline: T + 35_000 });
    expect(r.game!.turn).toBe(3);
    leave(r, 3, T + 21_000);
    expect(r.phase).toBe('ask');
  });
  it('soru ekranında biri dönünce sıra hâlâ olmayanda takılmaz', () => {
    const r = table(3);
    move(r, 0, 0, anyMove(r.game!), T);
    leave(r, 2, T);
    leave(r, 1, T);
    expect(r).toMatchObject({ phase: 'ask' });
    const turn = r.game!.turn;
    const out: AppliedMove[] = [];
    hello(r, '', turn === 1 ? 'c' : 'b', 'x', T + 5000, out);
    expect(r.phase).toBe('playing');
    expect(r.seats[r.game!.turn].away).toBe(false);
    expect(r.deadline).toBe(T + 20_000);
    expect(out.length).toBeGreaterThan(0);
  });
  it('aynı adlar hep ayrışır', () => {
    const r = room(15, 4);
    for (const t of 'abcd') hello(r, 'Ali', null, t, T);
    expect(new Set(r.seats.map((s) => s.name)).size).toBe(4);
  });
  it('rastgele kopma, dönüş ve çıkışlarla oyun hiç kilitlenmez', () => {
    const rng = new Rng(3);
    for (let game = 0; game < 60; game++) {
      const r = table((2 + (game % 3)) as PlayerCount);
      let now = T;
      for (let i = 0; i < 400 && r.phase !== 'over'; i++) {
        now += rng.int(6000);
        tick(r, now);
        const seat = rng.int(r.seats.length);
        const s = r.seats[seat];
        const roll = rng.int(10);
        if (roll === 0) disconnect(r, seat, now);
        else if (roll === 1 && s.online) leave(r, seat, now);
        else if (roll < 5 && !s.online) hello(r, '', s.token, 'x', now);
        const left = r.seats.findIndex((q) => !q.away);
        if (r.phase === 'ask' && left >= 0) solo(r, left, now);
        const active = r.seats.filter((q) => !q.away);
        if (r.phase !== 'playing' || !active.length) continue;
        expect(r.seats[r.game!.turn].away).toBe(false);
        expect(r.deadline > 0 || r.idle > 0).toBe(true);
        if (r.seats[r.game!.turn].online) expect(move(r, r.game!.turn, r.n, anyMove(r.game!), now)).not.toBeNull();
      }
    }
  });
});

describe('ortak oyunda geri alma ve çevirme', () => {
  const modern = (turnLimit: TurnLimit = 15): RoomState => {
    const r = room(turnLimit);
    hello(r, 'Ali', null, 'a', T, [], CLIENT);
    hello(r, 'Veli', null, 'b', T, [], CLIENT);
    start(r, 0, 7, T);
    return r;
  };
  it('eski uygulama varsa hak yoktur', () => {
    expect(playing().game!.bonus).toBeUndefined();
    expect(modern().game!.bonus).toMatchObject({ undo: 1, turn: 1 });
  });
  it('son koyan sıra öbüründeyken geri alır, sıra ona döner; öbürü alamaz', () => {
    const r = modern();
    const before = r.game!.board;
    move(r, 0, 0, anyMove(r.game!), T);
    expect(move(r, 1, 1, { t: 'undo' }, T)).toBeNull();
    expect(move(r, 0, 1, { t: 'undo' }, T + 5000)).toEqual([{ move: { t: 'undo' }, by: 0 }]);
    expect(r.game).toMatchObject({ turn: 0, score: 0, board: before });
    expect(r.deadline).toBe(T + 20_000);
  });
  it('arkadaşı çıkmış oyuncu da geri alabilir', () => {
    const r = modern();
    leave(r, 1, T);
    solo(r, 0, T);
    move(r, 0, r.n, anyMove(r.game!), T);
    expect(move(r, 0, r.n, { t: 'undo' }, T)).not.toBeNull();
    expect(r.game).toMatchObject({ turn: 0, score: 0 });
  });
});

describe('rekabetçi', () => {
  const rival = (count: PlayerCount = 2, duration: Duration = 0, v = CLIENT): RoomState => {
    const r = createRoom('482915', { turnLimit: 15, players: count, themeSeed: 1, themePick: null, kind: 'elmas', level: 'kolay', mode: 'rakip', duration }, T);
    ['Ali', 'Veli', 'Can', 'Ece'].slice(0, count).forEach((n, i) => hello(r, n, null, 'abcd'[i], T, [], i ? v : CLIENT));
    start(r, 0, 7, T);
    return r;
  };
  const place = (r: RoomState, seat: number, now = T) => move(r, seat, r.seats[seat].n!, anyMove(r.seats[seat].game!), now);

  it('aynı parçalarla başlar, herkes sıra beklemeden kendi tahtasında oynar', () => {
    const r = rival(3);
    expect(r.game).toBeNull();
    expect(r.seats[0].game).toEqual(r.seats[2].game);
    expect(r.seats[0].game).toMatchObject({ kind: 'elmas', level: 'kolay', players: 1, colorPoints: true });
    expect(place(r, 1)).not.toBeNull();
    expect(place(r, 1)).not.toBeNull();
    expect(r.seats.map((s) => s.n)).toEqual([0, 2, 0]);
    expect(move(r, 1, 1, anyMove(r.seats[1].game!), T)).toBeNull();
    const v = view(r, 0, [{ move: { t: 'undo' }, by: 1 }], T);
    expect(v).toMatchObject({ n: 0, moves: [], options: { mode: 'rakip' }, game: { score: 0 } });
    expect(v.players[1].rival).toMatchObject({ score: r.seats[1].game!.score, over: false });
  });
  it('süre dolunca herkes için biter, sonra hamle kabul edilmez; yenisi başlar', () => {
    const r = rival(2, 180);
    expect(nextTick(r)).toBe(T + 180_000);
    place(r, 0);
    expect(view(r, 0, [], T + 60_000).leftMs).toBe(120_000);
    tick(r, T + 180_000);
    expect(r).toMatchObject({ phase: 'over', deadline: 0 });
    expect(r.seats.every((s) => s.game!.over)).toBe(true);
    expect(place(r, 0)).toBeNull();
    expect(again(r, 0, 9, T + 200_000)).toBe(true);
    expect(r).toMatchObject({ phase: 'playing', deadline: T + 380_000 });
    expect(r.seats.map((s) => [s.n, s.game!.score])).toEqual([[0, 0], [0, 0]]);
  });
  it('biri bitirince öbürü sürdürür; bitiren çıksa da yarış sürer', () => {
    const r = rival();
    r.seats[0].game!.over = true;
    leave(r, 0, T);
    expect(r.phase).toBe('playing');
    expect(place(r, 1)).not.toBeNull();
    r.seats[1].game = { ...r.seats[1].game!, over: true };
    leave(r, 1, T);
    expect(r.phase).toBe('over');
  });
  it('rakipler yarıda çıkınca oyun biter; üç kişide kalan iki kişi sürdürür', () => {
    const r = rival(3);
    leave(r, 1, T);
    expect(r.phase).toBe('playing');
    disconnect(r, 2, T);
    tick(r, T + 20_000);
    expect(r.phase).toBe('over');
  });
  it('kopan süresinde dönerse kendi oyununu sürdürür', () => {
    const r = rival(2, 300);
    place(r, 1);
    const { game } = r.seats[1];
    disconnect(r, 1, T);
    expect(hello(r, '', 'b', 'x', T + 15_000, [], CLIENT)).toBe(1);
    expect(r).toMatchObject({ phase: 'playing', deadline: T + 300_000 });
    expect(view(r, 1, [], T).game).toEqual(game);
  });
  it('odada eski uygulama varsa ortak oynanır', () => {
    const r = rival(2, 180, 1);
    expect(r.game).toMatchObject({ players: 2, kind: 'kare', level: 'orta' });
    expect(view(r, 0, [], T).options.mode).toBe('ortak');
  });
  it('bütün oyun: herkes bitirince biter', () => {
    const r = rival(4);
    for (let i = 0; i < 20_000 && r.phase === 'playing'; i++) if (!r.seats[i % 4].game!.over) expect(place(r, i % 4)).not.toBeNull();
    expect(r.phase).toBe('over');
  });
});

describe('aynı tahtada yarış', () => {
  const duel = (count: PlayerCount = 2, turnLimit: TurnLimit = 15): RoomState => {
    const r = createRoom('482915', { turnLimit, players: count, themeSeed: 1, themePick: null, mode: 'duello' }, T);
    ['Ali', 'Veli', 'Can', 'Ece'].slice(0, count).forEach((n, i) => hello(r, n, null, 'abcd'[i], T, [], CLIENT));
    start(r, 0, 7, T);
    return r;
  };
  it('tek tahta, ayrı eller; yalnız sırası gelen oynar, geri alma yoktur', () => {
    const r = duel(3);
    expect(r.game).toMatchObject({ players: 3, size: 8, colorPoints: true });
    expect(view(r, 1, [], T).options.mode).toBe('duello');
    expect(move(r, 1, 0, anyMove(r.game!), T)).toBeNull();
    expect(move(r, 0, 0, { t: 'quit', player: 1 }, T)).toBeNull();
    move(r, 0, 0, anyMove(r.game!), T);
    expect(r.game!.turn).toBe(1);
    expect(move(r, 0, 1, { t: 'undo' }, T)).toBeNull();
  });
  it('kimse oynamasa da sayaç durmaz, oyun biter', () => {
    const r = duel(4);
    for (let i = 0; i < 3000 && r.phase === 'playing'; i++) {
      expect(r.deadline).toBeGreaterThan(0);
      tick(r, r.deadline);
    }
    expect(r.phase).toBe('over');
  });
  it('çıkan ya da 20 sn dönmeyen elenir; soru sorulmaz, son kalan kazanır', () => {
    const r = duel(3);
    disconnect(r, 1, T);
    expect(tick(r, T + 15_000)).toEqual([{ move: { t: 'timeout' }, by: 0 }]);
    tick(r, T + 20_000);
    expect(r).toMatchObject({ phase: 'playing', game: { turn: 2 } });
    expect(r.deadline).toBe(T + 35_000);
    expect(hello(r, '', 'b', 'x', T + 22_000, [], CLIENT)).toBe(1);
    expect(r.game!.hands![1].out).toBe(1);
    leave(r, 2, T + 23_000);
    expect(r.phase).toBe('over');
    expect(again(r, 0, 9, T + 30_000)).toBe(true);
    expect(r.game!.players).toBe(2);
  });
  it('bütün oyun rastgele kopma ve çıkışlarla da tek kazananla biter', () => {
    const rng = new Rng(8);
    for (let g = 0; g < 30; g++) {
      const r = duel((2 + (g % 3)) as PlayerCount);
      let now = T;
      for (let i = 0; i < 3000 && r.phase !== 'over'; i++) {
        now += rng.int(5000);
        tick(r, now);
        const seat = rng.int(r.seats.length);
        if (rng.int(25) === 0) disconnect(r, seat, now);
        else if (!r.seats[seat].online && rng.int(3)) hello(r, '', r.seats[seat].token, 'x', now, [], CLIENT);
        if (r.phase === 'playing' && r.seats[r.game!.turn].online) move(r, r.game!.turn, r.n, anyMove(r.game!), now);
      }
      expect(r.phase).toBe('over');
      expect(r.game!.hands!.filter((h) => !h.out)).toHaveLength(1);
    }
  });
});

describe('oyun sonu ve bütün oyun', () => {
  it('oyun biter, kurucu yenisini başlatır; görüntü çekirdek kaydı olarak geçerlidir', () => {
    const r = playing();
    let now = T;
    for (let i = 0; i < 5000 && r.phase === 'playing'; i++) {
      now += 1000;
      const { turn } = r.game!;
      expect(move(r, turn, r.n, anyMove(r.game!), now)).not.toBeNull();
      expect(parseState(JSON.stringify(view(r, turn, [], now).game))).not.toBeNull();
    }
    expect(r.phase).toBe('over');
    expect(again(r, 1, 9, now)).toBe(false);
    expect(again(r, 0, 9, now)).toBe(true);
    expect(r).toMatchObject({ phase: 'playing', n: 0 });
    expect(r.themeIndex).toBeGreaterThan(0);
  });
  it('arkadaşı çıkmışsa yeni oyun lobide bekler', () => {
    const r = playing();
    r.phase = 'over';
    leave(r, 1, T);
    again(r, 0, 9, T);
    expect(r).toMatchObject({ phase: 'lobby', game: null });
    expect(hello(r, 'Can', null, 'c', T)).toBe(1);
  });
  it('görüntüde başkasının anahtarı yer almaz', () => expect(JSON.stringify(view(playing(), 0, [], T))).not.toContain('token'));
});

describe('ileti denetimi', () => {
  it('geçerlileri okur', () => {
    expect(parseClient('{"t":"hello","name":"Ali","token":null}')).toEqual({ t: 'hello', name: 'Ali', token: null, v: 1 });
    expect(parseClient('{"t":"move","n":3,"move":{"t":"place","slot":1,"x":2,"y":3,"ek":1}}')).toEqual({ t: 'move', n: 3, move: { t: 'place', slot: 1, x: 2, y: 3 } });
  });
  it('bozukları reddeder', () => {
    for (const q of ['', 'null', '[]', '{', '{"t":"x"}', '{"t":"hello","name":1,"token":null}', '{"t":"move","n":0,"move":{"t":"timeout"}}',
      '{"t":"move","n":-1,"move":{"t":"joker"}}', '{"t":"move","n":0,"move":{"t":"place","slot":4,"x":0,"y":0}}', `{"t":"start","x":"${'a'.repeat(2000)}"}`, new ArrayBuffer(2)])
      expect(parseClient(q)).toBeNull();
  });
  it('seçenekler, numara ve ad', () => {
    expect(parseOptions({ turnLimit: 15, themeSeed: 5, themePick: null, ek: 1 })).toEqual({ turnLimit: 15, players: 2, themeSeed: 5, themePick: null, kind: 'kare', level: 'orta', mode: 'ortak', duration: 0 });
    expect(parseOptions({ turnLimit: 0, players: 5, themeSeed: 5, themePick: null })).toBeNull();
    for (const q of [null, {}, { turnLimit: 20, themeSeed: 5, themePick: null }, { turnLimit: 15, themeSeed: -1, themePick: null }, { turnLimit: 15, themeSeed: 1, themePick: '<b>' }])
      expect(parseOptions(q)).toBeNull();
    expect([isRoomCode('482915'), isRoomCode('082915'), isRoomCode('48291')]).toEqual([true, false, false]);
    expect(cleanName('  Ay‮şe \n Nur  Uzunisim ')).toBe('Ayşe Nur Uzu');
    expect([...cleanName('👩‍🚀'.repeat(20))].length).toBeLessThanOrEqual(12);
  });
});
