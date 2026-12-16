"""Düz renkli zeminde ızgara halinde üretilmiş nesneleri saydam PNG'lere ayırır.
python tools/kes.py <resim> <çıktı klasörü> <green|blue|magenta> <sütun sayısı> <kimlik,kimlik,...>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

src, out, key, cols, names = sys.argv[1], Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]), sys.argv[5].split(',')
im = Image.open(src).convert('RGB')
W, H = im.size
rgb = np.asarray(im).astype(float)
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
# Zemin renginin öbür kanallara göre fazlası; kenarda sızan fazlalık da silinir.
keys, rest = {'green': ((1,), (0, 2)), 'blue': ((2,), (0, 1)), 'magenta': ((0, 2), (1,))}[key]
high = np.min([rgb[..., i] for i in keys], axis=0)
low = np.max([rgb[..., i] for i in rest], axis=0)
alpha = np.clip(1 - (high - low - 30) / 110, 0, 1)
clean = rgb.copy()
for i in keys:
    spill = np.maximum(high - low, 0)
    clean[..., i] = np.where(alpha < 1, rgb[..., i] - spill, rgb[..., i])
mask = np.asarray(Image.fromarray((alpha * 255).astype('uint8')).filter(ImageFilter.MinFilter(3)))
rgba = np.dstack([clean, mask]).clip(0, 255).astype('uint8')
rows = -(-len(names) // cols)
out.mkdir(parents=True, exist_ok=True)
for i, name in enumerate(names):
    y, x = divmod(i, cols)
    c = rgba[y * H // cols:(y + 1) * H // cols, x * W // cols:(x + 1) * W // cols]
    ys, xs = np.where(c[..., 3] > 128)
    # Tek tük kalan noktalar sınırı bozmasın.
    (y0, y1), (x0, x1) = [(max(0, int(np.percentile(v, .02)) - 3), min(n, int(np.percentile(v, 99.98)) + 4)) for v, n in ((ys, c.shape[0]), (xs, c.shape[1]))]
    touch = min(y0, x0, c.shape[0] - y1, c.shape[1] - x1) < 2
    p = Image.fromarray(c[y0:y1, x0:x1])
    s = round(max(p.size) * 1.03)
    sq = Image.new('RGBA', (s, s))
    sq.paste(p, ((s - p.width) // 2, (s - p.height) // 2))
    sq.resize((512, 512), Image.LANCZOS).save(out / f'{name}.png')
    if touch:
        print('HÜCRE KENARINA DEĞİYOR:', name)
