/** Temanın gerçekçi resimleri: `<kimlik>.webp` bloktaki nesne, `zemin-<kimlik>.webp` manzara. `tools/tema-resim.py` üretir. */
const FILES = import.meta.glob<string>('../assets/tema/*.webp', { eager: true, query: '?url', import: 'default' });

export const artUrl = (name: string): string | undefined => FILES[`../assets/tema/${name}.webp`];
export const sceneUrl = (id: string): string | undefined => artUrl(`zemin-${id}`);

const loading = new Map<string, Promise<void>>();
const ready = new Map<string, HTMLImageElement>();

/** Yüklenmiş resim; henüz yüklenmediyse ya da yoksa undefined. */
export const art = (name: string): HTMLImageElement | undefined => ready.get(name);

/** Resmi bir kez yükler; hatada blok nesnesiz, zemin düz renkle gösterilir ve sonraki çağrı yeniden dener. */
export function loadArt(name: string): Promise<void> {
  const url = artUrl(name);
  let p = loading.get(name);
  if (!p) {
    const img = new Image();
    img.src = url ?? '';
    p = url ? img.decode().then(() => { ready.set(name, img); }, () => { loading.delete(name); }) : Promise.resolve();
    loading.set(name, p);
  }
  return p;
}
export const loadTheme = (id: string): Promise<unknown> => Promise.all([loadArt(id), loadArt(`zemin-${id}`)]);
