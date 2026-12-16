import { isBoardKind, isLevel, parseState, withBonus, type BoardKind, type GameState, type Level } from '../core/index.ts';

const KEY = {
  game: 'tipatip:oyun', target: 'tipatip:hedef', best: 'tipatip:rekor', theme: 'tipatip:tema', seed: 'tipatip:tema-tohum', pick: 'tipatip:tema-secim',
  sound: 'tipatip:ses', haptic: 'tipatip:titresim', tutorial: 'tipatip:ogretici',
  name: 'tipatip:ad', room: 'tipatip:oda', teamBest: 'tipatip:takim-rekor', rivalBest: 'tipatip:rekabet-rekor', choice: 'tipatip:tahta',
};

// Gizli sekmede ya da depolama doluyken oyun yine de oynanabilmeli.
const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string | null): void => {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* kayıtsız sürer */ }
};
const readCount = (k: string): number => {
  const n = Number(read(k));
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

export function loadGame(): GameState | null {
  const s = parseState(read(KEY.game));
  // Hiç hamle yapılmamış oyun "yarım oyun" sayılmaz; kabul edilmiş meydan okuma sayılır.
  return s && !s.over && (s.moveCount > 0 || loadTarget(s.initialSeed) > 0) && s.players === 1 && s.mode === 'serbest' ? withBonus(s) : null;
}
export const saveGame = (s: GameState): void => write(KEY.game, s.over ? null : JSON.stringify(s));

/** Arkadaştan gelen hedef puan; yalnız o tohumla başlayan oyunda geçerlidir. */
export function loadTarget(seed: number): number {
  const [s, score] = (read(KEY.target) ?? '').split(':').map(Number);
  return s === seed && score > 0 ? score : 0;
}
export const saveTarget = (seed: number, score: number): void => write(KEY.target, score ? `${seed}:${score}` : null);

/** Rekorlar tahtaya ve zorluğa göre ayrıdır. Kare ve orta, önceki sürümlerin anahtarını kullanır; 3-4 kişilik büyük kare de ayrıdır. */
type Variant = { kind?: BoardKind; level?: Level; size?: number };
const bestKey = (base: string, { kind = 'kare', level = 'orta', size }: Variant): string =>
  [base, ...(kind !== 'kare' ? [kind] : size === 10 ? ['10'] : []), ...(level !== 'orta' ? [level] : [])].join('-');
export const loadBest = (v: Variant): number => readCount(bestKey(KEY.best, v));
export const saveBest = (v: Variant, n: number): void => write(bestKey(KEY.best, v), String(n));
export const loadTeamBest = (v: Variant): number => readCount(bestKey(KEY.teamBest, v));
export const saveTeamBest = (v: Variant, n: number): void => write(bestKey(KEY.teamBest, v), String(n));
export const loadRivalBest = (v: Variant): number => readCount(bestKey(KEY.rivalBest, v));
export const saveRivalBest = (v: Variant, n: number): void => write(bestKey(KEY.rivalBest, v), String(n));

/** Son seçilen tahta ve zorluk. */
export function loadChoice(): { kind: BoardKind; level: Level } {
  const [kind, level] = (read(KEY.choice) ?? '').split(':');
  return { kind: isBoardKind(kind) ? kind : 'kare', level: isLevel(level) ? level : 'orta' };
}
export const saveChoice = (c: { kind: BoardKind; level: Level }): void => write(KEY.choice, `${c.kind}:${c.level}`);

/** Yeni oyunun başlayacağı tema sırası; oyun içinde üstüne `clears` eklenir. */
export const loadThemeIndex = (): number => readCount(KEY.theme);
export const saveThemeIndex = (n: number): void => write(KEY.theme, String(n));
/** Karışık tema sırasının tohumu; ilk açılışta üretilir. */
export function loadThemeSeed(create: () => number): number {
  const n = readCount(KEY.seed);
  if (n) return n;
  const fresh = create() || 1;
  write(KEY.seed, String(fresh));
  return fresh;
}
/** Elle seçilen temanın kimliği; null: otomatik. */
export const loadThemePick = (): string | null => read(KEY.pick);
export const saveThemePick = (id: string | null): void => write(KEY.pick, id);

export type Toggle = 'sound' | 'haptic';
export const loadToggle = (k: Toggle): boolean => read(KEY[k]) !== '0';
export const saveToggle = (k: Toggle, on: boolean): void => write(KEY[k], on ? '1' : '0');

export const loadName = (): string => read(KEY.name) ?? '';
export const saveName = (s: string): void => write(KEY.name, s);
/** Girilen oda ve koltuğun anahtarı; uygulama kapansa da yerine dönülebilir. */
export function loadRoom(): { code: string; token: string } | null {
  const [code, token] = (read(KEY.room) ?? '').split(':');
  return code && token ? { code, token } : null;
}
export const saveRoom = (r: { code: string; token: string } | null): void => write(KEY.room, r && `${r.code}:${r.token}`);

export const tutorialDone = (): boolean => read(KEY.tutorial) === '1';
export const finishTutorial = (): void => write(KEY.tutorial, '1');
