import type { GameEvent } from '../core/index.ts';
import { reducedMotion } from '../render/board.ts';
import type { ThemeDef } from '../render/themes.ts';

/** Ses dosyası yok: bütün sesler çalınırken üretilir, oyun internetsiz ve küçük kalır. */
let audio: AudioContext | null = null;
/** Aynı anda çok nota çalınca sesin çatlamasını önler. */
let output: AudioNode | null = null;
export const settings = { sound: true, haptic: true };

/** Yalnız dokunmatik cihazda ve tarayıcı destekliyorsa (iPhone desteklemez). */
export const hapticSupported = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;

/** Tarayıcılar sesi ancak kullanıcı dokunduktan sonra açar. */
export function unlockAudio(): void {
  if (!settings.sound) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createDynamicsCompressor();
      output.connect(audio.destination);
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* ses desteklenmiyorsa oyun sessiz sürer */ }
}

/** Uygulama arka plana geçince çalan ses kesilir; ilk dokunuşta geri gelir. */
export const pauseAudio = (): void => { void audio?.suspend().catch(() => {}); };

function note(t: ThemeDef, semitone: number, at: number, length: number, gain: number): void {
  // Ses henüz açılıyorsa nota sıraya girer ve açılınca çalınır; ilk dokunuş sessiz kalmaz.
  if (!audio || !output || !settings.sound) return;
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = t.sound.wave;
  osc.frequency.value = t.sound.base * 2 ** (semitone / 12);
  // Kare dalga kulağa daha yüksek gelir.
  const peak = gain * (t.sound.wave === 'square' ? 0.3 : 1);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(amp).connect(output);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

/** Beş sesli dizi: hangi notalar üst üste gelirse gelsin uyumlu duyulur. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const buzz = (p: number | number[]): void => { if (settings.haptic && hapticSupported) navigator.vibrate(p); };

/** Online modda sıra bize geldi. */
export function yourTurn(t: ThemeDef): void {
  note(t, 7, 0.15, 0.12, 0.12);
  note(t, 12, 0.25, 0.2, 0.12);
  buzz(25);
}

export function pickUp(t: ThemeDef): void { note(t, 0, 0, 0.06, 0.06); }

export function feedback(events: readonly GameEvent[], t: ThemeDef, board: HTMLElement): void {
  for (const e of events) {
    if (e.t === 'placed') {
      note(t, -12, 0, 0.12, 0.22);
      buzz(8);
    } else if (e.t === 'lines') {
      const n = e.lines;
      for (let i = 0; i < Math.min(2 + n, 6); i++) note(t, SCALE[i + e.combo - 1], 0.05 + i * 0.06, 0.28, 0.18);
      buzz(n > 1 ? [18, 30, 28] : 20);
      if (!hapticSupported && !reducedMotion())
        board.animate([{ transform: 'none' }, { transform: `translateY(${Math.min(1 + n, 3)}px)` }, { transform: 'none' }], { duration: 120 });
    } else if (e.t === 'boardClear') {
      SCALE.slice(0, 9).forEach((s, i) => note(t, s + 12, 0.25 + i * 0.07, 0.5, 0.13));
      buzz([30, 40, 30, 40, 60]);
    } else if ((e.t === 'jokerEarned' || e.t === 'bonusEarned') && !e.capped) {
      note(t, 12, 0.35, 0.18, 0.15);
      note(t, 19, 0.45, 0.35, 0.15);
    } else if (e.t === 'undone') {
      [7, 4, 0].forEach((s, i) => note(t, s, i * 0.05, 0.14, 0.14));
      buzz(15);
    } else if (e.t === 'jokerUsed' || e.t === 'rotated') {
      [0, 7, 12].forEach((s, i) => note(t, s, i * 0.05, 0.2, 0.15));
      buzz(15);
    } else if (e.t === 'over') {
      [7, 4, 0, -5].forEach((s, i) => note(t, s, 0.3 + i * 0.14, 0.35, 0.16));
    }
  }
}
