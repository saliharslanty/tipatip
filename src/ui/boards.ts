import { boardOf, LEVELS, type BoardKind, type Level } from '../core/index.ts';
import { paintBoard } from '../render/board.ts';
import type { ThemeDef } from '../render/themes.ts';
import { BOARD_GROUPS, type Choice } from './board-names.ts';
import { $, closeDialog, fmt, onDismiss, setText } from './screens.ts';

interface PickerOptions {
  choice: Choice;
  theme: ThemeDef;
  /** Bu seçimin rekoru; 0: yok. */
  best: (c: Choice) => number;
  note: string;
  button: string;
  onPick: (c: Choice) => void;
  onCancel?: () => void;
}

let open: PickerOptions | null = null;
let choice: Choice = { kind: 'kare', level: 'orta' };
const PREVIEW = 168;

const dialog = (): HTMLDialogElement => $<HTMLDialogElement>('#boards');
const levelInput = (l: Level): HTMLInputElement => $<HTMLInputElement>(`#boards input[value=${l}]`);

function mark(): void {
  document.querySelectorAll<HTMLElement>('[data-board]').forEach((b) => {
    const kind = b.dataset.board as BoardKind;
    const best = open!.best({ kind, level: choice.level });
    b.setAttribute('aria-pressed', String(kind === choice.kind));
    b.querySelector('small')!.textContent = best ? fmt(best) : '';
  });
}

export function openBoards(o: PickerOptions): void {
  open = o;
  choice = { ...o.choice };
  levelInput(choice.level).checked = true;
  $('#board-list').replaceChildren(...BOARD_GROUPS.flatMap(([title, boards]) => {
    const h = document.createElement('h3');
    h.textContent = title;
    return [h, ...boards.map(([kind, name]) => {
      const b = document.createElement('button');
      b.className = 'theme';
      b.dataset.board = kind;
      const cv = document.createElement('canvas');
      cv.width = cv.height = PREVIEW;
      paintBoard(cv.getContext('2d')!, { kind, size: boardOf({ kind }).size }, o.theme, PREVIEW);
      b.append(cv, name, document.createElement('small'));
      b.addEventListener('click', () => { choice.kind = kind; mark(); });
      return b;
    })];
  }));
  mark();
  setText('#boards-note', o.note);
  setText('#boards-ok', o.button);
  if (!dialog().open) dialog().showModal();
  document.querySelector(`[data-board=${choice.kind}]`)!.scrollIntoView({ block: 'center' });
}

function cancel(): void {
  const o = open;
  open = null;
  o?.onCancel?.();
}

export function setupBoards(): void {
  for (const l of LEVELS) levelInput(l).addEventListener('change', () => { choice.level = l; mark(); });
  $('#boards-ok').addEventListener('click', () => {
    const o = open;
    open = null;
    closeDialog(dialog());
    o?.onPick(choice);
  });
  $('#boards-cancel').addEventListener('click', () => {
    closeDialog(dialog());
    cancel();
  });
  onDismiss(dialog(), cancel);
}
