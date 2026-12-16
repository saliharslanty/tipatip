import { isBoardKind, isLevel, type BoardKind, type Cell, type GameState, type Level, type Move } from '../core/index.ts';

/** Hamle süresi (saniye); 0: süresiz. */
export type TurnLimit = 0 | 15 | 30;
export type PlayerCount = 2 | 3 | 4;
/**
 * ortak: takım, tek tahta, sırayla. rakip: herkes aynı anda kendi tahtasında, yüksek puan kazanır.
 * duello: tek tahtada sırayla yarış, koyamayan elenir.
 */
export type RoomMode = 'ortak' | 'rakip' | 'duello';
/** Rekabetçi oyunun süresi (saniye); 0: süresiz. */
export type Duration = 0 | 180 | 300 | 600;
export interface RoomOptions {
  turnLimit: TurnLimit;
  /** Odanın kaç kişilik kurulduğu; kurucu daha az kişiyle de başlatabilir. */
  players: PlayerCount;
  /** Temalar iki oyuncuda da aynı sırayla gelsin. */
  themeSeed: number;
  themePick: string | null;
  /** 0.3.0 sunucusu bu ikisini göndermez; o zaman tahta seçimi yoktur. */
  kind?: BoardKind;
  level?: Level;
  /** Yoksa ortaktır. */
  mode?: RoomMode;
  duration?: Duration;
}

/** Uygulamanın anladığı oda sürümü. 2: tahta ve zorluk seçimi, geri alma, çevirme, rekabetçi oyun. 0.3.0 ve öncesi göndermez. */
export const CLIENT = 2;

export type ClientMsg =
  | { t: 'hello'; name: string; token: string | null; v: number }
  | { t: 'start' }
  /** `n`: gönderenin gördüğü hamle sayısı; sunucununkiyle aynı değilse hamle reddedilir. */
  | { t: 'move'; n: number; move: Move }
  /** Arkadaşı dönmeyen oyuncu tek başına sürdürür. */
  | { t: 'solo' }
  /** Lobide kurucu temayı değiştirir; null: otomatik. */
  | { t: 'theme'; pick: string | null }
  /** Kurucu, oyun oynanmıyorken tahtayı ve zorluğu değiştirir. */
  | { t: 'board'; kind: BoardKind; level: Level }
  | { t: 'chat'; text: string }
  | { t: 'again' }
  | { t: 'leave' };

/** lobi: bekleniyor. ask: kopan dönmedi, kalan karar verecek. */
export type Phase = 'lobby' | 'playing' | 'ask' | 'over';
export interface PlayerView {
  name: string;
  online: boolean;
  /** Süresi içinde dönmedi ya da çıktı; sırası atlanır. */
  away: boolean;
  /** Kopan oyuncunun dönmesi için kalan süre (ms); bağlıysa 0. */
  graceMs: number;
  /** Uygulaması yeni tahtaları bilmiyor; o varken Kare ve orta oynanır. */
  old?: boolean;
  /** Rekabetçi oyunda bu oyuncunun tahtası; tür ve boyut izleyeninkiyle aynıdır. */
  rival?: { score: number; board: Cell[]; over: boolean };
}
export interface ChatItem { name: string; text: string; me: boolean }
export interface AppliedMove { move: Move; by: number }

/** Her değişiklikte odanın tam görüntüsü gönderilir; kaçan ileti sorun çıkarmaz. */
export interface RoomView {
  t: 'room';
  code: string;
  you: number;
  host: number;
  phase: Phase;
  options: RoomOptions;
  themeIndex: number;
  players: PlayerView[];
  /** Rekabetçide izleyenin kendi oyunu; `n` ve `moves` da onundur. */
  game: GameState | null;
  n: number;
  /** Sıradakinin, rekabetçide oyunun kalan süresi (ms); null: süre işlemiyor. */
  leftMs: number | null;
  /** Son görüntüden beri uygulanan hamleler; yalnız canlandırma için. */
  moves: AppliedMove[];
}

/** yok: oda yok. dolu, basladi: girilemez. isim: geçersiz ad. hiz: çok deneme. hamle: hamle kabul edilmedi. mesaj: çok sık yazıldı. */
export type ErrorCode = 'yok' | 'dolu' | 'basladi' | 'isim' | 'hiz' | 'hamle' | 'mesaj' | 'istek';
/** `all`: odaya girince gelen bütün geçmiş; yoksa yalnız yeni ileti. */
export type ServerMsg = RoomView | { t: 'chat'; all: boolean; items: ChatItem[] } | { t: 'joined'; token: string } | { t: 'error'; code: ErrorCode };

export const MAX_NAME = 12;
export const MAX_CHAT = 120;
export const MAX_MESSAGE = 1024;
/** Aynı koltuk başka bir pencerede açılınca eski bağlantı bu kodla kapanır. */
export const CLOSE_REPLACED = 4001;
export const CLOSE_REFUSED = 4002;

/** Görünmeyen ve satır bozan karakterleri atar, boşlukları tekler. */
const clean = (s: string, max: number): string =>
  [...s.normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cs}\p{Cn}\p{Co}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, '').trim()].slice(0, max).join('').trim();
export const cleanName = (s: string): string => clean(s.replace(/\p{Cf}/gu, ''), MAX_NAME);
/** Addan farkı: birleşik emojiler bozulmasın diye onların bağlayıcısı kalır. */
export const cleanChat = (s: string): string => clean(s, MAX_CHAT);

export const isRoomCode = (s: string): boolean => /^[1-9]\d{5}$/.test(s);

const isPick = (v: unknown): v is string | null => v === null || (typeof v === 'string' && /^[a-z0-9-]{1,32}$/.test(v));
const isInt = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

function parseMove(m: unknown): Move | null {
  if (typeof m !== 'object' || m === null) return null;
  const { t, slot, x, y, shape } = m as Record<string, unknown>;
  if (t === 'joker' || t === 'giveUp' || t === 'undo') return { t };
  if (t === 'rotate') return isInt(slot, 3) && typeof shape === 'string' && shape.length < 20 ? { t, slot: slot as 0 | 1 | 2 | 3, shape } : null;
  // 'timeout' ve 'quit' yalnız sunucuda üretilir.
  return t === 'place' && isInt(slot, 3) && isInt(x, 10) && isInt(y, 10) ? { t, slot: slot as 0 | 1 | 2 | 3, x, y } : null;
}

export function parseClient(raw: unknown): ClientMsg | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null;
  try {
    const m = JSON.parse(raw) as Record<string, unknown> | null;
    switch (m?.t) {
      case 'hello': return typeof m.name === 'string' && (m.token === null || typeof m.token === 'string') ? { t: 'hello', name: m.name, token: m.token, v: isInt(m.v, 1e6) ? m.v : 1 } : null;
      case 'move': {
        const move = parseMove(m.move);
        return move && isInt(m.n, 1e9) ? { t: 'move', n: m.n, move } : null;
      }
      case 'theme': return isPick(m.pick) ? { t: 'theme', pick: m.pick } : null;
      case 'board': return isBoardKind(m.kind) && isLevel(m.level) ? { t: 'board', kind: m.kind, level: m.level } : null;
      case 'chat': return typeof m.text === 'string' ? { t: 'chat', text: m.text } : null;
      case 'start': case 'solo': case 'again': case 'leave': return { t: m.t };
      default: return null;
    }
  } catch {
    return null;
  }
}

export function parseOptions(raw: unknown): RoomOptions | null {
  if (typeof raw !== 'object' || raw === null) return null;
  // 0.2.0 ve öncesi kişi sayısı göndermez.
  const { turnLimit, themeSeed, themePick, players = 2, kind = 'kare', level = 'orta', mode = 'ortak', duration = 0 } = raw as Record<string, unknown>;
  if (players !== 2 && players !== 3 && players !== 4) return null;
  if (turnLimit !== 0 && turnLimit !== 15 && turnLimit !== 30) return null;
  if (!isInt(themeSeed, 0xffffffff)) return null;
  if (!isPick(themePick) || !isBoardKind(kind) || !isLevel(level)) return null;
  if (mode !== 'ortak' && mode !== 'rakip' && mode !== 'duello') return null;
  if (duration !== 0 && duration !== 180 && duration !== 300 && duration !== 600) return null;
  return { turnLimit, players, themeSeed, themePick, kind, level, mode, duration };
}
