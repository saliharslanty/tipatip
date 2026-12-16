import { boardOf, getShapeCells, isHexShape, type Board, type Color, type GameEvent, type GameState, type MovePreview, type Piece, type Pos } from '../core/index.ts';
import { bounds, center, fitView, nearest, toScreen, HEX_TALL, type Box, type View } from './layout.ts';
import { addHex, blockSprite } from './block.ts';
import { brightAccent, type ThemeDef } from './themes.ts';

export interface Ghost { piece: Piece; x: number; y: number; preview: MovePreview }

interface Effect { start: number; life: number; draw: (c: CanvasRenderingContext2D, t: number) => void }

const PAD = 6;
const GAP = 1.5;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Canvas'ı ekran çözünürlüğüne göre boyutlar ve CSS pikseliyle çizen bağlamı döndürür. */
function fit(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return c;
}

/** Merkezi `at` olan blok. `base`: görselin üretildiği boyut; büyüyüp küçülen blokta sabit tutulur ki her karede yeni görsel çizilmesin. */
function tile(c: CanvasRenderingContext2D, theme: ThemeDef, hex: boolean, color: Color, at: Pos, size: number, worth = false, base = size): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const side = hex ? size * HEX_TALL : size;
  c.drawImage(blockSprite(theme, color, base * dpr, hex, worth), at.x - side / 2, at.y - side / 2, side, side);
}

/** Merkezi `at` olan hücre biçimini yola ekler. */
function addCell(c: CanvasRenderingContext2D, hex: boolean, at: Pos, size: number, radius: number): void {
  if (hex) addHex(c, at.x, at.y, size, radius);
  else c.roundRect(at.x - size / 2, at.y - size / 2, size, size, size * radius);
}

/** Boş tahta: karede düz levha, öbürlerinde tahtanın biçiminde, zemini gösteren koyu cam. `k`: kenar boşluklarının ölçeği. */
function paintEmpty(c: CanvasRenderingContext2D, board: Board, theme: ThemeDef, view: View, side: number, k = 1, empty = 'rgba(255,255,255,.09)'): void {
  const at = board.cells.map((p) => toScreen(view, board.hex, p));
  // Tek yol: üst üste binen parçalar saydam zeminde iki kez boyanmasın.
  c.beginPath();
  if (board.kind === 'kare') c.roundRect(0, 0, side, side, 14 * k);
  else if (board.kind === 'yildiz') {
    // Basamaklar baklavaya benzemesin: zemin gerçek sekiz köşeli yıldızdır (düz kare + dönük kare), hücreler içinde kalır.
    const half = view.cell * 3.9 + PAD * k;
    const tip = view.cell * 6 + PAD * k;
    c.roundRect(side / 2 - half, side / 2 - half, half * 2, half * 2, 3 * k);
    c.moveTo(side / 2, side / 2 - tip);
    for (const [x, y] of [[tip, 0], [0, tip], [-tip, 0]]) c.lineTo(side / 2 + x, side / 2 + y);
    c.closePath();
  } else {
    // Komşu karelerin köşeleri arasında çentik kalmasın diye yuvarlaklık taşma payını geçmez.
    const size = view.cell + PAD * 2 * k;
    for (const p of at) addCell(c, board.hex, p, size, board.hex ? 0.24 : (PAD * k) / size);
  }
  c.save();
  if (board.kind === 'halka') {
    // Ortadaki yedi hücrelik boşluğun girintili kenarı altı köşeli yıldıza benzer; içi doldurulup yuvarlak açıklık bırakılır.
    c.moveTo(side / 2 + view.cell * 1.75, side / 2);
    c.arc(side / 2, side / 2, view.cell * 1.75, 0, Math.PI * 2);
    const hole = new Path2D();
    hole.rect(0, 0, side, side);
    hole.arc(side / 2, side / 2, view.cell * 1.08, 0, Math.PI * 2);
    c.clip(hole, 'evenodd');
  }
  c.fillStyle = 'rgba(14,6,36,.7)';
  c.fill();
  c.restore();
  c.beginPath();
  for (const p of at) addCell(c, board.hex, p, view.cell - GAP * k, Math.max(0.16, theme.radius));
  c.fillStyle = empty;
  c.fill();
}

/** Bir tahtayı sol üst köşesi (0,0), kenarı `side` olan alana çizer (skor kartı ve tahta seçimi). */
export function paintBoard(c: CanvasRenderingContext2D, state: Pick<GameState, 'kind' | 'size'> & { board?: GameState['board'] }, theme: ThemeDef, side: number): void {
  const board = boardOf(state);
  // Koyu pencerede yalnız biçimi gösterilen boş tahta daha açık hücreyle çizilir.
  const empty = state.board ? undefined : 'rgba(255,255,255,.34)';
  const k = side / 340;
  const view = fitView(board, side, PAD * k);
  paintEmpty(c, board, theme, view, side, k, empty);
  for (const p of board.cells) {
    const color = state.board?.[p.y * board.size + p.x];
    if (color) tile(c, theme, board.hex, color, toScreen(view, board.hex, p), view.cell - GAP * k);
  }
}

/** Parçanın kapladığı alan, hücre biriminde. */
export const pieceBox = (shape: string): Box => bounds(isHexShape(shape), getShapeCells(shape));

/** Bir parçayı verilen hücre boyutuyla kendi canvas'ına çizer (tepsi ve sürüklenen parça). */
export function drawPiece(cv: HTMLCanvasElement, piece: Piece, theme: ThemeDef, cell: number, worth = false): void {
  const hex = isHexShape(piece.shape);
  const { x, y, w, h } = pieceBox(piece.shape);
  const c = fit(cv, w * cell, h * cell);
  for (const p of getShapeCells(piece.shape)) tile(c, theme, hex, piece.color, toScreen({ x: -x * cell, y: -y * cell, cell }, hex, p), cell - GAP, worth);
}

export class BoardView {
  readonly canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private state: GameState;
  private theme: ThemeDef;
  private ghost: Ghost | null = null;
  private effects: Effect[] = [];
  private frame = 0;
  private width = 0;
  private board: Board;
  private view: View = { x: 0, y: 0, cell: 1 };

  constructor(canvas: HTMLCanvasElement, state: GameState, theme: ThemeDef) {
    this.canvas = canvas;
    this.state = state;
    this.theme = theme;
    this.board = boardOf(state);
    this.c = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
  }

  get cell(): number { return this.view.cell; }

  resize(): void {
    const w = Math.floor(this.canvas.parentElement!.clientWidth);
    if (!w) return;
    this.width = w;
    this.view = fitView(this.board, w, PAD);
    this.c = fit(this.canvas, w, w);
    this.draw();
  }

  set(state: GameState, theme: ThemeDef): void {
    this.state = state;
    this.theme = theme;
    const next = boardOf(state);
    if (next !== this.board) {
      this.board = next;
      if (this.width) this.view = fitView(next, this.width, PAD);
    }
    this.ghost = null;
    this.invalidate();
  }

  /** Merkez noktası, sayfa zeminindeki dalgayla hizalamak için. */
  center(): Pos {
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** Temanın resmi sonradan yüklendiyse yeniden çizer. */
  redraw(): void { this.invalidate(); }

  clearEffects(): void { this.effects = []; this.invalidate(); }

  setGhost(g: Ghost | null): void {
    const a = this.ghost;
    if (a === g || (a && g && a.x === g.x && a.y === g.y && a.piece === g.piece)) return;
    this.ghost = g;
    this.invalidate();
  }

  /** Sol üst köşesi bu ekran noktasında duran parçanın oturabileceği konumlar, yakından uzağa; `d` hücre biriminde uzaklık. */
  near(shape: string, left: number, top: number): (Pos & { d: number })[] {
    const r = this.canvas.getBoundingClientRect();
    const box = pieceBox(shape);
    return nearest(this.board.hex, { x: (left - r.left - this.view.x) / this.cell - box.x, y: (top - r.top - this.view.y) / this.cell - box.y });
  }

  /** `near`'in tersi: konumdaki parçanın sol üst köşesi, ekranda. */
  corner(shape: string, at: Pos): Pos {
    const r = this.canvas.getBoundingClientRect();
    const box = pieceBox(shape);
    const c = center(this.board.hex, at);
    return { x: r.left + this.view.x + (c.x + box.x) * this.cell, y: r.top + this.view.y + (c.y + box.y) * this.cell };
  }

  /** Olayları görselleştirir. Durum zaten ilerlemiştir; efektler girişi kilitlemez. */
  play(events: readonly GameEvent[], before: ThemeDef): void {
    const calm = reducedMotion();
    let gained = 0;
    let at: Pos = { x: this.width / 2, y: this.width / 2 };
    for (const e of events) {
      if (e.t === 'placed') {
        const on = e.cells.map((p) => this.at(p));
        at = { x: on.reduce((a, p) => a + p.x, 0) / on.length, y: Math.min(...on.map((p) => p.y)) - this.cell / 2 };
        gained += e.points;
        if (!calm) this.add(130, (c, t) => {
          c.fillStyle = `rgba(255,255,255,${0.45 * (1 - t)})`;
          for (const p of e.cells) if (this.state.board[p.y * this.state.size + p.x]) this.box(c, p);
        });
      } else if (e.t === 'lines') {
        gained += e.points;
        this.burst(e.clearedCells, at, before, calm);
        if (e.combo > 1) this.label(`Kombo x${e.combo}`, at.x, at.y + this.cell * 1.1, 0.5, 900);
      } else if (e.t === 'undone') {
        // Geri alınan hamlenin süren patlaması eski tahtanın üstünde kalmasın.
        this.effects = [];
        this.label(`−${e.points}`, at.x, at.y, 0.8, 900);
      } else if (e.t === 'boardClear') {
        gained += e.points;
        if (!calm) this.add(700, (c, t) => {
          c.strokeStyle = brightAccent(this.theme);
          c.globalAlpha = 1 - t;
          c.lineWidth = this.cell * 0.5 * (1 - t) + 1;
          c.beginPath();
          c.arc(this.width / 2, this.width / 2, easeOut(t) * this.width * 0.7, 0, Math.PI * 2);
          c.stroke();
        });
      }
    }
    if (events.some((e) => e.t === 'lines')) this.label(`+${gained}`, at.x, at.y, 0.8, 900);
    this.invalidate();
  }

  private burst(cells: readonly (Pos & { color: Color })[], from: Pos, theme: ThemeDef, calm: boolean): void {
    const worth = this.state.colorPoints;
    for (const p of cells) {
      const at = this.at(p);
      const delay = calm ? 0 : (Math.hypot(at.x - from.x, at.y - from.y) / this.cell) * 22;
      this.add(calm ? 160 : 260, (c, t) => {
        const s = this.cell - GAP;
        const k = calm ? 1 : 1 + 0.15 * Math.sin(Math.min(t * 3, 1) * Math.PI) - easeOut(t) * 0.85;
        c.globalAlpha = 1 - t * t;
        tile(c, theme, this.board.hex, p.color, at, s * k, worth, s);
      }, delay);
      if (calm) continue;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 0.6 + Math.random() * 1.3;
        const r = 0.05 + Math.random() * 0.07;
        this.add(480, (c, t) => {
          if (t === 0) return;
          c.globalAlpha = 1 - t;
          c.fillStyle = theme.blockColors[p.color - 1];
          c.beginPath();
          c.arc(at.x + Math.cos(a) * v * easeOut(t) * this.cell, at.y + (Math.sin(a) * v * easeOut(t) + t * t * 0.9) * this.cell, r * this.cell, 0, Math.PI * 2);
          c.fill();
        }, delay + 60);
      }
    }
  }

  /** `x`, `y`: tahta içinde piksel. */
  private label(text: string, x: number, y: number, size: number, life: number): void {
    this.add(life, (c, t) => {
      const px = this.cell * size;
      c.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      c.font = `800 ${px}px ui-rounded, "Segoe UI", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const half = c.measureText(text).width / 2 + 6;
      const cx = Math.min(Math.max(x, half), this.width - half);
      const rise = reducedMotion() ? 0 : easeOut(t) * this.cell * 0.6;
      const cy = Math.max(y - rise, px * 0.75);
      c.lineWidth = px * 0.22;
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(20,8,16,.85)';
      c.strokeText(text, cx, cy);
      c.fillStyle = '#fff';
      c.fillText(text, cx, cy);
    });
  }

  private add(life: number, draw: Effect['draw'], delay = 0): void {
    this.effects.push({ start: performance.now() + delay, life, draw });
  }

  /** Hücre merkezinin tahta içindeki yeri (piksel). */
  private at(p: Pos): Pos { return toScreen(this.view, this.board.hex, p); }

  private box(c: CanvasRenderingContext2D, p: Pos): void { 
    c.beginPath();
    addCell(c, this.board.hex, this.at(p), this.cell - GAP, Math.max(0.16, this.theme.radius));
    c.fill();
  }

  private invalidate(): void {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  }

  private draw(): void {
    if (!this.width) return;
    const { c, state, theme, ghost, board } = this;
    const now = performance.now();
    c.clearRect(0, 0, this.width, this.width);
    paintEmpty(c, board, theme, this.view, this.width);
    for (const p of board.cells) {
      const color = state.board[p.y * state.size + p.x];
      if (color) tile(c, theme, board.hex, color, this.at(p), this.cell - GAP, state.colorPoints);
    }
    if (ghost) {
      c.globalAlpha = 0.55;
      for (const p of getShapeCells(ghost.piece.shape)) tile(c, theme, board.hex, ghost.piece.color, this.at({ x: ghost.x + p.x, y: ghost.y + p.y }), this.cell - GAP, state.colorPoints);
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(255,255,255,.38)';
      for (const p of ghost.preview.cells) this.box(c, p);
    }

    this.effects = this.effects.filter((e) => now < e.start + e.life);
    for (const e of this.effects) {
      c.save();
      e.draw(c, Math.max(0, (now - e.start) / e.life));
      c.restore();
    }
    if (this.effects.length) this.invalidate();
  }
}
