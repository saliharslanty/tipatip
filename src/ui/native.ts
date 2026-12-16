import { App } from '@capacitor/app';
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ThemeDef } from '../render/themes.ts';

/** true: telefona kurulan uygulama (APK); false: tarayıcı. */
export const isNative = Capacitor.isNativePlatform();

const Backdrop = registerPlugin<{ set: (o: { top: string; bottom: string }) => Promise<void> }>('Backdrop');

/** Saat ve gezinme çubukları temaya uyar: zemin hep koyu olduğu için simgeler açık renktir. */
export function syncBars({ boardBg }: ThemeDef): void {
  if (!isNative) return;
  void SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => {});
  void Backdrop.set({ top: boardBg, bottom: boardBg }).catch(() => {});
}

/** Telefonun geri tuşu; `handler` false dönerse uygulama arka plana alınır. */
export function onBack(handler: () => boolean): void {
  if (isNative) void App.addListener('backButton', () => { if (!handler()) void App.minimizeApp(); });
}

export const shareNativeText = async (text: string): Promise<void> => { try { await Share.share({ text }); } catch { /* vazgeçildi */ } };

const toBase64 = (blob: Blob): Promise<string> => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1]);
  r.onerror = () => fail(r.error);
  r.readAsDataURL(blob);
});

/** Uygulama içi tarayıcıda navigator.share yoktur; görsel önbelleğe yazılıp Android'in paylaşım penceresi açılır. */
export async function shareNative(text: string, image: Blob): Promise<boolean> {
  try {
    const { uri } = await Filesystem.writeFile({ path: 'tipatip.png', data: await toBase64(image), directory: Directory.Cache });
    await Share.share({ text, files: [uri] });
    return true;
  } catch (e) {
    return /cancel/i.test((e as Error).message);
  }
}
