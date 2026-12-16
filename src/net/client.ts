import { CLIENT, CLOSE_REFUSED, CLOSE_REPLACED, type ClientMsg, type ErrorCode, type RoomOptions, type RoomView, type ServerMsg, type ChatItem } from './protocol.ts';

/** Oda sunucusunun adresi; boşsa online kapalıdır (yayınlanmış bir sunucu yokken APK böyle derlenir). */
const SERVER = (import.meta.env.VITE_ODA_URL ?? (import.meta.env.DEV ? `http://${location.hostname}:8787` : '')).replace(/\/$/, '');
export const onlineReady = SERVER !== '';

/** baglanti: sunucuya ulaşılamadı. pencere: oda başka pencerede açıldı. */
export type RoomError = ErrorCode | 'baglanti' | 'pencere';

const PING_MS = 10_000;
const PONG_MS = 3000;
const RETRY_MS = [300, 1000, 2000, 4000, 8000];
/** Sunucu "çok deneme" dediyse. */
const SLOW_MS = 15_000;

/** Oda numarası ya da hata. */
export async function createRoom(options: RoomOptions): Promise<{ code: string } | { error: RoomError }> {
  try {
    const r = await fetch(`${SERVER}/oda`, { method: 'POST', body: JSON.stringify(options), signal: AbortSignal.timeout(8000) });
    return (await r.json()) as { code: string } | { error: RoomError };
  } catch {
    return { error: 'baglanti' };
  }
}

export interface RoomHandlers {
  view: (v: RoomView) => void;
  joined: (token: string) => void;
  error: (code: RoomError) => void;
  /** `all`: bütün geçmiş; yoksa yalnız yeni ileti. */
  chat: (items: ChatItem[], all: boolean) => void;
  link: (up: boolean) => void;
}
export interface Connection {
  /** false: bağlantı yok, ileti gönderilmedi. */
  send: (m: ClientMsg) => boolean;
  /** Uygulama yeniden görünür olunca beklemeden denetler. */
  wake: () => void;
  close: () => void;
}

/** Odaya bağlanır; kopunca `close` çağrılana kadar kendisi yeniden bağlanır. */
export function connect(code: string, name: string, token: string | null, on: RoomHandlers): Connection {
  let ws: WebSocket | null = null;
  let up = false;
  let stopped = false;
  let tries = 0;
  let retry = 0;
  let waitingPong = false;
  let pongTimer = 0;

  const setUp = (v: boolean): void => { if (v !== up) { up = v; on.link(v); } };

  function drop(wait = RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]): void {
    const old = ws;
    ws = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.close();
    }
    setUp(false);
    clearTimeout(retry);
    clearTimeout(pongTimer);
    if (!stopped) retry = window.setTimeout(open, wait);
  }

  function stop(): void {
    stopped = true;
    clearInterval(pinger);
    drop();
  }

  function open(): void {
    clearTimeout(retry);
    waitingPong = false;
    // İnternet yokken boşuna denenmez; gelince `wake` hemen dener.
    if (!navigator.onLine) return void (retry = window.setTimeout(open, SLOW_MS));
    const s = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/oda/${code}`);
    ws = s;
    s.onopen = () => s.send(JSON.stringify({ t: 'hello', name, token, v: CLIENT } satisfies ClientMsg));
    s.onmessage = (e) => {
      waitingPong = false;
      clearTimeout(pongTimer);
      if (e.data === 'pong') return;
      const m = JSON.parse(String(e.data)) as ServerMsg;
      if (m.t === 'joined') {
        token = m.token;
        tries = 0;
        on.joined(m.token);
        setUp(true);
      } else if (m.t === 'room') on.view(m);
      else if (m.t === 'chat') on.chat(m.items, m.all);
      else if (m.code === 'hamle' || m.code === 'mesaj') on.error(m.code);
      // Koltuğu olan oyuncu vazgeçmez, yavaşlar.
      else if (m.code === 'hiz' && token) drop(SLOW_MS);
      else {
        stop();
        on.error(m.code);
      }
    };
    s.onclose = (e) => {
      if (e.code === CLOSE_REPLACED || e.code === CLOSE_REFUSED) {
        stop();
        on.error(e.code === CLOSE_REPLACED ? 'pencere' : 'istek');
      } else drop();
    };
  }

  function ping(): void {
    if (ws?.readyState !== WebSocket.OPEN || waitingPong) return;
    waitingPong = true;
    ws.send('ping');
    // Yanıt gelmezse bağlantı ölü; telefon ağ değiştirince kapanma haberi gelmeyebilir.
    pongTimer = window.setTimeout(() => { if (waitingPong) drop(); }, PONG_MS);
  }
  const pinger = window.setInterval(ping, PING_MS);
  open();

  return {
    send: (m) => {
      if (!up || ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(m));
      return true;
    },
    wake: () => {
      if (stopped) return;
      if (up) ping();
      else { tries = 0; drop(0); }
    },
    close: stop,
  };
}
