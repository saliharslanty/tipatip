import { applyMove, canUndo, newGame, type BoardKind, type GameState, type Level, type Move } from '../core/index.ts';
import { CLIENT, cleanChat, cleanName, type AppliedMove, type ChatItem, type ErrorCode, type Phase, type RoomMode, type RoomOptions, type RoomView } from './protocol.ts';

/**
 * Odanın bütün kuralları. Saat ve rastgelelik dışarıdan gelir, sunucuyu bilmez; bu yüzden testte aynen çalışır.
 * İşlevler odayı yerinde değiştirir ve uygulanan hamleleri döndürür.
 */
export const ROOM = {
  graceMs: 20_000,
  /** Kurucu numarayı göndermek için uygulamadan çıkabilir; lobide koltuk daha uzun tutulur. */
  lobbyGraceMs: 5 * 60_000,
  /** Joker ya da çevirme kullananın en az bu kadar süresi kalır. */
  jokerMs: 10_000,
  /** Oyuncu başına bu kadar süre üst üste boşa geçerse sayaç ilk hamleye kadar durur. */
  idleRounds: 2,
  /** Kimse bağlı değilse oda bu kadar sonra silinir. */
  emptyMs: 30 * 60_000,
  /** Kurulan odaya kurucusu hiç bağlanmadıysa. */
  unusedMs: 60_000,
  chatKeep: 30,
  /** 10 sn'de en çok bu kadar ileti. */
  chatBurst: 5,
} as const;

export interface Seat { name: string; token: string; online: boolean; offAt: number; away: boolean; /** Uygulamasının sürümü; 0.3.0 odasında yazmaz. */ v?: number; /** Rekabetçide kendi oyunu ve hamle sayısı. */ game?: GameState; n?: number }
export interface RoomState {
  code: string;
  options: RoomOptions;
  phase: Phase;
  seats: Seat[];
  /** Ortak oyun; rekabetçide null, herkesin oyunu koltuğundadır. */
  game: GameState | null;
  n: number;
  /** Sıradakinin, rekabetçide oyunun süresinin dolacağı an; 0: süre işlemiyor. */
  deadline: number;
  idle: number;
  themeIndex: number;
  createdAt: number;
}

export interface ChatEntry { token: string; name: string; text: string; at: number }

export const createRoom = (code: string, options: RoomOptions, now: number): RoomState =>
  ({ code, options, phase: 'lobby', seats: [], game: null, n: 0, deadline: 0, idle: 0, themeIndex: 0, createdAt: now });

/** 0.2.0 ile kurulmuş odada kişi sayısı yazmaz. */
export const capacity = (r: RoomState): number => r.options.players ?? 2;

const isOld = (s: Seat): boolean => (s.v ?? 1) < CLIENT;

/** Oynanacak oyun. Odada eski uygulama varsa herkes için ortak, Kare ve orta; kurucunun seçimi saklanır. */
export const setupOf = (r: RoomState): { kind: BoardKind; level: Level; mode: RoomMode } =>
  r.seats.some(isOld) ? { kind: 'kare', level: 'orta', mode: 'ortak' } : { kind: r.options.kind ?? 'kare', level: r.options.level ?? 'orta', mode: r.options.mode ?? 'ortak' };

/** Başlamış oyun rekabetçi mi. */
const isRival = (r: RoomState): boolean => r.phase !== 'lobby' && !r.game;

export const seatOf = (r: RoomState, token: string): number => r.seats.findIndex((s) => s.token === token);

/** Yetki ilk bağlı oyuncudadır; kurucu dönünce yetki ona geri geçer. */
export const hostOf = (r: RoomState): number => Math.max(0, r.seats.findIndex((s) => s.online));

const restartClock = (r: RoomState, now: number): void => { r.deadline = r.options.turnLimit ? now + r.options.turnLimit * 1000 : 0; };

function apply(r: RoomState, move: Move, by: number, out: AppliedMove[]): void {
  r.game = applyMove(r.game!, move).state;
  r.n++;
  out.push({ move, by });
  if (r.game.over) {
    r.phase = 'over';
    r.deadline = 0;
  }
}

/** Tek tahtada yarış mı. */
const isDuel = (r: RoomState): boolean => !!r.game?.hands;

function finishRival(r: RoomState): void {
  r.phase = 'over';
  r.deadline = 0;
  for (const s of r.seats) s.game = { ...s.game!, over: true };
}

/**
 * Rekabetçi oyun, oynayabilen kalmayınca ya da rakipler oyununu yarıda bırakınca biter.
 * Parçaları sığmayıp bitiren oyuncu odadan çıksa da yarışta sayılır; öbürü onu geçmeye çalışabilir.
 */
function settleRival(r: RoomState): void {
  if (r.phase !== 'playing') return;
  const racing = r.seats.filter((s) => !s.away || s.game!.over).length;
  if (racing < 2 || r.seats.every((s) => s.away || s.game!.over)) finishRival(r);
}

/** Sırası gelen ama odada olmayan oyuncular atlanır. */
function skipAway(r: RoomState, out: AppliedMove[]): void {
  if (r.seats.every((s) => s.away)) return;
  while (r.phase === 'playing' && r.seats[r.game!.turn].away) apply(r, { t: 'timeout' }, r.game!.turn, out);
}

/** Dönmeyen oyuncudan sonra oyunun nasıl süreceğine karar verir. */
function afterAway(r: RoomState, now: number, out: AppliedMove[]): void {
  if (isRival(r)) return settleRival(r);
  if (r.phase !== 'playing') return;
  if (isDuel(r)) {
    // Yarışta dönmeyen atlanmaz, elenir.
    const { turn } = r.game!;
    r.seats.forEach((s, player) => {
      if (s.away && r.phase === 'playing' && !r.game!.hands![player].out) apply(r, { t: 'quit', player }, player, out);
    });
    if (r.phase === 'playing' && r.game!.turn !== turn) restartClock(r, now);
    return;
  }
  const left = r.seats.filter((s) => !s.away).length;
  if (left < 2) {
    r.deadline = 0;
    if (left === 1) r.phase = 'ask';
    return;
  }
  const { turn } = r.game!;
  skipAway(r, out);
  if (r.phase === 'playing' && r.game!.turn !== turn) restartClock(r, now);
}

/** Odaya girer ya da anahtarıyla yerine döner; hata yoksa koltuk numarası. */
export function hello(r: RoomState, name: string, token: string | null, freshToken: string, now: number, out: AppliedMove[] = [], v = 1): number | ErrorCode {
  const back = token ? seatOf(r, token) : -1;
  if (back >= 0) {
    const s = r.seats[back];
    // Süresinde dönmeyen geri geldiyse: karşısında oyuncu varsa oyun sürer, o da yoksa kendisine sorulur.
    const wasAway = s.away;
    if (wasAway) r.idle = 0;
    Object.assign(s, { online: true, away: false, offAt: 0, v });
    if (isRival(r) || isDuel(r)) return back;
    if (wasAway && (r.phase === 'ask' || r.phase === 'playing')) r.phase = r.seats.filter((q) => !q.away).length < 2 ? 'ask' : 'playing';
    // Sıra hâlâ yok olan birindeyse ona takılıp kalmasın.
    const before = out.length;
    skipAway(r, out);
    if (r.phase === 'playing' && (out.length > before || (!r.deadline && r.idle === 0))) restartClock(r, now);
    return back;
  }
  if (r.phase !== 'lobby') return 'basladi';
  const clean = cleanName(name);
  if (!clean) return 'isim';
  // Anahtarını yitiren oyuncu lobide kendi adıyla yerini geri alır; yoksa oda 5 dk dolu kalırdı.
  const lost = r.seats.findIndex((s) => !s.online && s.name === clean);
  if (lost >= 0) {
    Object.assign(r.seats[lost], { token: freshToken, online: true, offAt: 0, v });
    return lost;
  }
  if (r.seats.length >= capacity(r)) return 'dolu';
  // Aynı adlı iki oyuncu ekranda ayırt edilebilsin.
  let unique = clean;
  for (let i = 2; r.seats.some((s) => s.name === unique); i++) unique = `${[...clean].slice(0, 10).join('').trim()} ${i}`;
  r.seats.push({ name: unique, token: freshToken, online: true, offAt: 0, away: false, v });
  return r.seats.length - 1;
}

export function disconnect(r: RoomState, seat: number, now: number): void {
  const s = r.seats[seat];
  if (s?.online) Object.assign(s, { online: false, offAt: now });
}

export function leave(r: RoomState, seat: number, now: number): AppliedMove[] {
  const out: AppliedMove[] = [];
  if (r.phase === 'lobby') r.seats.splice(seat, 1);
  else {
    Object.assign(r.seats[seat], { online: false, offAt: now, away: true });
    afterAway(r, now, out);
  }
  return out;
}

function begin(r: RoomState, seed: number, now: number): void {
  const players = r.seats.length;
  const { mode, ...board } = setupOf(r);
  r.phase = 'playing';
  r.n = 0;
  r.idle = 0;
  if (mode === 'rakip') {
    // Aynı tohum: herkes aynı ilk parçalarla başlar.
    for (const s of r.seats) Object.assign(s, { game: newGame({ seed, ...board, bonus: true, colorPoints: true }), n: 0 });
    r.game = null;
    r.deadline = r.options.duration ? now + r.options.duration * 1000 : 0;
    return;
  }
  for (const s of r.seats) delete s.game;
  const duel = mode === 'duello';
  r.game = newGame({ seed, players, ...board, size: players > 2 && !duel ? 10 : 8, bonus: !r.seats.some(isOld), duel, colorPoints: duel });
  restartClock(r, now);
}

export function start(r: RoomState, seat: number, seed: number, now: number): boolean {
  if (r.phase !== 'lobby' || seat !== hostOf(r) || r.seats.length < 2 || r.seats.some((s) => !s.online)) return false;
  begin(r, seed, now);
  return true;
}

/** Temayı yalnız kurucu, oyun başlamadan seçer. */
export function pickTheme(r: RoomState, seat: number, pick: string | null): boolean {
  if (r.phase !== 'lobby' || seat !== hostOf(r) || r.options.themePick === pick) return false;
  r.options = { ...r.options, themePick: pick };
  return true;
}

/** Tahtayı ve zorluğu yalnız kurucu, oyun oynanmıyorken seçer. */
export function pickBoard(r: RoomState, seat: number, kind: BoardKind, level: Level): boolean {
  if ((r.phase !== 'lobby' && r.phase !== 'over') || seat !== hostOf(r)) return false;
  if (r.options.kind === kind && r.options.level === level) return false;
  r.options = { ...r.options, kind, level };
  return true;
}

/** İletiyi ekler. 'mesaj': çok sık yazdı; null: boş ileti. */
export function say(chat: ChatEntry[], s: Seat, raw: string, now: number): ChatEntry | 'mesaj' | null {
  const text = cleanChat(raw);
  if (!text) return null;
  if (chat.filter((c) => c.token === s.token && now - c.at < 10_000).length >= ROOM.chatBurst) return 'mesaj';
  const entry = { token: s.token, name: s.name, text, at: now };
  chat.push(entry);
  if (chat.length > ROOM.chatKeep) chat.splice(0, chat.length - ROOM.chatKeep);
  return entry;
}
export const chatView = (items: ChatEntry[], token: string): ChatItem[] => items.map((c) => ({ name: c.name, text: c.text, me: c.token === token }));

/** Biten oyundan sonra yeni oyun; odadan ayrılan varsa yerine yenisi beklenir. */
export function again(r: RoomState, seat: number, seed: number, now: number): boolean {
  if (r.phase !== 'over' || seat !== hostOf(r)) return false;
  r.themeIndex += Math.max(...(r.game ? [r.game] : r.seats.map((s) => s.game!)).map((g) => g.clears)) + 1;
  r.seats = r.seats.filter((s) => s.online);
  if (r.seats.length >= 2) begin(r, seed, now);
  else Object.assign(r, { phase: 'lobby', game: null, n: 0, deadline: 0 });
  return true;
}

/** Kalan oyuncu tek başına sürdürmeyi seçti. */
export function solo(r: RoomState, seat: number, now: number): AppliedMove[] | null {
  if (r.phase !== 'ask' || r.seats[seat].away) return null;
  const out: AppliedMove[] = [];
  r.phase = 'playing';
  r.idle = 0;
  skipAway(r, out);
  if (r.phase === 'playing') restartClock(r, now);
  return out;
}

function moveRival(r: RoomState, s: Seat, by: number, n: number, m: Move): AppliedMove[] | null {
  if (n !== s.n || s.game!.over) return null;
  try {
    s.game = applyMove(s.game!, m).state;
  } catch {
    return null;
  }
  s.n = n + 1;
  if (s.game.over) settleRival(r);
  return [{ move: m, by }];
}

export function move(r: RoomState, seat: number, n: number, m: Move, now: number): AppliedMove[] | null {
  if (r.phase !== 'playing' || m.t === 'timeout' || m.t === 'quit') return null;
  if (isRival(r)) return moveRival(r, r.seats[seat], seat, n, m);
  if (n !== r.n || (m.t === 'undo' ? !canUndo(r.game!, seat) : r.game!.turn !== seat)) return null;
  const out: AppliedMove[] = [];
  try {
    apply(r, m, seat, out);
  } catch {
    return null;
  }
  r.idle = 0;
  skipAway(r, out);
  if (r.phase !== 'playing') return out;
  if ((m.t === 'joker' || m.t === 'rotate') && r.deadline) r.deadline = Math.max(r.deadline, now + ROOM.jokerMs);
  else restartClock(r, now);
  return out;
}

/** Süresi dolan her şeyi işler: dönmeyenler, hamle süresi, lobide unutulanlar. */
export function tick(r: RoomState, now: number): AppliedMove[] {
  const out: AppliedMove[] = [];
  if (r.phase === 'lobby') {
    r.seats = r.seats.filter((s) => s.online || now - s.offAt < ROOM.lobbyGraceMs);
    return out;
  }
  const late = r.seats.filter((s) => !s.online && !s.away && now - s.offAt >= ROOM.graceMs);
  for (const s of late) s.away = true;
  if (late.length) afterAway(r, now, out);
  if (r.phase === 'playing' && r.deadline && now >= r.deadline) {
    if (isRival(r)) {
      finishRival(r);
      return out;
    }
    apply(r, { t: 'timeout' }, r.game!.turn, out);
    skipAway(r, out);
    if (r.phase === 'playing') {
      // Yarışta sayaç durmaz: süresi dolanın yerine oynandığı için oyun kendiliğinden biter.
      if (!isDuel(r) && ++r.idle >= ROOM.idleRounds * r.seats.filter((s) => !s.away).length) r.deadline = 0;
      else restartClock(r, now);
    }
  }
  return out;
}

/** Odanın silineceği an; bağlı biri varken Infinity. */
export function expiresAt(r: RoomState): number {
  if (!r.seats.length) return r.createdAt + ROOM.unusedMs;
  return r.seats.some((s) => s.online) ? Infinity : Math.max(...r.seats.map((s) => s.offAt)) + ROOM.emptyMs;
}

/** `tick` için bir sonraki an; yapılacak iş yoksa Infinity. */
export function nextTick(r: RoomState): number {
  const wait = r.phase === 'lobby' ? ROOM.lobbyGraceMs : ROOM.graceMs;
  const back = r.seats.filter((s) => !s.online && !s.away).map((s) => s.offAt + wait);
  return Math.min(expiresAt(r), r.phase === 'playing' && r.deadline ? r.deadline : Infinity, ...back);
}

export function view(r: RoomState, you: number, moves: AppliedMove[], now: number): RoomView {
  const rival = isRival(r);
  const me = r.seats[you];
  return {
    t: 'room', code: r.code, you, host: hostOf(r), phase: r.phase, themeIndex: r.themeIndex,
    options: { ...r.options, ...setupOf(r), ...(r.phase !== 'lobby' && { mode: rival ? 'rakip' : isDuel(r) ? 'duello' : 'ortak' }) },
    players: r.seats.map((s) => ({
      name: s.name, online: s.online, away: s.away, graceMs: s.online || s.away ? 0 : Math.max(0, s.offAt + ROOM.graceMs - now), old: isOld(s),
      ...(rival && { rival: { score: s.game!.score, board: s.game!.board, over: s.game!.over } }),
    })),
    game: rival ? me.game! : r.game, n: rival ? me.n! : r.n, leftMs: r.phase === 'playing' && r.deadline ? Math.max(0, r.deadline - now) : null,
    moves: rival ? moves.filter((m) => m.by === you) : moves,
  };
}
