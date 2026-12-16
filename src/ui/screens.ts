import { canPlaceAnywhere, comboStatus, RULES, turnsOf, type Color, type GameState, type Slot } from '../core/index.ts';
import { drawPiece, pieceBox } from '../render/board.ts';
import { art, loadTheme } from '../render/art.ts';
import { blockSprite } from '../render/block.ts';
import { CATEGORIES, THEMES, type ThemeDef } from '../render/themes.ts';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`Öğe yok: ${sel}`);
  return el;
};
export const fmt = (n: number): string => n.toLocaleString('tr-TR');

export const slots: HTMLElement[] = Array.from({ length: 4 }, (_, i) => {
  const el = document.createElement('div');
  el.className = 'slot';
  el.style.setProperty('--i', String(i));
  el.append(document.createElement('canvas'));
  $('#tray').append(el);
  return el;
});

export function showScreen(id: 'menu' | 'game'): void {
  $('#menu').hidden = id !== 'menu';
  $('#game').hidden = id !== 'game';
  $('#toast').classList.remove('show');
}

export function renderMenu(saved: GameState | null, theme: ThemeDef): void {
  $('#solo-note').textContent = saved ? `Devam et: ${fmt(saved.score)} puan` : 'İnternetsiz, tek başına';
  $('#fresh').hidden = !saved;
  // Yerine tam oturan parça: adın anlamı.
  drawPiece($<HTMLCanvasElement>('#hero-piece'), { shape: 't-0', color: 3 }, theme, 40);
  const base = $<HTMLCanvasElement>('#hero-base');
  drawPiece(base, { shape: 'dikdortgen-0', color: 1 }, theme, 40);
  const c = base.getContext('2d')!;
  for (const [x, y] of [[0, 0], [1, 0], [2, 0], [1, 1]]) c.clearRect(x * 40, y * 40, 40, 40);
}

export const setText = (sel: string, text: string): void => { $(sel).textContent = text; };

/** Oyun ekranının sağ üst köşesi: rekor, kalan hamle ya da hedef. */
export function renderSide(label: string, value: string, met = false): void {
  setText('#side-label', label);
  setText('#side-value', value);
  $('#side-value').classList.toggle('target-met', met);
}

export function renderBest(label: string, best: number): void {
  setText('#best-label', label);
  setText('#best', fmt(best));
}

export function renderTray(s: GameState, theme: ThemeDef, fresh: readonly number[] = []): void {
  slots.forEach((el, i) => {
    const piece = s.tray[i];
    const cv = el.firstElementChild as HTMLCanvasElement;
    el.classList.toggle('empty', !piece);
    el.classList.toggle('nofit', !!piece && !canPlaceAnywhere(s, i));
    el.classList.remove('new');
    cv.hidden = !piece;
    if (!piece) return;
    const { w, h } = pieceBox(piece.shape);
    drawPiece(cv, piece, theme, Math.min((el.clientWidth - 12) / Math.max(w, h, 3.2), 30), s.colorPoints);
    if (fresh.includes(i)) {
      void el.offsetWidth;
      el.classList.add('new');
    }
  });
}

export function renderHud(s: GameState): void {
  $('#score').textContent = fmt(s.score);
  const combo = comboStatus(s);
  const badge = $('#combo');
  badge.classList.toggle('on', !!combo && !s.over);
  if (combo) {
    badge.querySelector('span')!.textContent = `Kombo ×${combo.next}`;
    badge.querySelectorAll('i').forEach((dot, i) => dot.classList.toggle('left', i < combo.left));
    badge.setAttribute('aria-label', `Sıradaki patlama ${combo.next} kat puan, ${combo.left} hamle içinde`);
  }
  disarm();
}

export type BonusId = 'joker' | 'undo' | 'turn';
export const BONUS_EVERY: Record<BonusId, number> = { joker: RULES.jokerEvery, undo: RULES.undoEvery, turn: RULES.turnEvery };
const BONUS_NAME: Record<BonusId, string> = { joker: 'Joker', undo: 'Geri al', turn: 'Çevir' };

/** Alttaki bonuslar: kalan hak ve sonrakine kalan puan. `can`: şimdi kullanılabilir. */
export function renderBonuses(s: GameState, can: Record<BonusId, boolean>): void {
  const counts: Record<BonusId, number | undefined> = { joker: s.jokers, undo: s.past && s.bonus?.undo, turn: s.bonus?.turn };
  for (const id of Object.keys(counts) as BonusId[]) {
    const el = $(`#${id}`);
    const count = counts[id];
    el.hidden = count === undefined;
    if (count === undefined) continue;
    const every = BONUS_EVERY[id];
    const left = every - (s.score % every);
    const full = count >= RULES.maxBonus;
    el.style.setProperty('--p', String(full ? 100 : 100 - (left / every) * 100));
    el.setAttribute('aria-disabled', String(!can[id]));
    el.setAttribute('aria-label', `${BONUS_NAME[id]}: ${count} hak. ${full ? 'Dolu' : `${fmt(left)} puan sonra bir hak daha`}`);
    el.querySelector('b')!.textContent = String(count);
    if (!el.classList.contains('armed')) el.querySelector('small')!.textContent = full ? 'dolu' : `${fmt(left)} puan`;
  }
}

/** Resim yüklenirken de aynı yeri tutar; liste zıplamaz. */
function previewCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 184;
  cv.height = 124;
  return cv;
}

const preview = (t: ThemeDef): HTMLCanvasElement => {
  const cv = previewCanvas();
  const c = cv.getContext('2d')!;
  c.fillStyle = t.boardBg;
  c.fillRect(0, 0, 184, 124);
  const scene = art(`zemin-${t.id}`);
  // Manzaranın tanınan yeri resmin altındadır.
  if (scene) c.drawImage(scene, 0, scene.height * 0.64, scene.width, scene.width * 124 / 184, 0, 0, 184, 124);
  [1, 2, 0, 3, 4, 5].forEach((color, i) => {
    const x = 2 + (i % 3) * 60;
    const y = 2 + Math.floor(i / 3) * 60;
    if (color) c.drawImage(blockSprite(t, color as 1 | 2 | 3 | 4 | 5, 56), x + 2, y + 2);
    else {
      c.fillStyle = 'rgba(14,6,36,.45)';
      c.beginPath();
      c.roundRect(x + 2, y + 2, 56, 56, 56 * t.radius);
      c.fill();
    }
  });
  return cv;
};

const previews = new Map<string, HTMLCanvasElement>();

/** Tema listesi; `pick` null ise otomatik (karışık sıra). Yalnız açık türün kartları çizilir. */
export function renderThemes(pick: string | null, shown: ThemeDef, onPick: (id: string | null) => void): void {
  let picked = pick;
  const mark = (): void => $('#themes').querySelectorAll<HTMLElement>('[data-theme]').forEach((b) =>
    b.setAttribute('aria-pressed', String((b.dataset.theme || null) === picked)));
  const choose = (id: string | null) => (): void => { picked = id; onPick(id); mark(); };
  const button = (className: string, text: string, onClick: () => void, cv?: HTMLCanvasElement): HTMLButtonElement => {
    const b = document.createElement('button');
    b.className = className;
    b.append(...(cv ? [cv, text] : [text]));
    b.addEventListener('click', onClick);
    return b;
  };

  const auto = button('theme auto', 'Otomatik: temalar karışık gelir', choose(null));
  auto.dataset.theme = '';
  $('#theme-auto').replaceChildren(auto);

  const open = (category: string): void => {
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.tab === category)));
    $('#theme-list').replaceChildren(...THEMES.filter((t) => t.category === category).map((t) => {
      const b = button('theme', t.name, choose(t.id), previews.get(t.id) ?? previewCanvas());
      if (!previews.has(t.id)) void loadTheme(t.id).then(() => {
        const cv = preview(t);
        b.firstElementChild!.replaceWith(cv);
        // Yüklenemeyen resim saklanmaz; bölüm yeniden açılınca bir daha denenir.
        if (art(t.id)) previews.set(t.id, cv);
      });
      b.dataset.theme = t.id;
      return b;
    }));
    $('#theme-list').scrollTop = 0;
    mark();
  };
  const tabs = Object.entries(CATEGORIES).map(([id, name]) => {
    const b = button('tab', name, () => open(id));
    b.dataset.tab = id;
    return b;
  });
  $('#theme-tabs').replaceChildren(...tabs);
  open(shown.category);
}

/** Parça sığarken ilk dokunuş yalnız sorar; hak yanlışlıkla harcanmasın. */
export function arm(id: BonusId): void {
  disarm();
  const el = $(`#${id}`);
  el.classList.add('armed');
  el.querySelector('.name')!.textContent = 'Emin misin?';
  el.querySelector('small')!.textContent = '';
}
export function disarm(): void {
  for (const id of Object.keys(BONUS_NAME) as BonusId[]) {
    const el = $(`#${id}`);
    el.classList.remove('armed');
    el.querySelector('.name')!.textContent = BONUS_NAME[id];
  }
}

export function bonusWon(id: BonusId): void {
  const el = $(`#${id}`);
  el.classList.remove('won');
  void el.offsetWidth;
  el.classList.add('won');
}

/** Önce parça, sonra yön seçtirir. Çevrilince oynanacak yer bırakmayan yön soluktur. */
export function renderTurns(s: GameState, theme: ThemeDef, onPick: (slot: Slot, shape: string) => void): void {
  const button = (shape: string, color: Color, label: string, enabled: boolean, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    const cv = document.createElement('canvas');
    const { w, h } = pieceBox(shape);
    drawPiece(cv, { shape, color }, theme, Math.min(48 / Math.max(w, h), 18));
    b.className = 'turn';
    b.disabled = !enabled;
    b.setAttribute('aria-label', label);
    b.append(cv);
    b.addEventListener('click', onClick);
    return b;
  };
  const ways = $('#turn-ways');
  const pieces = s.tray.flatMap((piece, slot) => {
    if (!piece) return [];
    const turns = turnsOf(s, slot);
    const b = button(piece.shape, piece.color, `${slot + 1}. parça`, turns.some((q) => q.ok), () => {
      pieces.forEach((q) => q.setAttribute('aria-pressed', String(q === b)));
      setText('#turn-hint', 'Hangi yöne dönsün?');
      ways.replaceChildren(...turns.map(({ shape, ok }, i) => button(shape, piece.color, `${i + 1}. yön${ok ? '' : ', sığmıyor'}`, ok, () => onPick(slot as Slot, shape))));
    });
    return [b];
  });
  $('#turn-pieces').replaceChildren(...pieces);
  ways.replaceChildren();
  setText('#turn-hint', 'Hangi parça dönsün?');
}

const closedByUs = new WeakMap<HTMLDialogElement, number>();
/**
 * Pencereyi oyun kapatır. `close` olayı arka planda birikip geç gelebildiği için sayı tutulur:
 * böylece yalnız Esc ya da geri tuşuyla kapanan pencere `onDismiss` işini çalıştırır.
 */
export function closeDialog(d: HTMLDialogElement): void {
  if (!d.open) return;
  closedByUs.set(d, (closedByUs.get(d) ?? 0) + 1);
  d.close();
}
export function onDismiss(d: HTMLDialogElement, run: () => void): void {
  d.addEventListener('close', () => {
    const n = closedByUs.get(d) ?? 0;
    if (n) closedByUs.set(d, n - 1);
    // Haber geç geldiyse ve pencere bu arada yeniden açıldıysa yapılacak iş kalmamıştır.
    else if (!d.open) run();
  });
}

export interface Rank { name: string; score: number; me: boolean }
/** `ranks`: rekabetçide yüksek puandan düşüğe oyuncular. */
export interface OverText { title: string; note: string; share: string; again: boolean; boards: boolean; ranks?: Rank[] }
export function showOver(s: GameState, text: OverText): void {
  setText('#over-title', text.title);
  setText('#over-score', fmt(s.score));
  setText('#over-note', text.note);
  const list = $('#over-list');
  list.hidden = !text.ranks;
  list.replaceChildren(...(text.ranks ?? []).map((r) => {
    const li = document.createElement('li');
    li.classList.toggle('me', r.me);
    const b = document.createElement('b');
    b.textContent = fmt(r.score);
    li.append(r.name, b);
    return li;
  }));
  setText('#over [data-act=share]', text.share);
  $('#over [data-act=again]').hidden = !text.again;
  $('#over [data-act=boards]').hidden = !text.boards;
  $('#over [data-act=share]').classList.toggle('primary', !text.again);
  const d = $<HTMLDialogElement>('#over');
  if (!d.open) d.showModal();
}

let toastTimer = 0;
export function toast(text: string, ms = 1900): void {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), ms);
}
