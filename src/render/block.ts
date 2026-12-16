import { colorWorth, type Color } from '../core/index.ts';
import { art } from './art.ts';
import { HEX_TALL } from './layout.ts';
import type { ThemeDef } from './themes.ts';

type Hsl = [h: number, s: number, l: number];

export function toHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [l, d] = [(max + min) / 2, max - min];
  if (!d) return [0, 0, l * 100];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100];
}

/** Temanın pastel rengini canlandırır; beyaza yakın renk beyaz kalır ki beş renk ayrı seçilsin. */
export function vivid(hex: string): Hsl {
  const [h, s, l] = toHsl(hex);
  return [h, s < 25 ? s : Math.min(92, s * 1.15), l > 85 ? 88 : Math.min(l, 64)];
}
const css = ([h, s, l]: Hsl, dl: number): string => `hsl(${h} ${s}% ${Math.max(0, Math.min(97, l + dl))}%)`;

/** Merkezi (x, y), eni `w` olan altıgeni yola ekler; köşeleri temanın yuvarlaklığına uyar. */
export function addHex(c: CanvasRenderingContext2D | Path2D, x: number, y: number, w: number, radius: number): void {
  const r = (w * HEX_TALL) / 2;
  const corner = (i: number): [number, number] => [x + r * Math.sin((i * Math.PI) / 3), y - r * Math.cos((i * Math.PI) / 3)];
  c.moveTo(x + w / 4, y - r * 0.75);
  for (let i = 1; i <= 6; i++) c.arcTo(...corner(i), ...corner(i + 1), w * radius * 0.6);
  c.closePath();
}

/** Hacimli, parlak blok: koyu alt kenar, ışıklı yüz, üstte yansıma, ortada temanın nesnesi. 100 birimlik alana çizilir. */
function paint(c: CanvasRenderingContext2D, theme: ThemeDef, color: Color, px: number, hex: boolean, worth: boolean): void {
  const base = vivid(theme.blockColors[color - 1]);
  const radius = Math.max(0.2, theme.radius * 0.85);
  const wide = 100 / HEX_TALL;
  const shape = (top: number, bottom: number, inset = 0): void => {
    c.beginPath();
    if (hex) addHex(c, 50, (top + bottom) / 2, wide - 2 - inset * 2, radius);
    else c.roundRect(1 + inset, top + inset, 98 - inset * 2, bottom - top - inset * 2, radius * 100 - inset);
  };
  const down = (stops: [number, string][], y1: number, y2: number): CanvasGradient => {
    const g = c.createLinearGradient(0, y1, 0, y2);
    for (const [at, s] of stops) g.addColorStop(at, s);
    return g;
  };
  c.scale(px / 100, px / 100);
  shape(1, 99);
  c.fillStyle = css(base, -26);
  c.fill();
  c.save();
  c.clip();
  // Altıgende yüz aynı boyda yukarı kayar, alttaki iki kenarda kalınlık görünür.
  const [top, bottom] = hex ? [-7, 91] : [1, 91];
  shape(top, bottom);
  c.clip();
  c.fillStyle = down([[0, css(base, 16)], [0.45, css(base, 2)], [1, css(base, -9)]], 0, 92);
  c.fillRect(0, 0, 100, 100);
  const glow = c.createRadialGradient(50, 96, 4, 50, 96, 62);
  glow.addColorStop(0, css(base, 22));
  glow.addColorStop(1, 'transparent');
  c.globalAlpha = 0.7;
  c.fillStyle = glow;
  c.fillRect(0, 0, 100, 100);
  c.globalAlpha = 1;
  c.fillStyle = down([[0, 'rgba(255,255,255,.6)'], [1, 'rgba(255,255,255,.04)']], 0, 40);
  c.beginPath();
  c.ellipse(50, 2, 64, 36, 0, 0, Math.PI * 2);
  c.fill();
  shape(hex ? 1 : top, bottom, 2);
  c.lineWidth = 2.4;
  c.strokeStyle = down([[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(255,255,255,.15)'], [1, 'rgba(255,255,255,.35)']], 0, 92);
  c.stroke();
  c.restore();
  const img = art(theme.id);
  if (img) {
    const size = hex ? 70 : 86;
    c.save();
    c.shadowColor = 'rgba(30,0,30,.5)';
    c.shadowBlur = px * 0.05;
    c.shadowOffsetY = px * 0.03;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 50 - size / 2, (hex ? 48 : 46) - size / 2, size, size);
    c.restore();
  }
  if (worth) {
    const [x, y] = hex ? [50, 74] : [76, 75];
    c.font = '800 44px ui-rounded, "Segoe UI", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 12;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(20,8,36,.9)';
    c.strokeText(String(colorWorth(color)), x, y);
    c.fillStyle = '#fff';
    c.fillText(String(colorWorth(color)), x, y);
  }
  if (hex) return;
  c.fillStyle = 'rgba(255,255,255,.85)';
  c.beginPath();
  c.ellipse(17, 13, 6, 3, -0.6, 0, Math.PI * 2);
  c.fill();
}

const sprites = new Map<string, HTMLCanvasElement>();

/** Tek blok görseli; tema, renk ve boyut başına bir kez çizilip saklanır. Altıgen, boyu kadar kare bir görselin ortasında durur. `worth`: rengin puanı üstünde yazar. */
export function blockSprite(theme: ThemeDef, color: Color, px: number, hex = false, worth = false): HTMLCanvasElement {
  const size = Math.max(4, Math.round(px * (hex ? HEX_TALL : 1)));
  const key = `${theme.id}:${color}:${size}:${hex}:${worth}:${!!art(theme.id)}`;
  const hit = sprites.get(key);
  if (hit) return hit;
  if (sprites.size > 400) sprites.clear();
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  paint(cv.getContext('2d')!, theme, color, size, hex, worth);
  sprites.set(key, cv);
  return cv;
}
