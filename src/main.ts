import { applyMove, canTurn, canUndo, canUseJoker, isStuck, newGame, seenBy, standings, type GameEvent, type GameState, type Move } from './core/index.ts';
import { onlineReady } from './net/client.ts';
import { isRoomCode } from './net/protocol.ts';
import { Session } from './net/session.ts';
import { BoardView, reducedMotion } from './render/board.ts';
import { themeAt } from './render/order.ts';
import { loadTheme } from './render/art.ts';
import { applyTheme as applyColors, themeBackground, THEMES, type ThemeDef } from './render/themes.ts';
import { boardName, choiceLabel, choiceOf, type Choice } from './ui/board-names.ts';
import { openBoards, setupBoards } from './ui/boards.ts';
import { currentStreak, dailyTheme, dayKey, dayLabel, loadDaily, saveDaily, type Daily } from './ui/daily.ts';
import { setupDrag } from './ui/drag.ts';
import { feedback, hapticSupported, pauseAudio, pickUp, settings, unlockAudio, yourTurn } from './ui/feedback.ts';
import { isNative, onBack, syncBars } from './ui/native.ts';
import { errorText, forgetRoom, listNames, openOnline, renderOnlineCard, renderRivals, setupLobby, setupOnline, showChat, showLobby, turnStatus } from './ui/online.ts';
import {
  $, arm, bonusWon, BONUS_EVERY, closeDialog, disarm, fmt, onDismiss, renderBest, renderBonuses, renderHud, renderMenu, renderSide, renderThemes, renderTray, renderTurns, setText, showOver, showScreen, slots, toast,
  type BonusId, type OverText, type Rank,
} from './ui/screens.ts';
import {
  canShare, challengeQuery, copyText, downloadCard, parseChallenge, prepareCard, shareCard, siteUrl, type Card, type Challenge,
} from './ui/share.ts';
import {
  loadBest, loadChoice, loadGame, loadTarget, loadThemeIndex, loadThemePick, loadRivalBest, loadTeamBest, loadThemeSeed, loadToggle, saveBest, saveChoice, saveGame, saveRoom, saveTarget,
  saveRivalBest, saveTeamBest, saveThemeIndex, saveThemePick, saveToggle, tutorialDone, type Toggle,
} from './ui/storage.ts';
import { hideDemo, showDemo, startTutorial, stopTutorial, tutorialPlaced } from './ui/tutorial.ts';

const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];
const dialog = (id: string): HTMLDialogElement => $<HTMLDialogElement>(id);

let themeIndex = loadThemeIndex();
const themeSeed = loadThemeSeed(randomSeed);
let themePick = THEMES.some((t) => t.id === loadThemePick()) ? loadThemePick() : null;
settings.sound = loadToggle('sound');
settings.haptic = loadToggle('haptic');

let saved = loadGame();
/** Tekli oyun. Günlük bulmaca ayrı tutulur ve ayrı kaydedilir, biri öbürünü silmez. */
let solo: GameState = saved ?? newGame({ seed: randomSeed(), ...loadChoice(), bonus: true });
let daily: Daily | null = null;
/** Online oda; tekli ve günlük oyunun kayıtlarına dokunmaz. */
let room: Session | null = null;
let wasMyTurn = false;
/** Oyuncuların son bilinen bağlantı durumu; değişince haber verilir. */
let presence: ReadonlyMap<string, string> = new Map();
let challenge: Challenge | null = parseChallenge(location.search);
let endTimer = 0;
let armTimer = 0;
/** Rekabetçide oyunumuz rekorla mı bitti; sonuç öbürleri de bitirince gösterilir. */
let rivalRecord = false;
/** Açık duran oyun sonu ekranının yazıları; paylaşımdan dönünce aynısı gösterilir. */
let lastOver: OverText | null = null;

function applyTheme(t: ThemeDef): void {
  applyColors(t);
  syncBars(t);
  void loadTheme(t.id).then(() => {
    if (theme().id !== t.id) return;
    if (!$('#game').hidden) {
      board.redraw();
      renderTray(game(), t);
    } else renderMenu(saved, t);
    // Sıradaki tema, tahta boşalınca beklemeden açılsın.
    if (!room && !daily && !themePick) void loadTheme(themeAt(THEMES, themeSeed, themeIndex + solo.clears + 1).id);
  });
}

const game = (): GameState => room?.shown ?? daily?.state ?? solo;
const soloTheme = (): ThemeDef => THEMES.find((t) => t.id === themePick) ?? themeAt(THEMES, themeSeed, themeIndex + solo.clears);
/** İki oyuncu da aynı temayı görür: sıra odadan gelir. */
function roomTheme(s: GameState): ThemeDef {
  const { options, themeIndex: index } = room!.view!;
  return THEMES.find((t) => t.id === options.themePick) ?? themeAt(THEMES, options.themeSeed, index + s.clears);
}
const theme = (): ThemeDef => (room?.game ? roomTheme(room.game) : daily ? dailyTheme(daily) : soloTheme());
/** Bu oyun bitince ya da bırakılınca başlanacak tema. */
const nextTheme = (): number => themeIndex + solo.clears + 1;

function commitBest(): void {
  if (solo.score > loadBest(solo)) saveBest(solo, solo.score);
}

const board = new BoardView($<HTMLCanvasElement>('#board canvas'), game(), theme());
const drag = setupDrag({
  slots, board,
  current: () => ({ state: game(), theme: theme() }),
  enabled: () => !room || room.myTurn,
  onStart: () => { hideDemo(); pickUp(theme()); },
  onDrop: (slot, x, y) => play({ t: 'place', slot, x, y }),
  onCancel: () => { if (!$('#game').hidden) showDemo(game(), theme(), board); },
});

function openMenu(): void {
  clearTimeout(endTimer);
  clearTimeout(armTimer);
  drag.cancel();
  stopTutorial(false);
  // Önce bırakılır: kapanan bağlantının haberi oda pencerelerini yeniden açmasın.
  const old = room;
  room = null;
  old?.close();
  daily = null;
  $('#game').classList.remove('waiting');
  saved = loadGame();
  applyTheme(theme());
  showScreen('menu');
  renderMenu(saved, theme());
  setText('#theme-label', themePick ? theme().name : 'Tema: Otomatik');
  // Yarım oyun yoksa sıradaki oyunun, yani son seçilen tahtanın rekoru görünür.
  const next = saved ?? loadChoice();
  const { kind, level } = choiceOf(next);
  renderBest(`${boardName(kind)} rekoru${level === 'orta' ? '' : ` (${level})`}`, Math.max(loadBest(next), saved?.score ?? 0));
  renderOnlineCard();
  const today = loadDaily().state;
  const streak = currentStreak();
  setText('#daily-note', today.over ? `Bugün ${fmt(today.score)} puan${streak > 1 ? ` · ${streak} gün seri` : ''}`
    : today.moveCount ? `Devam et: ${today.moveCount}/${today.limit} hamle` : `${today.limit} hamle, herkese aynı parçalar`);
}

/** Şimdi kullanılabilen bonuslar. */
function usable(): Record<BonusId, boolean> {
  const s = game();
  const mine = !room || room.myTurn;
  return { joker: mine && canUseJoker(s), undo: room ? room.mayUndo : canUndo(s), turn: mine && canTurn(s) };
}

function renderCorner(): void {
  const s = game();
  renderBonuses(s, usable());
  if (room?.game) {
    const { label, value, mine } = turnStatus(room);
    const running = room.view!.phase !== 'over';
    const done = room.rival && s.over && running;
    $('#game').classList.toggle('waiting', !room.myTurn && running);
    $('#done').hidden = !done;
    if (done) {
      const left = room.view!.players.filter((p, i) => i !== room!.view!.you && !p.away && !p.rival!.over).map((p) => p.name);
      setText('#done', `Oyunun bitti: ${fmt(s.score)} puan. ${listNames(left)} oynuyor.`);
    }
    return running ? renderSide(label, value, mine) : room.duel ? renderSide('Puanın', fmt(s.score)) : renderSide('Rekor', fmt(Math.max(roomBest(s), s.score)));
  }
  const target = daily ? 0 : loadTarget(s.initialSeed);
  if (daily) renderSide('Hamle', `${s.moveCount}/${s.limit}`);
  else if (target) renderSide('Hedef', fmt(target), s.score > target);
  else renderSide('Rekor', fmt(Math.max(loadBest(s), s.score)));
}

/** Rakiplerin tahtaları; yalnız rekabetçide yer kaplar. */
function renderRivalStrip(): void {
  const on = !!room?.game && (room.rival || room.duel);
  $('#game').classList.toggle('rival', on);
  $('#game').classList.toggle('duel', on && room!.duel);
  $('#rivals').hidden = !on;
  if (on) renderRivals(room!, theme());
  else $('#done').hidden = true;
}

function openGame(): void {
  applyTheme(theme());
  showScreen('game');
  renderRivalStrip();
  board.clearEffects();
  board.set(game(), theme());
  board.resize();
  renderHud(game());
  renderTray(game(), theme(), [0, 1, 2, 3]);
  renderCorner();
  if (!room) startTutorial(game(), theme(), board);
  checkEnd(0);
}

/** Tahta seçtirir, sonra yeni tekli oyunu başlatır. */
function chooseBoard(onCancel?: () => void): void {
  openBoards({
    choice: loadChoice(), theme: theme(), best: loadBest, button: 'Başla', onCancel,
    note: loadGame() ? 'Yarım kalan oyunun silinecek.' : '',
    onPick: (c) => {
      saveChoice(c);
      startFresh(c);
    },
  });
}

function startFresh(c: Choice, seed = randomSeed(), target = 0): void {
  daily = null;
  commitBest();
  // İlk oyun ilk temayla başlar; sonrakiler bir sonrakiyle.
  if (saved || solo.moveCount) {
    themeIndex = nextTheme();
    saveThemeIndex(themeIndex);
  }
  solo = newGame({ seed, ...c, bonus: true });
  saveTarget(seed, target);
  saveGame(solo);
  openGame();
}

function openDaily(): void {
  daily = loadDaily();
  openGame();
}

function rivalRanks(): Rank[] {
  const { players, you } = room!.view!;
  if (room!.duel) return standings(room!.game!).map((i) => ({ name: players[i].name, score: seenBy(room!.game!, i).score, me: i === you }));
  return players.map((p, i) => ({ name: p.name, score: p.rival!.score, me: i === you })).sort((a, b) => b.score - a.score);
}

function overText(record: boolean): OverText {
  if (room) {
    const { players, host } = room.view!;
    const wait = room.isHost ? '' : ` Yeni oyunu ${players[host].name} başlatır.`;
    if (room.duel) {
      const ranks = rivalRanks();
      return { title: ranks[0].me ? 'Kazandın!' : `${ranks[0].name} kazandı`, ranks, share: 'Sonucu paylaş', again: room.isHost, boards: room.isHost && canPickBoard(), note: `Sona kalan kazanır · ${choiceLabel(game())}.${wait}` };
    }
    if (room.rival) {
      const ranks = rivalRanks();
      const won = ranks.filter((r) => r.score === ranks[0].score);
      return {
        title: !won.some((r) => r.me) ? `${listNames(won.map((r) => r.name))} kazandı` : won.length > 1 ? 'Berabere!' : 'Kazandın!', ranks, share: 'Sonucu paylaş', again: room.isHost, boards: room.isHost && canPickBoard(),
        note: `${record ? 'Yeni rekabet rekorun!' : `Rekabet rekorun ${fmt(loadRivalBest(game()))}`} · ${choiceLabel(game())}.${wait}`,
      };
    }
    return { title: record ? 'Yeni takım rekoru!' : 'Oyun bitti', note: `Takım rekoru ${fmt(loadTeamBest(game()))} · ${choiceLabel(game())}.${wait}`, share: 'Skorunuzu paylaş', again: room.isHost, boards: room.isHost && canPickBoard() };
  }
  if (daily) {
    const streak = currentStreak();
    return { title: 'Günün puanı', note: `${streak > 1 ? `${streak} gün üst üste! ` : ''}Yeni bulmaca gece yarısı gelir.`, share: 'Sonucunu paylaş', again: false, boards: false };
  }
  const target = loadTarget(solo.initialSeed);
  const title = target ? (solo.score > target ? 'Hedefi geçtin!' : 'Hedefe yetişemedin') : record ? 'Yeni rekor!' : 'Oyun bitti';
  return { title, note: `${target ? `Hedef ${fmt(target)}` : `Rekor ${fmt(loadBest(solo))}`} · ${choiceLabel(solo)}`, share: isNative ? 'Skorunu paylaş' : 'Arkadaşına meydan oku', again: true, boards: true };
}

function makeCard(): Card {
  const s = game();
  const points = fmt(s.score);
  const base = { state: s, theme: theme() };
  if (room) {
    const names = listNames(room.view!.players.map((p) => p.name));
    if (room.duel) return {
      ...base, title: names, detail: `Rekabetçi, aynı tahta · ${choiceLabel(s)} · ${s.moveCount} hamle`, url: siteUrl(),
      text: `Tıpatıp'ta aynı tahtada yarıştık, ${rivalRanks()[0].name} kazandı.`,
    };
    if (room.rival) return {
      ...base, title: names, detail: `Rekabetçi · ${choiceLabel(s)} · ${s.moveCount} hamle`, url: siteUrl(),
      text: `Tıpatıp'ta yarıştık: ${rivalRanks().map((r) => `${r.name} ${fmt(r.score)}`).join(', ')}.`,
    };
    return { ...base, title: names, detail: `Takım oyunu · ${choiceLabel(s)} · ${s.moveCount} hamle`, text: `${names} Tıpatıp'ta birlikte ${points} puan yaptı. Geçebilir misiniz?`, url: siteUrl() };
  }
  if (daily) {
    const streak = currentStreak();
    const label = `Günlük bulmaca · ${dayLabel(daily.day)}`;
    return { ...base, title: label, detail: `${s.moveCount} hamle${streak > 1 ? ` · ${streak} gün seri` : ''}`,
      text: `Tıpatıp ${label}\n${points} puan${streak > 1 ? ` · ${streak} gün seri` : ''}. Sen kaç yaparsın?`, url: siteUrl() };
  }
  return { ...base, title: isNative ? 'Tek oyunculu' : 'Meydan okuma', detail: `${choiceLabel(s)} · ${s.moveCount} hamle`,
    text: `Tıpatıp'ta ${points} puan yaptım (${choiceLabel(s)}). Geçebilir misin?`, url: siteUrl(challengeQuery({ seed: s.initialSeed, score: s.score, ...choiceOf(s) })) };
}

function checkEnd(delay: number, record = false): void {
  clearTimeout(endTimer);
  // Rekabetçide oyunu biten, öbürleri bitirene kadar bekler.
  if (game().over && room?.rival && room.view!.phase !== 'over') return;
  if (game().over) {
    const image = $<HTMLImageElement>('#share-image');
    const ready = prepareCard(makeCard()).then((url) => { image.src = url; }, () => {});
    endTimer = window.setTimeout(() => void ready.then(() => {
      if ($('#game').hidden || !game().over) return;
      lastOver = overText(record);
      showOver(game(), lastOver);
    }), delay);
  } else if (isStuck(game())) endTimer = window.setTimeout(() => {
    if (dialog('#stuck').open || dialog('#turns').open || !isStuck(game()) || (room && !room.myTurn)) return;
    for (const [id, can] of Object.entries(usable())) $(`#stuck [data-act=${id}]`).hidden = !can;
    setText('#stuck [data-act=give-up]', room?.duel ? 'Pes et' : 'Oyunu bitir');
    dialog('#stuck').showModal();
  }, delay);
}

function play(move: Move): void {
  // Tepsi değişir; elde tutulan parça boşta kalmasın.
  if (move.t !== 'place') drag.cancel();
  if (room) {
    if (!room.play(move) && !room.up) toast('Bağlantı yok, yeniden bağlanıyor');
    return;
  }
  const before = theme();
  const previous = game().score;
  const { state: next, events } = applyMove(game(), move);
  const record = !daily && next.over && next.score > loadBest(next);
  if (daily) {
    daily = { ...daily, state: next };
    saveDaily(daily);
  } else {
    solo = next;
    saveGame(solo);
    // Oyun bittikten sonra uygulama kapatılsa da sonraki oyun yeni temayla başlasın.
    if (solo.over) {
      saveThemeIndex(nextTheme());
      commitBest();
    }
    const target = loadTarget(solo.initialSeed);
    if (target && previous <= target && solo.score > target) toast('Hedefi geçtin!');
  }
  animate(next, events, before);
  if (move.t === 'place') tutorialPlaced();
  checkEnd(move.t === 'giveUp' ? 0 : 750, record);
}

/** Uygulanmış bir hamleyi gösterir; hamle bizden ya da arkadaştan gelmiş olabilir. */
function animate(next: GameState, events: GameEvent[], before: ThemeDef): void {
  renderCorner();
  const now = theme();
  board.set(next, now);
  board.play(events, before);
  feedback(events, before, $('#board'));
  let fresh: number[] = [];
  for (const e of events) {
    if (e.t === 'trayRefill') fresh = [0, 1, 2, 3];
    if (e.t === 'jokerUsed') fresh = e.slots;
    if (e.t === 'rotated') fresh = [e.slot];
    if (e.t === 'jokerEarned' && !e.capped) bonusWon('joker');
    if (e.t === 'bonusEarned' && !e.capped) bonusWon(e.kind);
    // Tahtayı boşaltan hamle geri alındıysa önceki tema döner.
    if (e.t === 'eliminated' && room && !next.over) toast(e.player === room.view!.you ? 'Elendin, öbürleri sürdürüyor' : `${room.view!.players[e.player].name} elendi`, 3000);
    if (e.t === 'undone' && now !== before) switchTheme(before, now);
    if (e.t === 'boardClear') {
      if (now !== before) switchTheme(before, now);
      toast(now === before ? 'Tahta tertemiz! +300' : `Tahta tertemiz! Yeni tema: ${now.name}`);
    }
  }
  renderHud(next);
  renderTray(next, now, fresh);
}

/** Yanıt beklemeyen pencereleri, kapanınca yapılacak işi çalıştırmadan kapatır. */
function dismiss(...ids: string[]): void {
  for (const id of ids) closeDialog(dialog(id));
}

/** Sunucu tahta seçimini biliyor ve odada eski uygulama yok. */
const canPickBoard = (): boolean => !!room?.view?.options.kind && !room.view.players.some((p) => p.old);

function roomBoards(button: string, after: () => void, onCancel?: () => void): void {
  const { options, players } = room!.view!;
  const { rival, duel } = room!;
  const size = players.length > 2 ? 10 : 8;
  openBoards({
    choice: choiceOf(options), theme: theme(), best: (c) => (duel ? 0 : rival ? loadRivalBest(c) : loadTeamBest({ ...c, size })), note: '', button, onCancel,
    onPick: (c) => {
      room?.send({ t: 'board', ...c });
      after();
    },
  });
}

const OWN_EVENTS: ReadonlySet<GameEvent['t']> = new Set(['trayRefill', 'jokerUsed', 'jokerEarned', 'bonusEarned', 'rotated']);

const roomBest = (s: GameState): number => (room!.rival ? loadRivalBest(s) : loadTeamBest(s));

function roomRecord(): boolean {
  const s = room!.game!;
  // Aynı tahtada yarışta puan kazananı belirlemez, rekor tutulmaz.
  if (!s.over || room!.duel || s.score <= roomBest(s)) return false;
  (room!.rival ? saveRivalBest : saveTeamBest)(s, s.score);
  return true;
}

function joinRoom(code: string, name: string, token: string | null): void {
  const old = room;
  room = null;
  old?.close();
  daily = null;
  wasMyTurn = false;
  presence = new Map();
  const s: Session = new Session(code, name, token, {
    joined: (t) => saveRoom({ code, token: t }),
    moved: (prev, events) => {
      if (!s.myTurn) drag.cancel();
      // Rakibin yenilenen parçası ve kazandığı hak bizim düğmelerimizi oynatmaz.
      const mine = !s.duel || prev.turn === s.view!.you;
      if (s.duel && mine && s.myTurn && events.some((e) => e.t === 'lines')) toast('Patlattın, bir daha oyna!');
      animate(s.shown!, mine ? events : events.filter((e) => !OWN_EVENTS.has(e.t)), roomTheme(prev));
      const record = roomRecord();
      if (s.rival) rivalRecord = record;
      checkEnd(750, record);
    },
    reset: () => {
      drag.cancel();
      dismiss('#themes', '#boards', '#lobby', '#over', '#share', '#stuck', '#turns', '#ask');
      lastOver = null;
      const record = roomRecord();
      rivalRecord = s.rival && record;
      openGame();
    },
    changed: () => roomChanged(s),
    chat: () => showChat(s),
    // Bildirim pencerenin arkasında kalırdı.
    tooChatty: () => setText('#lobby-note', errorText('mesaj')),
    ended: (e) => {
      if (room !== s) return;
      // Yalnız odaya artık girilemeyeceği kesinse unutulur.
      if (e === 'yok' || e === 'dolu' || e === 'basladi') forgetRoom(code);
      dismiss('#themes', '#boards', '#lobby', '#over', '#share', '#stuck', '#turns', '#ask');
      openMenu();
      if (e === 'pencere') toast(errorText(e));
      else openOnline(e === 'yok' ? '' : code, e);
    },
  });
  room = s;
  showLobby(s);
}

/** Oyuncular, sıra ya da aşama değişince ekranı odaya uydurur. */
function roomChanged(s: Session): void {
  if (room !== s) return;
  const v = s.view;
  if (!v || v.phase === 'lobby') {
    lastOver = null;
    wasMyTurn = false;
    if (!$('#game').hidden) {
      dismiss('#over', '#share', '#stuck', '#turns', '#ask');
      showScreen('menu');
    }
    return showLobby(s);
  }
  renderCorner();
  renderRivalStrip();
  if (v.phase === 'playing') {
    // Kopan, dönmeyen ve dönen herkes bir kez bildirilir.
    const now = new Map(v.players.map((p) => [p.name, p.online ? '' : p.away ? 'yok' : 'koptu'] as const));
    for (const [name, is] of now) {
      const was = presence.get(name) ?? '';
      if (is === was) continue;
      toast(is === 'koptu' ? `${name} koptu, 20 saniye bekleniyor` : is === 'yok' ? s.rival || s.duel ? `${name} çıktı` : `${name} çıktı, sırası atlanacak` : `${name} geri döndü`, 3000);
    }
    presence = now;
  }
  if (v.phase === 'ask') {
    const left = listNames(v.players.filter((p) => p.away).map((p) => p.name));
    dismiss('#stuck');
    setText('#ask-title', `${left || 'Arkadaşın'} dönmedi`);
    if (!dialog('#ask').open) dialog('#ask').showModal();
  } else dismiss('#ask');
  if (s.myTurn && !wasMyTurn) {
    if (!s.rival) yourTurn(theme());
    checkEnd(750);
  } else if (!s.myTurn) dismiss('#stuck', '#turns');
  wasMyTurn = s.myTurn;
  // Süre dolunca ya da son rakip de bitirince sonuç gösterilir.
  if (v.phase === 'over' && s.rival && !lastOver) checkEnd(750, rivalRecord);
  // Kurucu değiştiyse "Yeni oyun" düğmesi yeni kurucuda görünsün.
  if (v.phase === 'over' && lastOver) {
    lastOver = { ...overText(rivalRecord), title: lastOver.title };
    if (dialog('#over').open) showOver(game(), lastOver);
  }
}

function leaveRoom(): void {
  room?.send({ t: 'leave' });
  if (room) forgetRoom(room.code);
  openMenu();
}

/** Yeni tema tahtanın ortasından dalgayla açılır; oyun bu sırada da oynanabilir. */
function switchTheme(from: ThemeDef, to: ThemeDef): void {
  const wave = $('#wave');
  wave.getAnimations().forEach((a) => a.cancel());
  const mid = board.center();
  const radius = Math.hypot(Math.max(mid.x, innerWidth - mid.x), Math.max(mid.y, innerHeight - mid.y));
  wave.style.background = themeBackground(from);
  wave.style.setProperty('--x', `${mid.x}px`);
  wave.style.setProperty('--y', `${mid.y}px`);
  wave.hidden = false;
  applyTheme(to);
  const calm = reducedMotion();
  const anim = wave.animate(
    calm ? [{ opacity: 1 }, { opacity: 0 }]
      : Array.from({ length: 21 }, (_, i) => ({ '--hole': `${(1 - (1 - i / 20) ** 3) * radius}px` }) as Keyframe),
    { duration: calm ? 200 : 750 },
  );
  anim.onfinish = () => { wave.hidden = true; };
}

function renderToggles(): void {
  document.querySelectorAll<HTMLElement>('[data-toggle]').forEach((b) => {
    b.setAttribute('aria-pressed', String(settings[b.dataset.toggle as Toggle]));
    b.hidden = b.dataset.toggle === 'haptic' && !hapticSupported;
  });
}

function openTurns(): void {
  disarm();
  renderTurns(game(), theme(), (slot, shape) => {
    closeDialog(dialog('#turns'));
    play({ t: 'rotate', slot, shape });
  });
  dialog('#turns').showModal();
}

const COPY_LABEL = isNative ? 'Yazıyı kopyala' : 'Bağlantıyı kopyala';

function openShare(): void {
  setText('[data-share=copy]', COPY_LABEL);
  $('[data-share=download]').hidden = isNative;
  $('[data-share=share]').hidden = !canShare();
  dialog('#share').showModal();
}

$('#solo').addEventListener('click', () => {
  // Yeni oyuncu doğrudan başlar; tahta seçimi oyunu öğrendikten sonra gelir.
  if (!saved) return tutorialDone() ? chooseBoard() : startFresh({ kind: 'kare', level: 'orta' });
  solo = saved;
  openGame();
});
$('#fresh').addEventListener('click', () => chooseBoard());
$('#daily').addEventListener('click', openDaily);
$('#online').addEventListener('click', () => {
  if (!onlineReady) toast('Online oda yakında geliyor');
  else if (!navigator.onLine) toast('Online oynamak için internet gerekli');
  else openOnline();
});
$('#back').addEventListener('click', openMenu);
$('#open-themes').addEventListener('click', () => {
  renderThemes(themePick, theme(), (id) => {
    themePick = id;
    saveThemePick(id);
    openMenu();
  });
  dialog('#themes').showModal();
});
document.querySelectorAll<HTMLElement>('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.toggle as Toggle;
  settings[k] = !settings[k];
  saveToggle(k, settings[k]);
  renderToggles();
  unlockAudio();
  if (k === 'haptic' && settings.haptic) navigator.vibrate(20);
}));
$('[data-skip]').addEventListener('click', () => stopTutorial(true));
addEventListener('pointerdown', unlockAudio, true);
const BONUS_NOUN: Record<BonusId, string> = { joker: 'joker', undo: 'geri alma', turn: 'çevirme' };
/** Kullanılamayan bonusun nedeni. */
function whyNot(id: BonusId, s: GameState): string {
  const left = id === 'joker' ? s.jokers : s.bonus![id];
  if (!left) return `Her ${fmt(BONUS_EVERY[id])} puanda bir ${BONUS_NOUN[id]} kazanırsın`;
  if (room && !room.myTurn) return 'Sıra sende değil';
  return id === 'turn' ? 'Çevrilince sığan parça yok' : id === 'undo' ? 'Geri alabileceğin parça yok' : 'Tahtada yer yok';
}

for (const id of ['joker', 'undo', 'turn'] as const) $(`#${id}`).addEventListener('click', () => {
  const s = game();
  if (s.over) return;
  if (!usable()[id]) return toast(whyNot(id, s));
  clearTimeout(armTimer);
  if (id === 'turn') return openTurns();
  if ($(`#${id}`).classList.contains('armed') || isStuck(s)) {
    disarm();
    return play({ t: id });
  }
  arm(id);
  armTimer = window.setTimeout(() => { disarm(); renderCorner(); }, 2500);
});

document.querySelectorAll<HTMLElement>('[data-share]').forEach((b) => b.addEventListener('click', async () => {
  if (b.dataset.share === 'download') downloadCard();
  else if (b.dataset.share === 'copy') b.textContent = (await copyText()) ? 'Kopyalandı' : 'Kopyalanamadı';
  else if (!(await shareCard())) b.hidden = true;
}));

const actions: Record<string, () => void> = {
  again: () => { if (room) room.send({ t: 'again' }); else startFresh(choiceOf(solo)); },
  boards: () => {
    const back = (): void => { if (lastOver && game().over) showOver(game(), lastOver); };
    if (room) roomBoards('Başla', () => void room?.send({ t: 'again' }), back);
    else chooseBoard(back);
  },
  menu: () => { if (room?.view?.phase === 'over') leaveRoom(); else openMenu(); },
  hide: openMenu,
  start: () => void room?.send({ t: 'start' }),
  leave: leaveRoom,
  'solo-on': () => void room?.send({ t: 'solo' }),
  joker: () => play({ t: 'joker' }),
  undo: () => play({ t: 'undo' }),
  turn: openTurns,
  'turn-cancel': () => checkEnd(0),
  'give-up': () => play({ t: 'giveUp' }),
  share: openShare,
  'share-close': () => {
    if (lastOver) showOver(game(), lastOver);
  },
  accept: () => {
    const c = challenge!;
    challenge = null;
    startFresh(c, c.seed, c.score);
  },
  decline: () => { challenge = null; },
  close: () => {},
};
/** Ekran düğmeye basılmadan (Esc ya da geri tuşu) kapanırsa yapılacak iş; yoksa oyuncu boş ekranda kalır. */
const dismissed: Record<string, string> = { over: 'menu', stuck: 'menu', share: 'share-close', challenge: 'decline', lobby: 'hide', ask: 'hide', turns: 'turn-cancel' };
document.querySelectorAll('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (!act) return;
    // Sonucu sunucu bildirir; pencere yeni görüntü gelince kapanır.
    if (act === 'start' || (act === 'again' && room)) return actions[act]();
    closeDialog(d);
    actions[act]();
  });
  onDismiss(d, () => { if (dismissed[d.id]) actions[dismissed[d.id]](); });
});
onBack(() => {
  // Tema ve tahta pencereleri odanın üstünde açılabilir; önce o kapanır.
  const open = document.querySelector<HTMLDialogElement>('#themes[open], #boards[open]') ?? document.querySelector<HTMLDialogElement>('dialog[open]');
  if (open) open.close();
  else if (!$('#game').hidden) openMenu();
  else return false;
  return true;
});

addEventListener('resize', () => {
  if ($('#game').hidden) return;
  board.resize();
  renderTray(game(), theme());
  hideDemo();
  showDemo(game(), theme(), board);
});
// Uygulama açık kalıp gün değiştiyse menüdeki günlük bulmaca yenilensin.
let shownDay = dayKey();
function checkDay(): void {
  if (document.hidden || dayKey() === shownDay) return;
  shownDay = dayKey();
  if (!$('#menu').hidden && !room) openMenu();
}
setInterval(checkDay, 30_000);
addEventListener('visibilitychange', () => {
  if (document.hidden) {
    drag.cancel();
    pauseAudio();
  } else room?.wake();
  checkDay();
});

// Android ve masaüstü tarayıcıların "uygulamayı kur" teklifi; iPhone'da Paylaş > Ana Ekrana Ekle ile kurulur.
interface InstallPrompt extends Event { prompt: () => Promise<unknown> }
let installPrompt: InstallPrompt | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  $('#install').hidden = false;
});
$('#install').addEventListener('click', () => {
  $('#install').hidden = true;
  void installPrompt?.prompt();
});
// Uygulamada dosyalar zaten paketin içinde; servis çalışanı güncellemeden sonra eski sürümü gösterebilirdi.
if (import.meta.env.PROD && !isNative && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});

setupOnline({ theme: () => ({ themeSeed: randomSeed(), themePick, ...loadChoice() }), join: joinRoom });
setupLobby({
  room: () => room,
  themeName: (pick) => THEMES.find((t) => t.id === pick)?.name ?? 'Otomatik',
  openThemes: () => {
    const { themePick: pick, themeSeed: seed } = room!.view!.options;
    const shown = THEMES.find((t) => t.id === pick) ?? themeAt(THEMES, seed, room!.view!.themeIndex);
    renderThemes(pick, shown, (id) => void room?.send({ t: 'theme', pick: id }));
    dialog('#themes').showModal();
  },
  openBoards: () => roomBoards('Tamam', () => {}),
});
setupBoards();
addEventListener('online', () => room?.wake());
// Süre göstergesi; oda yokken iş yapmaz.
setInterval(() => { if (room?.game && room.view!.phase !== 'over' && !$('#game').hidden) renderCorner(); }, 250);

const invited = new URLSearchParams(location.search).get('oda') ?? '';
renderToggles();
openMenu();
if (onlineReady && isRoomCode(invited)) {
  history.replaceState(null, '', location.pathname);
  openOnline(invited);
}
if (challenge) {
  // Adres temizlenir ki sayfa yenilenince aynı soru bir daha çıkmasın.
  history.replaceState(null, '', location.pathname);
  setText('#challenge-board', `Arkadaşın ${choiceLabel(challenge)} tahtasında şu puanı yaptı:`);
  setText('#challenge-score', fmt(challenge.score));
  $('#challenge-warning').hidden = !saved;
  dialog('#challenge').showModal();
}
