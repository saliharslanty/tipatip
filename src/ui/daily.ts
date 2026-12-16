import { newGame, parseState, type GameState } from '../core/index.ts';
import { THEMES, type ThemeDef } from '../render/themes.ts';

const KEY = 'tipatip:gunluk';
const DAY = 86_400_000;

export interface Daily { day: string; state: GameState }
interface Saved { day: string; state: unknown; last: string; streak: number }

/** Türkiye saatine göre gün (yaz saati yok, hep UTC+3); cihazın saat diliminden bağımsız. */
export const dayKey = (now = Date.now()): string => new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);

/** Gün adından herkeste aynı tohum (FNV-1a). */
export function daySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const ch of `tipatip-${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

export const dailyTheme = (d: Daily): ThemeDef => THEMES[(daySeed(d.day) + d.state.clears) % THEMES.length];
export const dayLabel = (day: string): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Bir günü bitirince yeni seri: ardışık günse artar, aynı günse değişmez, ara verildiyse 1'den başlar. */
export function nextStreak(last: string, streak: number, day: string): number {
  if (last === day) return streak;
  return Date.parse(day) - Date.parse(last) === DAY ? streak + 1 : 1;
}

function read(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return { day: String(s.day ?? ''), state: s.state ?? null, last: String(s.last ?? ''), streak: Number(s.streak) || 0 };
  } catch {
    return { day: '', state: null, last: '', streak: 0 };
  }
}

/** Bugünün bulmacası: yarım ya da bitmişse kayıttan, yoksa yeni. Eski günün yarım oyunu bırakılır. */
export function loadDaily(now = Date.now()): Daily {
  const day = dayKey(now);
  const saved = read();
  const state = saved.day === day ? parseState(JSON.stringify(saved.state)) : null;
  return { day, state: state?.mode === 'gunluk' && state.initialSeed === daySeed(day) ? state : newGame({ seed: daySeed(day), mode: 'gunluk' }) };
}

export function saveDaily({ day, state }: Daily): void {
  const old = read();
  const streak = state.over ? nextStreak(old.last, old.streak, day) : old.streak;
  const next: Saved = { day, state, last: state.over ? day : old.last, streak };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* kayıtsız sürer */ }
}

/** Geçerli seri; dün ya da bugün oynanmadıysa 0. */
export function currentStreak(now = Date.now()): number {
  const { last, streak } = read();
  return last === dayKey(now) || last === dayKey(now - DAY) ? streak : 0;
}
