export type Color = 1 | 2 | 3 | 4 | 5;
export type Cell = 0 | Color;
export type Slot = 0 | 1 | 2 | 3;
export interface Pos { x: number; y: number }
export interface Piece { shape: string; color: Color }

/** serbest: dağıtım tahtaya göre ayarlanır. gunluk: herkese aynı parçalar, hamle sınırlı. */
export type Mode = 'serbest' | 'gunluk';

/** Tahta türü; şekilleri grid.ts'de. */
export type BoardKind = 'kare' | 'elmas' | 'arti' | 'simit' | 'pencere' | 'merdiven' | 'kovan' | 'yildiz' | 'ucgen' | 'halka';

/** Seçilen zorluk: parçaların ne kadar yardım ettiği. */
export type Level = 'kolay' | 'orta' | 'zor';

/** Geri alma ve çevirme hakları; `At`: puanla şimdiye kadar kazanılan sayı (üst sınır yüzünden verilmeyenler dahil). */
export interface Bonus { undo: number; undoAt: number; turn: number; turnAt: number }

/** Geri almanın döneceği an: hamleden önceki durumun değişebilen alanları. */
export type Snapshot = Pick<GameState, 'board' | 'tray' | 'score' | 'combo' | 'idleMoves' | 'jokers' | 'jokersEarned' | 'clears' | 'rng' | 'recentShapes' | 'moveCount' | 'turn' | 'deals'>
  & Pick<Bonus, 'turnAt'> & { turns: number };

/** Ortak tahtada yarışılan oyunda oyuncunun kendine ait alanları. `out`: elenme sırası; 0: oyunda. */
export type Hand = Pick<GameState, 'tray' | 'score' | 'combo' | 'idleMoves' | 'jokers' | 'jokersEarned' | 'recentShapes' | 'bonus'> & { out: number };

export interface GameState {
  version: 1;
  /** 0.3.0 ve öncesi yazmaz; yoksa karedir. */
  kind?: BoardKind;
  /** 0.3.0 ve öncesi yazmaz; yoksa ortadır. */
  level?: Level;
  /** `board` size x size'dır; tahtada olmayan hücreler 0 kalır. */
  size: number;
  board: Cell[];
  tray: (Piece | null)[];
  score: number;
  combo: number;
  idleMoves: number;
  jokers: number;
  jokersEarned: number;
  clears: number;
  initialSeed: number;
  rng: number;
  /** Son dağıtılan 2 şeklin ailesi (en yeni sonda). */
  recentShapes: string[];
  moveCount: number;
  over: boolean;
  turn: number;
  players: number;
  mode: Mode;
  /** Hamle sınırı; 0: sınırsız. */
  limit: number;
  /** Dağıtılan tepsi sayısı (joker hariç). */
  deals: number;
  /** Yoksa geri alma ve çevirme kapalıdır: günlük bulmaca ve 0.3.0'lı odalar. */
  bonus?: Bonus;
  /** Geri alınabilecek son hamleler (en yeni sonda); yalnız `bonus` varken tutulur. */
  past?: Snapshot[];
  /** Rekabetçi puanlama: silinen kare rengine göre 2-6 puan getirir. */
  colorPoints?: true;
  /**
   * Yalnız ortak tahtada yarışta: herkesin eli. Sırası gelenin eli oyunun kendi alanlarındadır
   * (`tray`, `score`...); buradaki kaydı sırası geçince güncellenir. Okumak için `seenBy`.
   */
  hands?: Hand[];
}

export type Move =
  | { t: 'place'; slot: Slot; x: number; y: number }
  | { t: 'joker' }
  /** Son konan parçayı puanıyla geri alır. */
  | { t: 'undo' }
  /** Tepsideki parçayı aynı ailenin başka bir yönüne çevirir. */
  | { t: 'rotate'; slot: Slot; shape: string }
  | { t: 'timeout' }
  /** Ortak tahtada yarışta odadan çıkan oyuncu elenir; yalnız sunucu üretir. */
  | { t: 'quit'; player: number }
  /** Parçalar sığmıyor, kurtaracak hak var ama kullanılmak istenmiyor. */
  | { t: 'giveUp' };

export type GameEvent =
  | { t: 'placed'; slot: number; cells: Pos[]; color: Color; points: number }
  | { t: 'lines'; lines: number; clearedCells: (Pos & { color: Color })[]; combo: number; points: number }
  | { t: 'boardClear'; points: number; clears: number }
  | { t: 'jokerEarned'; jokers: number; capped: boolean }
  | { t: 'jokerUsed'; slots: number[]; jokers: number }
  | { t: 'bonusEarned'; kind: 'undo' | 'turn'; capped: boolean }
  /** `points`: geri alınan hamleyle gelen ve şimdi giden puan. */
  | { t: 'undone'; points: number }
  | { t: 'rotated'; slot: number }
  | { t: 'trayRefill' }
  | { t: 'turn'; turn: number }
  | { t: 'eliminated'; player: number }
  | { t: 'over' };

export interface MoveResult { state: GameState; events: GameEvent[] }
export interface MovePreview { valid: boolean; lines: number; cells: Pos[]; boardClear: boolean }
