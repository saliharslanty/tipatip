import { describe, expect, it } from 'vitest';
import { BOARD_KINDS, boardOf } from '../src/core/index.ts';
import { bounds, center, fitView, nearest, toScreen } from '../src/render/layout.ts';
import { BOARD_GROUPS } from '../src/ui/board-names.ts';

describe('hücre yerleşimi', () => {
  it.each(BOARD_KINDS)('%s: alana sığar, komşular bir hücre uzaktadır, dokunulan yer o hücreyi bulur', (kind) => {
    const b = boardOf({ kind });
    const view = fitView(b, 340, 6);
    const at = b.cells.map((c) => toScreen(view, b.hex, c));
    for (const p of at) {
      expect(Math.min(p.x, p.y)).toBeGreaterThanOrEqual(6 + view.cell / 2 - 0.001);
      expect(Math.max(p.x, p.y)).toBeLessThanOrEqual(334 - view.cell / 2 + 0.001);
    }
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y)).toBeGreaterThan(view.cell * 0.999);
    for (const c of b.cells) {
      const p = center(b.hex, c);
      for (const [dx, dy] of [[0, 0], [0.3, 0.2], [-0.35, 0.1], [0.1, -0.4]]) expect(nearest(b.hex, { x: p.x + dx, y: p.y + dy })[0]).toMatchObject(c);
    }
  });
  it('kare tahtada hücre boyu eskisiyle aynıdır', () => {
    expect(fitView(boardOf({}), 340, 6).cell).toBe(41);
    expect(bounds(false, [{ x: 0, y: 0 }, { x: 1, y: 2 }])).toEqual({ x: -0.5, y: -0.5, w: 2, h: 3 });
  });
  it('seçim ekranında on tahtanın hepsi bir kez var', () => {
    expect(BOARD_GROUPS.flatMap(([, l]) => l.map(([k]) => k)).sort()).toEqual([...BOARD_KINDS].sort());
  });
});
