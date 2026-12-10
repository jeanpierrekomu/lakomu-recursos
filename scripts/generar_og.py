"""Genera public/assets/img/og-1200x630.jpg (la imagen que se ve al pegar el link en WhatsApp).

Uso (necesita Pillow y fontTools):
    python3 -I scripts/generar_og.py --hero ruta/hero.webp --titulo ttf --texto ttf \
        --linea "15, 16 y 17 de diciembre · 8:00 p. m. hora Lima"

Si cambia la hora (20:00 → 19:30), se vuelve a correr con la línea nueva.
"""
import argparse
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("--hero", required=True)
ap.add_argument("--titulo", required=True, help="Special Elite en .ttf")
ap.add_argument("--texto", required=True, help="Outfit (variable) en .ttf")
ap.add_argument("--linea", default="15, 16 y 17 de diciembre · 8:00 p. m. hora Lima")
ap.add_argument("--salida", default="public/assets/img/og-1200x630.jpg")
a = ap.parse_args()

W, H = 1200, 630
im = Image.open(a.hero).convert("RGB")
h = round(im.height * W / im.width)
im = im.resize((W, h), Image.LANCZOS).crop((0, h - H, W, h)).convert("RGBA")

ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(ov)
for y in range(H):
    a_ = 245 if y < 250 else int(245 * max(0, 1 - (y - 250) / 170))
    d.line([(0, y), (W, y)], fill=(16, 17, 48, a_))
im = Image.alpha_composite(im, ov)

d = ImageDraw.Draw(im)
t = ImageFont.truetype(a.titulo, 80)
s = ImageFont.truetype(a.texto, 28)
s.set_variation_by_axes([400])
s2 = ImageFont.truetype(a.texto, 32)
s2.set_variation_by_axes([500])
d.text((W / 2, 56), "WEBINAR GRATIS Y EN VIVO · 3 NOCHES", font=s, fill=(185, 187, 221), anchor="mt")
d.text((W / 2, 106), "Camino al Millón", font=t, fill=(255, 247, 230), anchor="mt")
d.text((W / 2, 210), a.linea, font=s2, fill=(251, 169, 32), anchor="mt")
im.convert("RGB").save(a.salida, "JPEG", quality=84, optimize=True, progressive=True)
print("ok", a.salida)
