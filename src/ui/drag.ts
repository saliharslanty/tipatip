import { canPlace, previewMove, type GameState, type Pos, type Slot } from '../core/index.ts';
import { drawPiece, pieceBox, reducedMotion, type BoardView } from '../render/board.ts';
import type { ThemeDef } from '../render/themes.ts';

interface Options {
  slots: HTMLElement[];
  board: BoardView;
  current: () => { state: GameState; theme: ThemeDef };
  /** Şu an parça alınabilir mi (online modda yalnız sıra bizdeyken). */
  enabled: () => boolean;
  onStart: () => void;
  onDrop: (slot: Slot, x: number, y: number) => void;
  /** Parça yere konmadan bırakıldı. */
  onCancel: () => void;
}

/** Dokunmatikte parça parmağın üstünde durur, parmak tahtayı kapatmaz. */
const TOUCH_LIFT = 56;
/** Ekranın altına bu kadar yaklaşınca kaldırma azalır; yoksa yatay telefonda son satıra ulaşılamaz. */
const LIFT_FADE = 120;
/** Bırakılan yer uygun değilse en çok bu kadar hücre uzağa yapışır. */
const SNAP = 0.95;

export function setupDrag({ slots, board, current, enabled, onStart, onDrop, onCancel }: Options): { cancel: () => void } {
  const float = document.createElement('canvas');
  float.className = 'float';
  float.hidden = true;
  document.body.append(float);

  let active: { slot: Slot; el: HTMLElement; id: number; w: number; h: number; touch: boolean; target: Pos | null; left: number; top: number } | null = null;

  function move(e: PointerEvent): void {
    if (!active || e.pointerId !== active.id) return;
    active.left = e.clientX - active.w / 2;
    const lift = TOUCH_LIFT * Math.min(1, Math.max(0, innerHeight - e.clientY) / LIFT_FADE);
    active.top = active.touch ? e.clientY - lift - active.h : e.clientY - active.h / 2;
    float.style.transform = `translate(${active.left}px, ${active.top}px)`;
    const { state } = current();
    const { slot } = active;
    const hit = board.near(state.tray[slot]!.shape, active.left, active.top).find((p) => p.d < SNAP && canPlace(state, slot, p.x, p.y));
    const t = hit ? { x: hit.x, y: hit.y } : null;
    active.target = t;
    board.setGhost(t && { piece: state.tray[slot]!, ...t, preview: previewMove(state, slot, t.x, t.y) });
  }

  function end(drop: boolean): void {
    if (!active) return;
    const { slot, el, id, target, left, top } = active;
    active = null;
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    board.setGhost(null);
    const done = (): void => { if (!active) float.hidden = true; if (active?.el !== el) el.classList.remove('lifted'); };
    if (drop && target) {
      done();
      onDrop(slot, target.x, target.y);
      return;
    }
    onCancel();
    if (reducedMotion()) return done();
    const r = el.getBoundingClientRect();
    const to = `translate(${r.left + r.width / 2 - float.clientWidth / 2}px, ${r.top + r.height / 2 - float.clientHeight / 2}px) scale(.5)`;
    const anim = float.animate([{ transform: `translate(${left}px, ${top}px)` }, { transform: to }], { duration: 140, easing: 'ease-out' });
    anim.onfinish = anim.oncancel = done;
  }

  slots.forEach((el, i) => {
    el.addEventListener('pointerdown', (e) => {
      const { state, theme } = current();
      const piece = state.tray[i];
      if (active || !piece || state.over || e.button !== 0 || !enabled()) return;
      e.preventDefault();
      float.getAnimations().forEach((a) => a.cancel());
      const { w, h } = pieceBox(piece.shape);
      active = { slot: i as Slot, el, id: e.pointerId, w: w * board.cell, h: h * board.cell, touch: e.pointerType !== 'mouse', target: null, left: 0, top: 0 };
      el.setPointerCapture(e.pointerId);
      el.classList.add('lifted');
      drawPiece(float, piece, theme, board.cell, state.colorPoints);
      float.hidden = false;
      onStart();
      move(e);
    });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', (e) => { if (active?.id === e.pointerId) { move(e); end(true); } });
    el.addEventListener('pointercancel', (e) => { if (active?.id === e.pointerId) end(false); });
    el.addEventListener('lostpointercapture', (e) => { if (active?.id === e.pointerId) end(false); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  addEventListener('resize', () => end(false));
  addEventListener('blur', () => end(false));
  return { cancel: () => end(false) };
}
