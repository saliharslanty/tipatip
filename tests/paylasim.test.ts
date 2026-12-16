import { describe, expect, it } from 'vitest';
import { dayKey, daySeed, nextStreak } from '../src/ui/daily.ts';
import { challengeQuery, parseChallenge } from '../src/ui/share.ts';

describe('günlük bulmaca', () => {
  it('gün Türkiye saatiyle gece yarısı değişir', () => {
    expect(dayKey(Date.parse('2026-12-12T20:59:59Z'))).toBe('2026-12-12');
    expect(dayKey(Date.parse('2026-12-12T21:00:00Z'))).toBe('2026-12-13');
  });
  it('her günün tohumu sabit ve farklı', () => {
    const days = Array.from({ length: 730 }, (_, i) => dayKey(Date.parse('2026-01-01') + i * 86_400_000));
    expect(new Set(days.map(daySeed)).size).toBe(730);
    expect(daySeed('2026-12-12')).toBe(daySeed('2026-12-12'));
  });
  it('seri yalnız ardışık günde artar', () => {
    expect(nextStreak('', 0, '2026-12-12')).toBe(1);
    expect(nextStreak('2026-12-11', 4, '2026-12-12')).toBe(5);
    expect(nextStreak('2026-12-12', 5, '2026-12-12')).toBe(5);
    expect(nextStreak('2026-12-10', 5, '2026-12-12')).toBe(1);
    expect(nextStreak('2026-12-31', 2, '2027-01-01')).toBe(3);
  });
});

describe('meydan okuma bağlantısı', () => {
  it('gidiş dönüş aynı', () => {
    const plain = { kind: 'kare', level: 'orta' } as const;
    expect(challengeQuery({ seed: 36, score: 37, ...plain })).toBe('?m=10-11');
    for (const c of [{ seed: 0, score: 1, ...plain }, { seed: 0xffffffff, score: 1_234_567, ...plain }, { seed: 12345, score: 900, kind: 'kovan', level: 'zor' } as const]) expect(parseChallenge(challengeQuery(c))).toEqual(c);
  });
  it('bozuk bağlantıyı yok sayar', () => {
    for (const q of ['', '?m=', '?m=abc', '?m=abc-0', '?m=zzzzzzz-1', '?m=<b>-5', '?m=1-2-3', '?m=1-2-kalp-zor', '?m=1-2-kare-cok', '?x=1-2']) expect(parseChallenge(q)).toBeNull();
  });
});
