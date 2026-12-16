import { describe, expect, it } from 'vitest';
import { artUrl, sceneUrl } from '../src/render/art.ts';
import { themeAt } from '../src/render/order.ts';
import { THEMES } from '../src/render/themes.ts';

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe.each(THEMES.map((t) => [t.name, t] as const))('%s okunaklılığı', (_, t) => {
  it('düğme yazısı en az 4,5:1', () => {
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
  });
  it('bloklar koyu tahtadan en az 3:1 ayrılır', () => {
    for (const c of t.blockColors) expect(contrast(c, '#2a1c44')).toBeGreaterThanOrEqual(3);
  });
  it('blok renkleri birbirinden ayrılır', () => {
    const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    t.blockColors.forEach((a, i) => t.blockColors.slice(i + 1).forEach((b) =>
      expect(Math.hypot(...rgb(a).map((v, k) => v - rgb(b)[k]))).toBeGreaterThan(60)));
  });
});

describe('tema listesi', () => {
  it('112 tema var; kimlik ve adlar tekrar etmez', () => {
    expect(THEMES).toHaveLength(112);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(112);
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(112);
  });
  it('her temanın nesnesi ve manzarası var', () => {
    for (const { id } of THEMES) expect([id, !!artUrl(id), !!sceneUrl(id)]).toEqual([id, true, true]);
  });
});

describe('tema sırası', () => {
  it('ilk tema sabit, her turda hepsi bir kez, aynı tür 3 kez art arda gelmez', () => {
    const n = THEMES.length;
    for (let seed = 1; seed <= 200; seed++) {
      const seq = Array.from({ length: n * 3 }, (_, i) => themeAt(THEMES, seed, i));
      expect(seq[0].id).toBe('karpuz');
      for (let r = 0; r < 3; r++) expect(new Set(seq.slice(r * n, r * n + n)).size).toBe(n);
      seq.forEach((t, i) => {
        if (i > 0) expect(t).not.toBe(seq[i - 1]);
        if (i > 1) expect(t.category === seq[i - 1].category && t.category === seq[i - 2].category).toBe(false);
      });
    }
  });
  it('farklı cihazlarda farklı, aynı cihazda aynı sıra', () => {
    const seq = (seed: number): string => THEMES.map((_, i) => themeAt(THEMES, seed, i).id).join();
    expect(seq(5)).toBe(seq(5));
    expect(seq(5)).not.toBe(seq(6));
  });
});
