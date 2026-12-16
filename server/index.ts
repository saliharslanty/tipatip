import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE_REFUSED, CLOSE_REPLACED, isRoomCode, parseClient, parseOptions, type AppliedMove, type ErrorCode, type RoomOptions, type ServerMsg,
} from '../src/net/protocol.ts';
import * as room from '../src/net/room.ts';

export interface Env {
  ODA: DurableObjectNamespace<Oda>;
  /** Oda kurma ve numara deneme sınırı. */
  SINIR: RateLimit;
  /** Oyunun yayınlandığı adres; boşken yalnız yerel adresler kabul edilir. */
  SITE?: string;
}

/** Sessizce kopan telefonu fark etmek için; hamle süresi işlerken gerekmez. */
const CHECK_MS = 45_000;
/** İstemci 10 sn'de bir "ping" yollar; bu kadar susan bağlantı kopmuş sayılır. */
const SILENT_MS = 25_000;
/** Lobide numarayı göndermeye giden telefonun işaretleri durur; hemen koparılmaz. */
const LOBBY_SILENT_MS = room.ROOM.lobbyGraceMs;

/** Bir bağlantı 10 sn'de en çok bu kadar ileti yollayabilir. */
const BURST = 30;

const random32 = (): number => crypto.getRandomValues(new Uint32Array(1))[0];
const send = (ws: WebSocket, m: ServerMsg): void => { try { ws.send(JSON.stringify(m)); } catch { /* kapanmış bağlantı */ } };

interface Attachment { token: string; since: number }

export class Oda extends DurableObject<Env> {
  private room: room.RoomState | null;
  private chat: room.ChatEntry[];
  private traffic = new WeakMap<WebSocket, { from: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.room = ctx.storage.kv.get<room.RoomState>('oda') ?? null;
    this.chat = ctx.storage.kv.get<room.ChatEntry[]>('sohbet') ?? [];
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** false: bu numara kullanılıyor. */
  async open(code: string, options: RoomOptions): Promise<boolean> {
    if (this.room) return false;
    this.room = room.createRoom(code, options, Date.now());
    await this.commit([]);
    return true;
  }

  override fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const m = parseClient(raw);
    if (!m) return this.refuse(ws, 'istek');
    const r = this.room;
    if (!r) return this.refuse(ws, 'yok');
    const now = Date.now();
    if (this.tooFast(ws, now)) return this.refuse(ws, 'hiz');
    let changed = this.dropGhosts(r, now);
    const moves: AppliedMove[] = [];
    // Gecikmiş alarm varsa önce o işlenir; süresi dolmuş hamle kabul edilmez.
    if (now >= room.nextTick(r)) {
      moves.push(...room.tick(r, now));
      changed = true;
    }

    const at = ws.deserializeAttachment() as Attachment | null;
    if (at && now - at.since > 5000) ws.serializeAttachment({ ...at, since: now } satisfies Attachment);
    if (m.t === 'hello') {
      if (at) return;
      const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const seat = room.hello(r, m.name, m.token, fresh, now, moves, m.v);
      if (typeof seat === 'string') {
        if (changed) await this.commit(moves);
        return this.refuse(ws, seat);
      }
      const { token } = r.seats[seat];
      for (const old of this.socketsOf(token)) old.close(CLOSE_REPLACED, 'baska pencere');
      ws.serializeAttachment({ token, since: now } satisfies Attachment);
      send(ws, { t: 'joined', token });
      send(ws, { t: 'chat', all: true, items: room.chatView(this.chat, token) });
      return this.commit(moves);
    }

    const seat = at ? room.seatOf(r, at.token) : -1;
    if (seat < 0) return this.refuse(ws, 'istek');
    if (m.t === 'move') {
      const done = room.move(r, seat, m.n, m.move, now);
      moves.push(...(done ?? []));
      if (done) changed = true;
      else {
        // Hamlesi reddedilen oyuncu kendi ekranını sunucununkiyle eşitler.
        send(ws, { t: 'error', code: 'hamle' });
        if (!changed) send(ws, room.view(r, seat, [], now));
      }
    } else if (m.t === 'chat') {
      // Sohbet yalnız odada beklerken var; oyun ekranında yok.
      const said = r.phase !== 'lobby' ? null : room.say(this.chat, r.seats[seat], m.text, now);
      if (said === 'mesaj') send(ws, { t: 'error', code: 'mesaj' });
      else if (said) {
        this.ctx.storage.kv.put('sohbet', this.chat);
        for (const s of r.seats) for (const w of this.socketsOf(s.token)) send(w, { t: 'chat', all: false, items: room.chatView([said], s.token) });
      }
    } else if (m.t === 'theme') changed = room.pickTheme(r, seat, m.pick) || changed;
    else if (m.t === 'board') changed = room.pickBoard(r, seat, m.kind, m.level) || changed;
    else if (m.t === 'start') changed = room.start(r, seat, random32(), now) || changed;
    else if (m.t === 'again') changed = room.again(r, seat, random32(), now) || changed;
    else if (m.t === 'solo') {
      const done = room.solo(r, seat, now);
      moves.push(...(done ?? []));
      changed ||= !!done;
    } else {
      moves.push(...room.leave(r, seat, now));
      changed = true;
      ws.serializeAttachment(null);
      ws.close(1000, 'cikti');
    }
    if (changed) await this.commit(moves);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> { await this.gone(ws); }
  override async webSocketError(ws: WebSocket): Promise<void> { await this.gone(ws); }

  override async alarm(): Promise<void> {
    const r = this.room;
    if (!r) return;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const at = ws.deserializeAttachment() as Attachment | null;
      const seen = Math.max(at?.since ?? 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (at && now - seen > (r.phase === 'lobby' ? LOBBY_SILENT_MS : SILENT_MS)) {
        ws.serializeAttachment(null);
        ws.close(1001, 'sessiz');
        room.disconnect(r, room.seatOf(r, at.token), now);
      }
    }
    this.dropGhosts(r, now);
    const moves = room.tick(r, now);
    if (now < room.expiresAt(r)) return this.commit(moves);
    this.room = null;
    this.chat = [];
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) this.refuse(ws, 'yok');
  }

  private socketsOf(token: string): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN && (w.deserializeAttachment() as Attachment | null)?.token === token);
  }

  /** Sunucu yeniden başladıysa kapanma haberi gelmemiştir; bağlantısı olmayan koltuk kopmuş sayılır. */
  private dropGhosts(r: room.RoomState, now: number): boolean {
    const ghosts = r.seats.filter((s) => s.online && !this.socketsOf(s.token).length);
    for (const s of ghosts) room.disconnect(r, r.seats.indexOf(s), now);
    return ghosts.length > 0;
  }

  private tooFast(ws: WebSocket, now: number): boolean {
    const t = this.traffic.get(ws);
    if (!t || now - t.from > 10_000) {
      this.traffic.set(ws, { from: now, count: 1 });
      return false;
    }
    return ++t.count > BURST;
  }

  private async gone(ws: WebSocket): Promise<void> {
    const at = ws.deserializeAttachment() as Attachment | null;
    const r = this.room;
    // Oyuncu başka bağlantıdan geri girdiyse eskisinin kapanması onu koparmaz.
    if (!at || !r || this.socketsOf(at.token).some((w) => w !== ws)) return;
    const seat = room.seatOf(r, at.token);
    if (seat < 0 || !r.seats[seat].online) return;
    room.disconnect(r, seat, Date.now());
    await this.commit([]);
  }

  private refuse(ws: WebSocket, code: ErrorCode): void {
    send(ws, { t: 'error', code });
    ws.close(CLOSE_REFUSED, code);
  }

  /** Kaydeder, alarmı kurar ve herkese yeni görüntüyü yollar. */
  private async commit(moves: AppliedMove[]): Promise<void> {
    const r = this.room!;
    const now = Date.now();
    this.ctx.storage.kv.put('oda', r);
    const online = r.seats.some((s) => s.online);
    // Rekabetçinin dakikalarca süren sayacı kopanı fark etmeye yetmez.
    const check = online && (!r.deadline || !r.game) ? now + CHECK_MS : Infinity;
    const at = Math.min(room.nextTick(r), check);
    if (at === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | null;
      const seat = a ? room.seatOf(r, a.token) : -1;
      if (seat >= 0) send(ws, room.view(r, seat, moves, now));
    }
  }
}

/** Ev ağındaki telefonla deneme için özel ağ adresleri de kabul edilir (yalnız SITE boşken). */
const LOCAL = /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/;

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  // Telefondaki uygulamanın (APK) adresi.
  if (origin === 'https://localhost') return origin;
  if (env.SITE) return origin === env.SITE ? origin : null;
  try { return LOCAL.test(new URL(origin).hostname) ? origin : null; } catch { return null; }
}

/** Reddedilen WebSocket'in nedeni tarayıcıdan okunamaz; bu yüzden bağlantı açılıp neden yazılır. */
function refusedSocket(code: ErrorCode): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  send(server, { t: 'error', code });
  server.close(CLOSE_REFUSED, code);
  return new Response(null, { status: 101, webSocket: client });
}

export default {
  async fetch(request, env): Promise<Response> {
    const origin = allowedOrigin(request, env);
    if (!origin) return new Response(null, { status: 403 });
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const { pathname } = new URL(request.url);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'yerel';
    if (request.method === 'POST' && pathname === '/oda') {
      if (!(await env.SINIR.limit({ key: `kur:${ip}` })).success) return Response.json({ error: 'hiz' }, { status: 429, headers });
      const text = await request.text();
      let options: RoomOptions | null = null;
      try { options = text.length <= 1024 ? parseOptions(JSON.parse(text)) : null; } catch { /* aşağıda reddedilir */ }
      if (!options) return Response.json({ error: 'istek' }, { status: 400, headers });
      for (let i = 0; i < 5; i++) {
        const code = String(100_000 + (random32() % 900_000));
        if (await env.ODA.getByName(code).open(code, options)) return Response.json({ code }, { headers });
      }
      return Response.json({ error: 'istek' }, { status: 503, headers });
    }

    const code = /^\/oda\/(\d+)$/.exec(pathname)?.[1] ?? '';
    if (request.headers.get('Upgrade') === 'websocket' && isRoomCode(code)) {
      if (!(await env.SINIR.limit({ key: `gir:${ip}` })).success) return refusedSocket('hiz');
      return env.ODA.getByName(code).fetch(request);
    }
    return new Response(null, { status: 404, headers });
  },
} satisfies ExportedHandler<Env>;
