import { seenBy } from '../core/index.ts';
import { createRoom, onlineReady, type RoomError } from '../net/client.ts';
import { cleanName, isRoomCode, type Duration, type PlayerCount, type PlayerView, type RoomMode, type RoomOptions, type TurnLimit } from '../net/protocol.ts';
import type { Session } from '../net/session.ts';
import { choiceLabel } from './board-names.ts';
import { paintBoard } from '../render/board.ts';
import type { ThemeDef } from '../render/themes.ts';
import { $, closeDialog, fmt, setText } from './screens.ts';
import { canShare, copyPlain, shareText, siteUrl } from './share.ts';
import { loadName, loadRoom, saveName, saveRoom } from './storage.ts';

const dialog = (id: string): HTMLDialogElement => $<HTMLDialogElement>(id);
export const spaced = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

const ERRORS: Record<RoomError, string> = {
  yok: 'Bu numarada açık bir oda yok.',
  dolu: 'Bu oda dolu.',
  basladi: 'Bu odada oyun başlamış.',
  isim: 'Önce adını yaz.',
  hiz: 'Çok fazla deneme oldu. Bir dakika sonra yeniden dene.',
  hamle: 'Hamle kabul edilmedi.',
  mesaj: 'Biraz yavaş, çok sık yazdın.',
  istek: 'Bir sorun oldu, yeniden dene.',
  baglanti: 'Sunucuya ulaşılamadı. İnternetini denetle.',
  pencere: 'Bu oda başka bir pencerede açıldı.',
};
export const errorText = (e: RoomError): string => ERRORS[e];

/** Menüdeki Online kartı. */
export function renderOnlineCard(): void {
  const room = loadRoom();
  const open = onlineReady && navigator.onLine;
  $('#online').setAttribute('aria-disabled', String(!open));
  setText('#online-note', !onlineReady ? 'Yakında: oda kur, arkadaşlarınla oyna' : !navigator.onLine ? 'İnternet bağlantısı yok'
    : room ? `Odaya dön: ${spaced(room.code)}` : 'Oda kur, arkadaşınla birlikte oyna');
}

const field = (id: string): HTMLInputElement => $<HTMLInputElement>(id);
function showError(text: string): void {
  setText('#online-error', text);
  if (text) $('#online-error').scrollIntoView({ block: 'nearest' });
}

export function openOnline(code = '', error: RoomError | null = null): void {
  const room = loadRoom();
  const resume = $('[data-online=resume]');
  resume.hidden = !room;
  resume.textContent = room ? `Odaya dön: ${spaced(room.code)}` : '';
  field('#online-name').value = loadName();
  field('#online-code').value = code && spaced(code);
  showError(error ? ERRORS[error] : '');
  setBusy(false);
  const d = dialog('#online-dialog');
  if (!d.open) d.showModal();
}

function setBusy(on: boolean): void {
  document.querySelectorAll<HTMLButtonElement>('[data-online]').forEach((b) => { b.disabled = on; });
}

interface Options {
  /** Yeni odanın teması menüdeki seçimden, tahtası son oynanandan gelir; kurucu odada değiştirebilir. */
  theme: () => Pick<RoomOptions, 'themeSeed' | 'themePick' | 'kind' | 'level'>;
  join: (code: string, name: string, token: string | null) => void;
}

const pickedMode = (): RoomMode => document.querySelector<HTMLInputElement>('input[name=mode]:checked')!.value as RoomMode;
const MODE_NOTES: Record<RoomMode, string> = {
  ortak: 'Tek tahtada sırayla oynarsınız, puan ortaktır.',
  rakip: 'Herkes kendi tahtasında, aynı anda oynar. En yüksek puan kazanır.',
  duello: 'Tek tahtada sırayla oynarsınız. Patlatan bir daha oynar, koyamayan elenir, son kalan kazanır.',
};
function showMode(): void {
  const rival = pickedMode() === 'rakip';
  $('#duration').hidden = !rival;
  $('#turn-limit').hidden = rival;
  setText('#mode-note', MODE_NOTES[pickedMode()]);
}

export function setupOnline({ theme, join }: Options): void {
  const enter = (code: string, token: string | null): void => {
    closeDialog(dialog('#online-dialog'));
    join(code, loadName(), token);
  };
  const name = (): string => {
    const n = cleanName(field('#online-name').value);
    if (n) saveName(n);
    else {
      showError(ERRORS.isim);
      field('#online-name').focus();
    }
    return n;
  };
  const actions: Record<string, () => Promise<void> | void> = {
    resume: () => {
      const room = loadRoom();
      if (room) enter(room.code, room.token);
    },
    create: async () => {
      if (!name()) return;
      setBusy(true);
      showError('');
      const picked = (group: string): number => Number(document.querySelector<HTMLInputElement>(`input[name=${group}]:checked`)!.value);
      const r = await createRoom({ mode: pickedMode(), duration: picked('duration') as Duration, turnLimit: picked('turn') as TurnLimit, players: picked('players') as PlayerCount, ...theme() });
      setBusy(false);
      if ('error' in r) return showError(ERRORS[r.error]);
      // Beklerken pencere kapatıldıysa odaya girilmez; boş oda kendiliğinden silinir.
      if (dialog('#online-dialog').open) enter(r.code, null);
    },
    join: () => {
      if (!name()) return;
      const code = field('#online-code').value.replace(/\D/g, '');
      if (!isRoomCode(code)) {
        showError('Oda numarası 6 rakamdır.');
        return field('#online-code').focus();
      }
      const room = loadRoom();
      enter(code, room?.code === code ? room.token : null);
    },
  };
  document.querySelectorAll('input[name=mode]').forEach((i) => i.addEventListener('change', showMode));
  showMode();
  document.querySelectorAll<HTMLElement>('[data-online]').forEach((b) => b.addEventListener('click', () => void actions[b.dataset.online!]()));
  field('#online-code').addEventListener('input', (e) => {
    const digits = (e.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6);
    (e.target as HTMLInputElement).value = digits.length > 3 ? spaced(digits) : digits;
  });
  field('#online-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') void actions.join(); });
  addEventListener('online', renderOnlineCard);
  addEventListener('offline', renderOnlineCard);
}

/** Çıkılan ya da kapanan oda bir daha önerilmez. */
export const forgetRoom = (code: string): void => { if (loadRoom()?.code === code) saveRoom(null); };

const inviteText = (code: string): string => {
  const url = siteUrl(`?oda=${code}`);
  return `Tıpatıp'ta birlikte oynayalım! Oda numarası: ${spaced(code)}${url && `\n${url}`}`;
};

interface LobbyOptions {
  room: () => Session | null;
  /** Temanın ekranda görünen adı. */
  themeName: (pick: string | null) => string;
  openThemes: () => void;
  openBoards: () => void;
}
let themeName: LobbyOptions['themeName'] = () => '';

export function setupLobby(o: LobbyOptions): void {
  const code = (): string => o.room()?.code ?? '';
  themeName = o.themeName;
  $('#lobby-theme').addEventListener('click', o.openThemes);
  $('#lobby-board').addEventListener('click', o.openBoards);
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = field('#chat-text');
    // Gönderilemezse yazı silinmez.
    if (input.value.trim() && o.room()?.send({ t: 'chat', text: input.value })) input.value = '';
    input.focus();
  });
  const b = $('#invite');
  b.addEventListener('click', async () => {
    if (canShare()) return void shareText(inviteText(code()));
    b.textContent = (await copyPlain(inviteText(code()))) ? 'Davet kopyalandı' : 'Kopyalanamadı, numarayı söyle';
    setTimeout(() => { b.textContent = 'Davet gönder'; }, 2000);
  });
}

export function showChat(s: Session): void {
  const list = $('#chat-list');
  list.replaceChildren(...s.chat.map((c) => {
    const p = document.createElement('p');
    p.className = c.me ? 'me' : '';
    const name = document.createElement('b');
    name.textContent = `${c.name}:`;
    p.append(name, ` ${c.text}`);
    return p;
  }));
  list.hidden = !s.chat.length;
  list.scrollTop = list.scrollHeight;
}

function playerRow(p: PlayerView, i: number, s: Session): HTMLElement {
  const li = document.createElement('li');
  const tags = [i === s.view!.you && 'sen', i === s.view!.host && 'kurucu', !p.online && 'bağlantı yok'].filter(Boolean);
  li.append(p.name);
  if (tags.length) {
    const small = document.createElement('small');
    small.textContent = tags.join(', ');
    li.append(small);
  }
  return li;
}

/** Lobiyi günceller, kapalıysa açar. */
export function showLobby(s: Session): void {
  const v = s.view;
  setText('#lobby-code', spaced(s.code));
  const players = v?.players ?? [];
  $('#lobby-players').replaceChildren(...players.map((p, i) => playerRow(p, i, s)));
  const ready = players.length > 1 && players.every((p) => p.online);
  const host = v?.players[v.host]?.name ?? '';
  const missing = v ? (v.options.players ?? 2) - players.length : 0;
  $('#lobby [data-act=start]').hidden = !ready || !s.isHost;
  const theme = $<HTMLButtonElement>('#lobby-theme');
  theme.hidden = !v;
  // Kurucu olmayan temayı görür ama değiştiremez.
  theme.disabled = !s.isHost;
  theme.textContent = v ? `Tema: ${themeName(v.options.themePick)}${s.isHost ? ' (değiştir)' : ''}` : '';
  const board = $<HTMLButtonElement>('#lobby-board');
  const old = players.filter((p) => p.old).map((p) => p.name);
  board.hidden = !v?.options.kind;
  board.disabled = !s.isHost || old.length > 0;
  board.textContent = v ? `Tahta: ${choiceLabel({ ...v.options, size: !s.rival && !s.duel && players.length > 2 ? 10 : 8 })}${board.disabled ? '' : ' (değiştir)'}` : '';
  $('#lobby-old').hidden = board.hidden || !old.length;
  setText('#lobby-old', `${listNames(old)} eski sürümü kullanıyor; bu yüzden takım oyunu ve Kare tahta oynanır.`);
  $('#invite').hidden = missing <= 0;
  $('#chat').hidden = players.length < 2 && !s.chat.length;
  const { turnLimit = 0, duration = 0 } = v?.options ?? {};
  const turn = !v ? '' : s.rival ? `Rekabetçi, ayrı tahta, ${duration ? `${duration / 60} dk` : 'süresiz'}. ` : `${s.duel ? 'Rekabetçi, aynı tahta' : 'Takım oyunu'}, hamle süresi ${turnLimit ? `${turnLimit} sn` : 'yok'}. `;
  setText('#lobby-note', !s.up ? 'Bağlanıyor…' : turn + (players.length < 2 ? `${missing} kişi bekleniyor.` : !ready ? `${players.filter((p) => !p.online).map((p) => p.name).join(', ')} bağlantısı bekleniyor.`
    : missing > 0 ? `${missing} kişi daha bekleniyor.${s.isHost ? ' İstersen şimdi başlat.' : ''}` : s.isHost ? 'Herkes hazır!' : `${host} oyunu başlatacak.`));
  const d = dialog('#lobby');
  if (!d.open) {
    field('#chat-text').value = '';
    d.showModal();
    showChat(s);
  }
}

/** "Ali, Veli ve Can" */
export const listNames = (names: string[]): string => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ve ${names.at(-1)}`;

export interface Status { label: string; value: string; mine: boolean }

/** Oyun ekranının sağ üst köşesi: sıra kimde, ne kadar süre kaldı. */
export function turnStatus(s: Session): Status {
  const v = s.view!;
  const secs = (ms: number): string => String(Math.ceil(s.remaining(ms) / 1000));
  if (!s.up) return { label: 'Bağlantı yok', value: '…', mine: false };
  if (s.rival) {
    if (v.leftMs === null) return { label: 'Süresiz', value: s.game!.over ? 'Bitti' : 'Oyna', mine: false };
    const t = Math.ceil(s.remaining(v.leftMs) / 1000);
    return { label: 'Kalan süre', value: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, mine: t <= 30 };
  }
  const left = v.leftMs === null ? '' : secs(v.leftMs);
  if (s.myTurn) return { label: 'Sıra sende', value: left || 'Oyna', mine: true };
  const turn = v.players[s.game!.turn];
  const gone = !turn.online && !turn.away ? turn : null;
  if (gone && v.phase === 'playing') return { label: `${gone.name} koptu`, value: secs(gone.graceMs), mine: false };
  return { label: turn.name, value: left || 'oynuyor', mine: false };
}

/** Aynı tahtada yarışta bütün oyuncular: puan, sıra, elenen. */
function renderDuel(s: Session): void {
  const { players, you } = s.view!;
  const game = s.game!;
  $('#rivals').replaceChildren(...players.map((p, i) => {
    const card = document.createElement('div');
    const out = !!game.hands![i].out;
    card.className = 'rival-card';
    card.classList.toggle('turn-now', !out && !game.over && game.turn === i);
    card.classList.toggle('out', out);
    const name = document.createElement('span');
    name.textContent = i === you ? 'Sen' : p.name;
    const points = document.createElement('b');
    points.textContent = out ? 'elendi' : fmt(seenBy(game, i).score);
    card.append(name, points);
    return card;
  }));
}

/** Rekabetçide rakiplerin küçük, canlı tahtaları. */
export function renderRivals(s: Session, theme: ThemeDef): void {
  if (s.duel) return renderDuel(s);
  const { players, you } = s.view!;
  const { kind, size, score } = s.game!;
  const best = Math.max(score, ...players.map((p, i) => (i === you ? 0 : p.rival!.score)));
  $('#rivals').replaceChildren(...players.flatMap((p, i) => {
    if (i === you) return [];
    const rival = p.rival!;
    const card = document.createElement('div');
    card.className = 'rival-card';
    card.classList.toggle('lead', rival.score > 0 && rival.score === best);
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.round(48 * Math.min(window.devicePixelRatio || 1, 3));
    paintBoard(cv.getContext('2d')!, { kind, size, board: rival.board }, theme, cv.width);
    const text = document.createElement('div');
    const line = (tag: 'span' | 'b' | 'small', value: string): void => {
      const el = document.createElement(tag);
      el.textContent = value;
      text.append(el);
    };
    line('span', p.name);
    line('b', fmt(rival.score));
    const state = p.away ? 'çıktı' : rival.over ? 'bitirdi' : p.online ? '' : 'koptu';
    if (state) line('small', state);
    card.append(cv, text);
    return [card];
  }));
}
