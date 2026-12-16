import type { ThemeDef } from '../themes.ts';

/**
 * Kısa tema tarifi. Nesnesi ve manzarası src/assets/tema'daki aynı kimlikli resimlerdir.
 * [kimlik, ad, zemin tonu, zemin doygunluğu %, vurgu tonu, blok renk takımı, yüzey]
 * Yüzey: sesin tınısını da seçen harf (y yumuşak, s seramik, d dokuma, p piksel) + köşe yuvarlaklığı %; başta * varsa koyu tema.
 */
export type Row = [id: string, name: string, hue: number, sat: number, accent: number, set: number, face: string];

/** Her takımda beş renk birbirinden ve koyu hücreden açıkça ayrılır (testle denetlenir). */
const SETS: ThemeDef['blockColors'][] = [
  ['#ff8a80', '#ffd166', '#8ce0a8', '#86c5ff', '#f7efe4'],
  ['#ffa05f', '#8fd8c8', '#f7a1c4', '#ffe28a', '#b9b4f7'],
  ['#9ad46c', '#ff9d8a', '#ffe07a', '#9fd0f5', '#f4e6ff'],
  ['#f6a5c0', '#a5e3d0', '#fce38a', '#c2a8f5', '#ffffff'],
  ['#ffcc80', '#e58f6b', '#a8d5a2', '#f3ead9', '#8fb8de'],
  ['#7fe0d4', '#ffd8a8', '#ff92ab', '#b7c8ff', '#c6ee72'],
  ['#e8b4f0', '#8fe3ff', '#ffe59a', '#ffa98f', '#b8eec0'],
  ['#ffc4b0', '#f2d06b', '#8ecbb0', '#d290dc', '#9ab2f0'],
  ['#c5e86c', '#5fd0c5', '#ffb3d1', '#ffd35c', '#e9eefc'],
  ['#f28f8f', '#f7c873', '#b5d99c', '#a9c9ee', '#edb8ea'],
];
const WAVES: Record<string, OscillatorType> = { y: 'sine', s: 'triangle', d: 'triangle', p: 'square' };
const NOTES = [220, 247, 262, 294, 330, 349, 392, 440];

function hsl(h: number, s: number, l: number): string {
  const f = (n: number): string => {
    const k = (n + h / 30) % 12;
    const v = l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** WCAG karşıtlık oranı. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const [r, g, u] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * u;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** İstenen parlaklıktan başlar, zeminlerin hepsinde okunana dek koyulaşır ya da açılır. */
function readable(h: number, s: number, l: number, on: string[], step: number): string {
  while (l > 4 && l < 97 && on.some((b) => contrast(hsl(h, s, l), b) < 4.7)) l += step;
  return hsl(h, s, l);
}

export function build(category: ThemeDef['category'], rows: readonly Row[]): ThemeDef[] {
  return rows.map(([id, name, h, s, accentHue, set, face], i) => {
    const isDark = face[0] === '*';
    const look = isDark ? face.slice(1) : face;
    const bg = [hsl(h, s, 13), hsl(h, s, 25)];
    return {
      id, name, category,
      boardBg: isDark ? hsl(h, s, 8) : hsl(h, Math.min(s, 45), 25),
      accent: isDark ? readable(accentHue, 85, 72, bg, 1) : readable(accentHue, 60, 42, ['#ffffff'], -1),
      onAccent: isDark ? hsl(accentHue, 60, 12) : '#ffffff',
      blockColors: SETS[set],
      radius: Number(look.slice(1)) / 100,
      sound: { wave: WAVES[look[0]], base: NOTES[(i * 3 + name.length) % NOTES.length] },
    };
  });
}
