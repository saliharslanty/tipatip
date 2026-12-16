import { applyMove, canUndo, seenBy, type GameEvent, type GameState, type Move } from '../core/index.ts';
import { connect, type Connection, type RoomError } from './client.ts';
import type { ChatItem, ClientMsg, PlayerView, RoomView } from './protocol.ts';

export interface SessionHandlers {
  joined: (token: string) => void;
  /** Tek hamle uygulandı; canlandırılabilir. */
  moved: (prev: GameState, events: GameEvent[]) => void;
  /** Yeni oyun başladı ya da oyun sunucununkiyle baştan eşitlendi. */
  reset: () => void;
  /** Oyuncular, sıra ya da aşama değişti. */
  changed: () => void;
  /** Odadaki yazışma değişti. */
  chat: () => void;
  /** Yazı gönderilemedi: çok sık yazıldı. */
  tooChatty: () => void;
  /** Oda bitti; bağlantı artık denenmez. */
  ended: (code: RoomError) => void;
}

/** Odanın bu cihazdaki kopyası. Kendi hamlemiz beklemeden gösterilir; sunucu farklı derse onunki geçer. */
export class Session {
  readonly code: string;
  view: RoomView | null = null;
  game: GameState | null = null;
  up = false;
  chat: ChatItem[] = [];
  private n = 0;
  private at = 0;
  private resync = true;
  private link: Connection;
  private on: SessionHandlers;

  constructor(code: string, name: string, token: string | null, on: SessionHandlers) {
    this.code = code;
    this.on = on;
    this.link = connect(code, name, token, {
      joined: on.joined,
      view: (v) => this.sync(v),
      error: (e) => {
        if (e === 'hamle') this.resync = true;
        else if (e === 'mesaj') on.tooChatty();
        else on.ended(e);
      },
      chat: (items, all) => {
        this.chat = all ? items : [...this.chat, ...items].slice(-30);
        on.chat();
      },
      link: (up) => {
        this.up = up;
        if (up) this.resync = true;
        on.changed();
      },
    });
  }

  get me(): PlayerView | undefined { return this.view?.players[this.view.you]; }
  get isHost(): boolean { return !!this.view && this.view.you === this.view.host; }
  get rival(): boolean { return this.view?.options.mode === 'rakip'; }
  get duel(): boolean { return this.view?.options.mode === 'duello'; }
  /** Oyunun bize görünen hali; tek tahtada yarışta sıra başkasındayken de kendi parçalarımız. */
  get shown(): GameState | null { return this.game && seenBy(this.game, this.seat); }
  /** Oyundaki sıra numaramız; rekabetçide herkes kendi oyununda tektir. */
  private get seat(): number { return this.rival ? 0 : this.view!.you; }
  private get live(): boolean { return !!this.game && !this.game.over && this.up && this.view?.phase === 'playing'; }
  get myTurn(): boolean { return this.live && this.game!.turn === this.seat; }
  /** Sıra arkadaştayken de kendi son hamlemizi geri alabiliriz. */
  get mayUndo(): boolean { return this.live && canUndo(this.game!, this.seat); }
  /** Son görüntüden beri geçen süre düşülmüş kalan süre (ms). */
  remaining(ms: number): number { return Math.max(0, ms - (performance.now() - this.at)); }

  send(m: ClientMsg): boolean { return this.link.send(m); }
  wake(): void { this.link.wake(); }
  close(): void { this.link.close(); }

  play(move: Move): boolean {
    if (!this.game || !(move.t === 'undo' ? this.mayUndo : this.myTurn)) return false;
    const prev = this.game;
    const { state, events } = applyMove(prev, move);
    if (!this.send({ t: 'move', n: this.n, move })) return false;
    this.game = state;
    this.n++;
    this.on.moved(prev, events);
    return true;
  }

  private sync(v: RoomView): void {
    this.view = v;
    this.at = performance.now();
    const server = v.game;
    if (!server) this.game = null;
    else if (!this.game || this.resync || server.initialSeed !== this.game.initialSeed) this.replace(v);
    else if (v.n >= this.n) {
      // Yalnız bu cihazda henüz gösterilmemiş hamleler oynatılır.
      const missed = v.n - this.n;
      if (missed <= v.moves.length) for (const { move } of missed ? v.moves.slice(-missed) : []) {
        const prev = this.game;
        try {
          const { state, events } = applyMove(prev, move);
          this.game = state;
          this.n++;
          this.on.moved(prev, events);
        } catch { break; }
      }
      if (JSON.stringify(this.game) !== JSON.stringify(server)) this.replace(v);
    }
    this.resync = false;
    this.on.changed();
  }

  private replace(v: RoomView): void {
    const same = JSON.stringify(this.game) === JSON.stringify(v.game);
    this.game = v.game;
    this.n = v.n;
    if (!same) this.on.reset();
  }
}
