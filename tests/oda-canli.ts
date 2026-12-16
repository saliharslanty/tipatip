/** Gerçek oda sunucusunu dener: önce `npm run oda`, sonra `node tests/oda-canli.ts` (yayındaki için ODA=https://... ile). Yaklaşık 45 sn sürer. */
import assert from 'node:assert/strict';
import { getShapeCells, previewMove, type GameState, type Move, type Slot } from '../src/core/index.ts';
import { CLIENT, type ClientMsg, type RoomView, type ServerMsg } from '../src/net/protocol.ts';

const BASE = process.env.ODA ?? 'http://localhost:8787';
const headers = { Origin: process.env.ODA ? 'https://localhost' : 'http://localhost:5199' };
/** İnternet üzerinden yanıt daha geç gelir. */
const slow = process.env.ODA ? 6 : 1;
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const options = { turnLimit: 15, themeSeed: 1, themePick: null };
const create = (body: unknown = options, h: Record<string, string> = headers) => fetch(`${BASE}/oda`, { method: 'POST', headers: h, body: JSON.stringify(body) });

class Player {
  ws: WebSocket; view: RoomView | null = null; token: string | null = null; errors: string[] = []; closed = 0;
  constructor(code: string, name: string, token: string | null = null) {
    this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/oda/${code}`, { headers } as unknown as string[]);
    this.ws.onopen = () => { this.send({ t: 'hello', name, token, v: CLIENT }); setInterval(() => { if (!this.closed) this.ws.send('ping'); }, 5000); };
    this.ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      const m = JSON.parse(String(e.data)) as ServerMsg;
      if (m.t === 'room') this.view = m; else if (m.t === 'joined') this.token = m.token; else if (m.t === 'error') this.errors.push(m.code);
    };
    this.ws.onclose = (e) => { this.closed = e.code; };
  }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }
  async until(what: string, f: (v: RoomView) => boolean, ms = 3000 * slow) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) if (this.view && f(this.view)) return this.view;
    assert.fail(`beklenen olmadı: ${what} ${JSON.stringify({ ...this.view, game: undefined })} ${this.errors}`);
  }
}
/** Dolu komşusu en çok olan yere koyar; ilk boş yere koyan oyuncu deneme bitmeden tıkanabiliyordu. */
const anyMove = (g: GameState): Move => {
  let best = -1;
  let move: Move = { t: 'joker' };
  for (const slot of [0, 1, 2, 3] as Slot[]) for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) {
    const p = previewMove(g, slot, x, y);
    if (!p.valid) continue;
    const near = getShapeCells(g.tray[slot]!.shape).reduce((n, c) => n + [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .filter(([dx, dy]) => g.board[(y + c.y + dy) * g.size + x + c.x + dx] !== 0).length, 0);
    if (p.lines * 20 + near > best) { best = p.lines * 20 + near; move = { t: 'place', slot, x, y }; }
  }
  return move;
};
const ok = (s: string) => console.log('tamam:', s);

assert.equal((await create(options, {})).status, 403);
assert.equal((await create(options, { Origin: 'https://kotu.example' })).status, 403);
assert.equal((await create({ turnLimit: 1 })).status, 400);
ok('yabancı adres ve bozuk istek reddedildi');

const { code } = await (await create()).json() as { code: string };
const none = new Player('999999' === code ? '999998' : '999999', 'Yok');
await sleep(500 * slow);
assert.deepEqual(none.errors, ['yok']);
ok('olmayan oda');

const a = new Player(code, 'Ali');
await a.until('lobi', (v) => v.players.length === 1);
const b = new Player(code, 'Veli');
await a.until('iki kişi', (v) => v.players.length === 2);
const c = new Player(code, 'Can');
await sleep(400 * slow);
assert.deepEqual(c.errors, ['dolu']);
b.send({ t: 'start' });
await sleep(200 * slow);
assert.equal(a.view!.phase, 'lobby');
b.send({ t: 'board', kind: 'elmas', level: 'orta' });
a.send({ t: 'board', kind: 'kovan', level: 'kolay' });
a.send({ t: 'start' });
await Promise.all([a, b].map((p) => p.until('başladı', (v) => v.phase === 'playing')));
assert.deepEqual([b.view!.game!.kind, b.view!.game!.level], ['kovan', 'kolay']);
ok('lobi, dolu oda, tahtayı yalnız kurucu seçer ve oyunu başlatır');

const started = performance.now();
for (let i = 0; i < 20; i++) {
  const p = a.view!.game!.turn === 0 ? a : b;
  p.send({ t: 'move', n: p.view!.n, move: anyMove(p.view!.game!) });
  await Promise.all([a, b].map((q) => q.until(`hamle ${i + 1}`, (v) => v.n === i + 1)));
  assert.deepEqual(a.view!.game, b.view!.game);
}
ok(`20 hamle, iki tarafta aynı durum (hamle başına ${((performance.now() - started) / 20).toFixed(0)} ms)`);

const waiting = a.view!.game!.turn === 0 ? b : a;
waiting.send({ t: 'move', n: 20, move: anyMove(a.view!.game!) });
await sleep(200 * slow);
assert.deepEqual([waiting.errors.at(-1), a.view!.n], ['hamle', 20]);
ok('sırası olmayan oynayamaz');

const flood = new Player(code, 'Sel');
await sleep(200 * slow);
assert.deepEqual(flood.errors, ['basladi']);

b.ws.close();
await a.until('kopma görünür', (v) => !v.players[1].online && v.players[1].graceMs > 15_000);
const b2 = new Player(code, 'x', b.token);
await a.until('geri döndü', (v) => v.players[1].online);
assert.equal((await b2.until('aynı koltuk', () => true)).you, 1);
const b3 = new Player(code, 'x', b.token);
await sleep(500 * slow);
assert.deepEqual([b2.closed, a.view!.players[1].online], [4001, true]);
ok('kopan yerine döndü; ikinci pencere eskisini kapattı');

if (a.view!.game!.turn === 1) { b3.send({ t: 'move', n: a.view!.n, move: anyMove(a.view!.game!) }); await a.until('sıra Ali', (v) => v.game!.turn === 0); }
await a.until('süre doldu, sıra geçti', (v) => v.game!.turn === 1, 17_000);
ok('süre dolunca sıra geçti');
b3.ws.close();
await a.until('soruldu', (v) => v.phase === 'ask', 23_000);
a.send({ t: 'solo' });
await a.until('tek başına', (v) => v.phase === 'playing' && v.game!.turn === 0);
const n = a.view!.n;
a.send({ t: 'move', n, move: anyMove(a.view!.game!) });
await a.until('sıra yine Ali', (v) => v.n === n + 2 && v.game!.turn === 0);
ok('20 sn sonra soruldu, tek başına sürdü');
a.send({ t: 'leave' });
await sleep(300 * slow);
assert.equal(a.closed, 1000);

const { code: race } = await (await create({ ...options, mode: 'rakip', duration: 180, kind: 'halka' })).json() as { code: string };
const x = new Player(race, 'Ali');
await x.until('lobi', (v) => v.players.length === 1);
const y = new Player(race, 'Veli');
await x.until('iki kişi', (v) => v.players.length === 2);
x.send({ t: 'start' });
await Promise.all([x, y].map((p) => p.until('yarış başladı', (v) => v.phase === 'playing' && v.options.mode === 'rakip')));
assert.deepEqual(x.view!.game, y.view!.game);
for (let i = 0; i < 5; i++) {
  for (const p of [x, y]) p.send({ t: 'move', n: i, move: anyMove(p.view!.game!) });
  await Promise.all([x, y].map((p) => p.until(`yarış hamlesi ${i + 1}`, (v) => v.n === i + 1)));
}
y.send({ t: 'move', n: 5, move: { t: 'undo' } });
await y.until('geri aldı', (v) => v.n === 6 && v.game!.moveCount === 4);
await x.until('rakibi gördü', (v) => v.players[1].rival!.score === y.view!.game!.score && v.n === 5);
assert.ok(x.view!.leftMs! > 150_000);
y.send({ t: 'leave' });
await x.until('rakip çıktı, oyun bitti', (v) => v.phase === 'over' && v.game!.over);
ok('rekabetçi: ayrı tahtalar, aynı anda oynama, geri alma, bitiş');

const { code: sos } = await (await create({ ...options, mode: 'duello', turnLimit: 0 })).json() as { code: string };
const p1 = new Player(sos, 'Ali');
await p1.until('lobi', (v) => v.players.length === 1);
const p2 = new Player(sos, 'Veli');
await p1.until('iki kişi', (v) => v.players.length === 2);
p1.send({ t: 'start' });
await Promise.all([p1, p2].map((p) => p.until('yarış başladı', (v) => v.phase === 'playing' && v.options.mode === 'duello')));
for (let i = 0; i < 12; i++) {
  const p = p1.view!.game!.turn === 0 ? p1 : p2;
  p.send({ t: 'move', n: i, move: anyMove(p.view!.game!) });
  await Promise.all([p1, p2].map((q) => q.until(`yarış hamlesi ${i + 1}`, (v) => v.n === i + 1)));
  assert.deepEqual(p1.view!.game, p2.view!.game);
}
p2.send({ t: 'leave' });
await p1.until('kalan kazandı', (v) => v.phase === 'over' && !v.game!.hands![0].out);
ok('aynı tahtada yarış: sıra, ayrı eller, çıkan elenir');

let refused = 0;
for (let i = 0; i < 60 && !refused; i++) if ((await create()).status === 429) refused = i;
assert.ok(refused);
ok('çok deneme sınırlandı');
process.exit(0);
