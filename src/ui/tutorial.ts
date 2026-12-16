import { boardOf, canPlace, type GameState } from '../core/index.ts';
import { drawPiece, pieceBox, reducedMotion, type BoardView } from '../render/board.ts';
import type { ThemeDef } from '../render/themes.ts';
import { finishTutorial, tutorialDone } from './storage.ts';
import { $, slots, toast } from './screens.ts';

const ghost = document.createElement('canvas');
ghost.className = 'float demo';
ghost.hidden = true;
document.body.append(ghost);
let step = 0;

const tip = (): HTMLElement => $('#tip');

/** İlk oyunda parçanın nereye sürükleneceğini canlı gösterir. */
export function startTutorial(s: GameState, theme: ThemeDef, board: BoardView): void {
  if (tutorialDone() || s.moveCount) return stopTutorial(false);
  step = 1;
  tip().hidden = false;
  showDemo(s, theme, board);
}

export function showDemo(s: GameState, theme: ThemeDef, board: BoardView): void {
  const piece = s.tray[0];
  if (step !== 1 || !piece || reducedMotion()) return;
  const { w, h } = pieceBox(piece.shape);
  // Tahtanın alt ortasına en yakın uygun yer.
  const area = board.canvas.getBoundingClientRect();
  const aim = { x: area.left + area.width / 2 - (w * board.cell) / 2, y: area.bottom - h * board.cell };
  const to = boardOf(s).cells.filter((c) => canPlace(s, 0, c.x, c.y)).map((c) => board.corner(piece.shape, c))
    .sort((p, q) => Math.hypot(p.x - aim.x, p.y - aim.y) - Math.hypot(q.x - aim.x, q.y - aim.y))[0];
  if (!to) return;
  drawPiece(ghost, piece, theme, board.cell);
  ghost.hidden = false;
  const from = slots[0].getBoundingClientRect();
  const a = `translate(${from.left + from.width / 2 - (w * board.cell) / 2}px, ${from.top + from.height / 2 - (h * board.cell) / 2}px)`;
  const b = `translate(${to.x}px, ${to.y}px)`;
  ghost.getAnimations().forEach((q) => q.cancel());
  ghost.animate([
    { transform: `${a} scale(.5)`, opacity: 0 },
    { transform: `${a} scale(1)`, opacity: 0.85, offset: 0.15 },
    { transform: b, opacity: 0.85, offset: 0.6 },
    { transform: b, opacity: 0.85, offset: 0.8 },
    { transform: b, opacity: 0 },
  ], { duration: 2400, iterations: Infinity, easing: 'ease-in-out' });
}

export function hideDemo(): void {
  ghost.getAnimations().forEach((q) => q.cancel());
  ghost.hidden = true;
}

export function stopTutorial(done: boolean): void {
  hideDemo();
  tip().hidden = true;
  if (done && step === 1) finishTutorial();
  step = 0;
}

/** İlk hamleden sonra ikinci ve son bilgi. */
export function tutorialPlaced(): void {
  if (step !== 1) return;
  stopTutorial(true);
  toast('Şimdi bir sırayı doldur, patlasın!', 3200);
}
