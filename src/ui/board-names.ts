import type { BoardKind, Level } from '../core/index.ts';

/** Oyundan önce seçilenler. */
export interface Choice { kind: BoardKind; level: Level }

/** Kolaydan zora; sıra `npm run denge -- 200 1 tahtalar` ölçümünden gelir. */
export const BOARD_GROUPS: readonly [title: string, boards: readonly (readonly [BoardKind, string])[]][] = [
  ['Kolay tahtalar', [['kovan', 'Arı kovanı'], ['halka', 'Petek halka'], ['kare', 'Kare']]],
  ['Orta tahtalar', [['ucgen', 'Üçgen'], ['simit', 'Simit'], ['arti', 'Artı']]],
  ['Zor tahtalar', [['merdiven', 'Merdiven'], ['elmas', 'Elmas'], ['yildiz', 'Yıldız'], ['pencere', 'Pencere']]],
];
const NAMES = new Map(BOARD_GROUPS.flatMap(([, boards]) => boards));
const LEVEL_NAMES: Record<Level, string> = { kolay: 'Kolay', orta: 'Orta', zor: 'Zor' };

export const choiceOf = (s: { kind?: BoardKind; level?: Level }): Choice => ({ kind: s.kind ?? 'kare', level: s.level ?? 'orta' });
export const boardName = (kind: BoardKind): string => NAMES.get(kind)!;
/** "Elmas, zor"; orta zorluk yazılmaz. 3-4 kişilik kare ayrı rekor tutar, adı da ayrıdır. */
export const choiceLabel = (s: { kind?: BoardKind; level?: Level; size?: number }): string => {
  const { kind, level } = choiceOf(s);
  const name = kind === 'kare' && s.size === 10 ? 'Büyük kare' : boardName(kind);
  return level === 'orta' ? name : `${name}, ${LEVEL_NAMES[level].toLocaleLowerCase('tr')}`;
};
