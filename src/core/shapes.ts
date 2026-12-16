import type { Pos } from './types.ts';

export interface Shape {
  id: string;
  family: string;
  /** Altıgen hücreli parça. Konumları eksen koordinatıdır: (1,0) sağ, (0,1) sağ alt komşu. */
  hex: boolean;
  w: number;
  h: number;
  cells: Pos[];
  /** Satır başına bit maskesi; bit x = sütun x. */
  rows: number[];
  weight: number;
  /** Yüksek puanda daha sık gelen zor şekil. */
  big: boolean;
}

type Family = [family: string, rows: string[], weight: number, big?: boolean];

const SQUARE: Family[] = [
  ['tekli', ['1'], 3],
  ['ikili', ['11'], 6],
  ['uclu', ['111'], 8],
  ['dortlu', ['1111'], 7],
  ['besli', ['11111'], 4, true],
  ['kare2', ['11', '11'], 9],
  ['kare3', ['111', '111', '111'], 4, true],
  ['dikdortgen', ['111', '111'], 6, true],
  ['kose2', ['10', '11'], 8],
  ['kose3', ['100', '100', '111'], 5, true],
  ['l', ['10', '10', '11'], 8],
  ['j', ['01', '01', '11'], 8],
  ['t', ['111', '010'], 8],
  ['z', ['110', '011'], 5],
  ['s', ['011', '110'], 5],
  ['capraz', ['10', '01'], 3],
];

/** Her satır bir öncekine göre yarım hücre sağa kayar: ['11', '10'] aşağı bakan üçgendir. */
const HEX: Family[] = [
  ['p-tekli', ['1'], 3],
  ['p-ikili', ['11'], 7],
  ['p-uclu', ['111'], 8],
  ['p-dortlu', ['1111'], 5],
  ['p-ucgen', ['11', '10'], 9],
  ['p-dirsek', ['11', '01'], 8],
  ['p-baklava', ['11', '11'], 9],
  ['p-yay', ['011', '100', '100'], 5],
  ['p-l', ['111', '001'], 3],
  ['p-j', ['0111', '1000'], 3],
  ['p-p', ['111', '100'], 4],
  ['p-q', ['111', '010'], 4],
  ['p-catal', ['010', '011', '100'], 4],
  ['p-tepe', ['111', '110'], 5, true],
  ['p-canak', ['011', '101', '100'], 3, true],
  ['p-cicek', ['011', '111', '110'], 3, true],
];

const key = (cells: readonly Pos[]): string => cells.map((c) => `${c.x},${c.y}`).join(' ');

/** Sol üste yaslar, satır satır sıralar. */
function normal(cells: readonly Pos[]): Pos[] {
  const x0 = Math.min(...cells.map((c) => c.x));
  const y0 = Math.min(...cells.map((c) => c.y));
  return cells.map((c) => ({ x: c.x - x0, y: c.y - y0 })).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Karede 90, altıgende 60 derece döndürür. */
const rotate = (cells: readonly Pos[], hex: boolean): Pos[] =>
  normal(cells.map(({ x, y }) => (hex ? { x: -y, y: x + y } : { x: -y, y: x })));

function build(families: readonly Family[], hex: boolean): Shape[] {
  return families.flatMap(([family, base, weight, big = false]) => {
    const variants: Pos[][] = [];
    let cells = normal(base.flatMap((row, y) => [...row].flatMap((c, x) => (c === '1' ? [{ x, y }] : []))));
    for (let i = 0; i < (hex ? 6 : 4); i++) {
      if (!variants.some((v) => key(v) === key(cells))) variants.push(cells);
      cells = rotate(cells, hex);
    }
    return variants.map((v, i): Shape => {
      const h = Math.max(...v.map((c) => c.y)) + 1;
      const rows = Array.from({ length: h }, (_, y) => v.reduce((m, c) => (c.y === y ? m | (1 << c.x) : m), 0));
      return { id: `${family}-${i}`, family, hex, w: Math.max(...v.map((c) => c.x)) + 1, h, cells: v, rows, weight: weight / variants.length, big };
    });
  });
}

/** Kare parçaların sırası değişmez: aynı tohum eski sürümlerle aynı parçaları vermeli. */
export const SQUARE_SHAPES: readonly Shape[] = build(SQUARE, false);
export const HEX_SHAPES: readonly Shape[] = build(HEX, true);
const BY_ID = new Map([...SQUARE_SHAPES, ...HEX_SHAPES].map((s) => [s.id, s]));

export function getShape(id: string): Shape {
  const s = BY_ID.get(id);
  if (!s) throw new Error(`Bilinmeyen şekil: ${id}`);
  return s;
}
