import { Rng } from '../core/rng.ts';

interface Item { id: string; category: string }

/** Art arda 3 aynı tür ya da 2 aynı tema var mı. */
const clash = (a: readonly Item[]): boolean =>
  a.some((x, i) => (i > 0 && x.id === a[i - 1].id) || (i > 1 && x.category === a[i - 1].category && x.category === a[i - 2].category));

let memo: { items: readonly Item[]; seed: number; rng: Rng; rounds: Item[][] } | null = null;

/**
 * Karışık tema sırası: her turda bütün temalar birer kez gelir, ilk tur listenin ilk temasıyla başlar.
 * Aynı tohum hep aynı sırayı verir; kayda yalnız tohum ve sıra numarası yazılır.
 */
export function themeAt<T extends Item>(items: readonly T[], seed: number, index: number): T {
  if (!memo || memo.items !== items || memo.seed !== seed) memo = { items, seed, rng: new Rng(seed), rounds: [] };
  const { rng, rounds } = memo;
  const round = Math.floor(index / items.length);
  while (rounds.length <= round) {
    const first = rounds.length === 0;
    const tail = first ? [] : rounds[rounds.length - 1].slice(-2);
    let next: T[];
    let tries = 0;
    do {
      next = items.slice();
      for (let i = next.length - 1; i > (first ? 1 : 0); i--) {
        const j = first ? 1 + rng.int(i) : rng.int(i + 1);
        [next[i], next[j]] = [next[j], next[i]];
      }
    } while (clash([...tail, ...next]) && ++tries < 2000);
    rounds.push(next);
  }
  return rounds[round][index % items.length] as T;
}
