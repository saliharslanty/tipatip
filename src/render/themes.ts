import { sceneUrl } from './art.ts';
import { toHsl } from './block.ts';
import { DOGA } from './themes/doga.ts';
import { GOKYUZU } from './themes/gokyuzu.ts';
import { HAYVAN } from './themes/hayvan.ts';
import { build } from './themes/kit.ts';
import { OYUN } from './themes/oyun.ts';
import { SANAT } from './themes/sanat.ts';
import { TATLI } from './themes/tatli.ts';
import { YER } from './themes/yer.ts';
import { YIYECEK } from './themes/yiyecek.ts';

export const CATEGORIES = {
  yiyecek: 'Yiyecek', tatli: 'Tatlılar', doga: 'Doğa', hayvan: 'Hayvanlar', sanat: 'El sanatı', yer: 'Yerler', gokyuzu: 'Gökyüzü', oyun: 'Oyun',
} as const;

export interface ThemeDef {
  id: string;
  name: string;
  category: keyof typeof CATEGORIES;
  /** Pencerelerin ve manzara altındaki zeminin koyu rengi. */
  boardBg: string;
  accent: string;
  onAccent: string;
  blockColors: [string, string, string, string, string];
  /** Köşe yuvarlaklığı (blok kenarına oran). */
  radius: number;
  /** Temanın ses tınısı: dalga türü ve temel nota (Hz). */
  sound: { wave: OscillatorType; base: number };
}

/** İlk tema ilk oyunda gelir, gerisi karışık sırayla (`order.ts`). Yeni tema `themes/` altındaki tür dosyasına eklenir, resimleri `tools/` ile üretilir. */
export const THEMES: readonly ThemeDef[] = [
  {
    id: 'karpuz', name: 'Karpuz', category: 'yiyecek', boardBg: '#215230', accent: '#bf2f3d', onAccent: '#ffffff',
    blockColors: ['#ff6f6f', '#a8de6c', '#ffd25f', '#ffa9c6', '#fff3dc'], radius: 0.24, sound: { wave: 'triangle', base: 262 },
  },
  {
    id: 'lokum', name: 'Lokum', category: 'tatli', boardBg: '#6d2b47', accent: '#ad2a5c', onAccent: '#ffffff',
    blockColors: ['#ff8fb4', '#80d7af', '#ffc75e', '#b9a8f6', '#fff0f3'], radius: 0.3, sound: { wave: 'sine', base: 330 },
  },
  {
    id: 'gece', name: 'Gece gökyüzü', category: 'gokyuzu', boardBg: '#0c0a26', accent: '#ffd36b', onAccent: '#1d1945',
    blockColors: ['#ffd36b', '#7fe0c2', '#f59ac0', '#b794f6', '#8ccbff'], radius: 0.22, sound: { wave: 'sine', base: 392 },
  },
  {
    id: 'cini', name: 'Çini mavisi', category: 'sanat', boardBg: '#12355f', accent: '#17598f', onAccent: '#ffffff',
    blockColors: ['#f4fafd', '#6fb5ea', '#45c4b0', '#ef7d5a', '#f1c453'], radius: 0.1, sound: { wave: 'triangle', base: 349 },
  },
  {
    id: 'kilim', name: 'Kilim', category: 'sanat', boardBg: '#4a1712', accent: '#9c2a20', onAccent: '#ffffff',
    blockColors: ['#e8573f', '#efa93a', '#3fb08f', '#f3e6cd', '#6fa3d8'], radius: 0.04, sound: { wave: 'triangle', base: 220 },
  },
  {
    id: 'kelebek', name: 'Kelebek', category: 'doga', boardBg: '#48316f', accent: '#7040b5', onAccent: '#ffffff',
    blockColors: ['#ff8fb8', '#ffcf5f', '#7fd8e8', '#b5e07a', '#f6efff'], radius: 0.28, sound: { wave: 'sine', base: 440 },
  },
  {
    id: 'kapadokya', name: 'Kapadokya', category: 'yer', boardBg: '#6a3322', accent: '#a03a1a', onAccent: '#ffffff',
    blockColors: ['#f58a5b', '#f7c65d', '#7fc7d9', '#e59ad0', '#fbe9d6'], radius: 0.2, sound: { wave: 'triangle', base: 294 },
  },
  {
    id: 'cay', name: 'Çay', category: 'yiyecek', boardBg: '#3c2a20', accent: '#8f2b1c', onAccent: '#ffffff',
    blockColors: ['#e2653f', '#f2b95c', '#7fbf86', '#8db7dd', '#f3e9da'], radius: 0.18, sound: { wave: 'sine', base: 294 },
  },
  {
    id: 'deniz', name: 'Deniz', category: 'doga', boardBg: '#0c3f57', accent: '#0b5f78', onAccent: '#ffffff',
    blockColors: ['#ff9376', '#ffd069', '#6fe0c8', '#9cc4ff', '#f3f0e4'], radius: 0.32, sound: { wave: 'sine', base: 262 },
  },
  {
    id: 'piksel', name: 'Retro piksel', category: 'oyun', boardBg: '#0b0b0d', accent: '#5de0a5', onAccent: '#10231a',
    blockColors: ['#5de0a5', '#ff7eb6', '#ffd35c', '#74b9ff', '#ff8a5c'], radius: 0, sound: { wave: 'square', base: 262 },
  },
  ...build('yiyecek', YIYECEK), ...build('tatli', TATLI), ...build('doga', DOGA), ...build('hayvan', HAYVAN), ...build('sanat', SANAT),
  ...build('yer', YER), ...build('gokyuzu', GOKYUZU), ...build('oyun', OYUN),
];

/** Yazılar ve düğmeler bütün temalarda koyu cam üstünde beyazdır; canlılık zeminden ve bloklardan gelir. */
const GLASS = 'rgba(18,8,44,.56)';

/** Temanın tam ekran zemini (CSS background): buğulu manzarası; yüklenene dek koyu rengi. */
export const themeBackground = (t: ThemeDef): string => `url("${sceneUrl(t.id)}") center / cover no-repeat ${t.boardBg}`;

/** Zemin yazısı ve parlak işaretler için vurgunun koyu camda okunan hali. */
export function brightAccent(t: ThemeDef): string {
  const [h, s] = toHsl(t.accent);
  return `hsl(${h} ${Math.max(s, 70)}% 78%)`;
}

export function applyTheme(t: ThemeDef): void {
  const s = document.documentElement.style;
  const [h, sat] = toHsl(t.boardBg);
  // Koyu sarı haki görünür; pencereler o temalarda kahverengiye kayar.
  const vars: Record<string, string> = {
    '--bg': themeBackground(t), '--deep': `hsl(${h > 35 && h < 80 ? 20 : h} ${Math.min(sat, 55)}% 17%)`, '--glass': GLASS,
    '--accent': t.accent, '--on-accent': t.onAccent, '--bright': brightAccent(t),
  };
  for (const [k, v] of Object.entries(vars)) s.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.boardBg);
}
