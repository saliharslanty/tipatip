"""Tema resimlerini oyunun kullandığı küçük dosyalara çevirir.
python tools/tema-resim.py <kaynak klasörü>
Kaynak: <kimlik>.png (saydam zeminli nesne) ve zemin-<kimlik>.jpg (manzara). Çıktı: src/assets/tema/*.webp"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

SRC, OUT = Path(sys.argv[1]), Path(__file__).parent.parent / 'src/assets/tema'
W, H = 400, 868


def vivid(im, sat, light):
    return ImageEnhance.Brightness(ImageEnhance.Color(im).enhance(sat)).enhance(light)


def contrast(rgb):
    """Beyaz yazının bu renk üstündeki karşıtlığı."""
    v = rgb / 255
    v = np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
    return 1.05 / (v @ [.2126, .7152, .0722] + .05)


def scene(path):
    """Manzaranın tanınan yeri altta buğulu durur; üstü aynı renklerin, nesnelerin gölgesi seçilmeyecek kadar dağılmış halidir."""
    im = Image.open(path).convert('RGB')
    s = round(H * .74)
    far = vivid(im.resize((s, s)).crop(((s - W) // 2, 0, (s + W) // 2, s)).resize((W, H)).filter(ImageFilter.GaussianBlur(62)), 1.9, 1.15)
    n = 430
    near = vivid(im.resize((n, n)).filter(ImageFilter.GaussianBlur(2.6)), 1.6, 1.12).crop(((n - W) // 2, 0, (n + W) // 2, n))
    fade = Image.fromarray((np.clip(np.linspace(0, 3.4, n), 0, 1) * 255).astype('uint8')[:, None].repeat(W, 1))
    far.paste(near, (0, H - n), fade)
    a = np.asarray(far).astype(float)
    y = np.linspace(0, 1, H)[:, None, None]
    # Puan ve rekor üstte, zeminin üstüne yazılır: beyaz yazı okunana dek üst taraf koyulaştırılır.
    for k in np.arange(0, .9, .04):
        shade = k * np.clip((.5 - y) / .3, 0, 1)
        b = a * (1 - shade) + np.array([22, 6, 48]) * shade
        if np.percentile(contrast(b[:H // 5].reshape(-1, 3)), 2) >= 4.6:
            break
    print(path.stem, f'üst koyuluk {k:.2f}')
    return Image.fromarray(b.clip(0, 255).astype('uint8'))


OUT.mkdir(parents=True, exist_ok=True)
for p in sorted(SRC.glob('*.png')):
    Image.open(p).resize((160, 160), Image.LANCZOS).save(OUT / f'{p.stem}.webp', quality=82)
for p in sorted(SRC.glob('zemin-*.jpg')):
    scene(p).save(OUT / f'{p.stem}.webp', quality=62)
print('toplam KB', sum(f.stat().st_size for f in OUT.iterdir()) // 1024)
