import { isBoardKind, isLevel, type BoardKind, type GameState, type Level } from '../core/index.ts';
import { art, loadTheme } from '../render/art.ts';
import { paintBoard } from '../render/board.ts';
import { brightAccent, type ThemeDef } from '../render/themes.ts';
import { isNative, shareNative, shareNativeText } from './native.ts';

export interface Challenge { seed: number; score: number; kind: BoardKind; level: Level }
export interface Card { title: string; detail: string; text: string; url: string; state: GameState; theme: ThemeDef }

/** Bağlantı eki: ?m=<tohum>-<puan>[-<tahta>-<zorluk>] (36'lık sayı düzeni, kısa olsun diye). Kare ve orta yazılmaz. */
export const challengeQuery = (c: Challenge): string =>
  `?m=${c.seed.toString(36)}-${c.score.toString(36)}${c.kind === 'kare' && c.level === 'orta' ? '' : `-${c.kind}-${c.level}`}`;

export function parseChallenge(query: string): Challenge | null {
  const m = /^([0-9a-z]{1,7})-([0-9a-z]{1,6})(?:-([a-z]+)-([a-z]+))?$/.exec(new URLSearchParams(query).get('m') ?? '');
  if (!m) return null;
  const [seed, score] = [parseInt(m[1], 36), parseInt(m[2], 36)];
  const [kind, level] = [m[3] ?? 'kare', m[4] ?? 'orta'];
  return seed <= 0xffffffff && score > 0 && isBoardKind(kind) && isLevel(level) ? { seed, score, kind, level } : null;
}

/** Uygulamada (APK) boş: oyun bir sitede yayınlanana kadar arkadaşın açabileceği bir adres yok. */
export const siteUrl = (query = ''): string => isNative ? '' : `${location.origin}${location.pathname.replace(/index\.html$/, '')}${query}`;

const W = 1080;
const H = 1350;
const FONT = 'ui-rounded, "Segoe UI", system-ui, sans-serif';

/** Paylaşım görseli: puan ve oyunun bittiği tahta. Kişisel bilgi içermez. */
export function drawCard({ title, detail, state, theme }: Card): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, theme.boardBg);
  bg.addColorStop(1, theme.accent);
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const scene = art(`zemin-${theme.id}`);
  if (scene) {
    const h = (W / scene.width) * scene.height;
    c.drawImage(scene, 0, H - h, W, h);
  }
  // Yazılar her zeminde okunsun.
  c.fillStyle = 'rgba(18,8,44,.45)';
  c.fillRect(0, 0, W, H);
  c.textAlign = 'center';
  const line = (text: string, y: number, size: number, color: string, weight = 800): void => {
    c.fillStyle = color;
    c.font = `${weight} ${size}px ${FONT}`;
    c.fillText(text, W / 2, y, W - 100);
  };
  line('Tıpatıp', 112, 76, '#ffffff');
  line(title, 172, 40, '#e6e0f0', 600);
  line(state.score.toLocaleString('tr-TR'), 340, 170, '#ffffff');
  line(detail, 402, 38, '#e6e0f0', 600);

  const size = 760;
  c.save();
  c.translate((W - size) / 2, 446);
  paintBoard(c, state, theme, size);
  c.restore();
  line('Sen geçebilir misin?', 1288, 54, brightAccent(theme));
  return cv;
}

const toBlob = (cv: HTMLCanvasElement): Promise<Blob> =>
  new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error('Görsel üretilemedi'))), 'image/png'));

let current: { card: Card; file: File; url: string } | null = null;

/** Görseli önceden hazırlar: telefonlar paylaşım penceresini yalnız dokunuş anında açar. */
export async function prepareCard(card: Card): Promise<string> {
  // Son hamlede tema değiştiyse yeni resimler henüz gelmemiş olabilir.
  await loadTheme(card.theme.id);
  const file = new File([await toBlob(drawCard(card))], 'tipatip.png', { type: 'image/png' });
  if (current) URL.revokeObjectURL(current.url);
  current = { card, file, url: URL.createObjectURL(file) };
  return current.url;
}

export const canShare = (): boolean => isNative || typeof navigator.share === 'function';
const message = (card: Card): string => [card.text, card.url].filter(Boolean).join('\n');

/** true: paylaşıldı ya da kullanıcı vazgeçti; false: cihaz desteklemiyor. */
export async function shareCard(): Promise<boolean> {
  if (!current || !canShare()) return false;
  const { card, file } = current;
  if (isNative) return shareNative(message(card), file);
  const withFile = { text: message(card), files: [file] };
  try {
    await navigator.share(navigator.canShare?.(withFile) ? withFile : { text: card.text, url: card.url });
    return true;
  } catch (e) {
    return (e as DOMException).name === 'AbortError';
  }
}

/** Yalnız yazı paylaşır (oda daveti). */
export async function shareText(text: string): Promise<void> {
  if (isNative) return shareNativeText(text);
  try { await navigator.share({ text }); } catch { /* vazgeçildi */ }
}

export async function copyPlain(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
export const copyText = async (): Promise<boolean> => !!current && copyPlain(message(current.card));

export function downloadCard(): void {
  if (!current) return;
  const a = document.createElement('a');
  a.href = current.url;
  a.download = 'tipatip.png';
  a.click();
}
