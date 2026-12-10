"""Genera los iconos PNG de la app (fondo azul con tres barras blancas)."""
import sys
from PIL import Image, ImageDraw

def icono(size):
    s = 4 * size
    img = Image.new("RGB", (s, s))
    d = ImageDraw.Draw(img)
    for y in range(s):  # degradado vertical
        t = y / s
        d.line([(0, y), (s, y)], fill=(int(51 - 20 * t), int(140 - 40 * t), int(237 - 30 * t)))
    w, gap, base = s * 0.13, s * 0.06, s * 0.74
    alturas = [0.26, 0.42, 0.18]
    x = (s - 3 * w - 2 * gap) / 2
    for h in alturas:
        d.rounded_rectangle([x, base - h * s, x + w, base], radius=w * 0.35, fill=(255, 255, 255))
        x += w + gap
    d.rounded_rectangle([s * 0.2, base + s * 0.04, s * 0.8, base + s * 0.075], radius=s * 0.02, fill=(255, 255, 255, 180))
    return img.resize((size, size), Image.LANCZOS)

out = sys.argv[1] if len(sys.argv) > 1 else "icons"
for n in (180, 192, 512):
    icono(n).save(f"{out}/icon-{n}.png", optimize=True)
