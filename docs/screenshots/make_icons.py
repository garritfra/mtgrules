"""Brand mark: the gold § square, as real vector paths (no font needed to display it).

One source for every place the mark appears (issue #12):
  app/icon.svg      favicon, header logo, home page heading, PWA "any" icon (rounded square)
  app/icon-192.png  apple-touch-icon / PWA                     (full-bleed square, § inside the maskable safe zone)
  app/icon-512.png  PWA "any maskable"
The § is Source Serif 4 (OFL, app/fonts) at weight 600, optical size 48, centred by its ink box.
Run:  /root/kumata/venv/bin/python docs/screenshots/make_icons.py   (needs fontTools; PNGs via ImageMagick `convert`)
"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
GOLD, INK = '#e8af4f', '#291906'      # --accent / --on-accent (same in every theme)

font = instantiateVariableFont(TTFont(os.path.join(ROOT, 'app/fonts/serif.woff2')), {'wght': 600, 'opsz': 48})
gs = font.getGlyphSet(); g = gs[font.getBestCmap()[ord('§')]]
bp = BoundsPen(gs); g.draw(bp); x0, y0, x1, y1 = bp.bounds


def section_path(size, ink_height):
    """§ path scaled to ink_height, centred in a size×size box (font y-up -> svg y-down)."""
    s = ink_height / (y1 - y0)
    tx = size / 2 - (x0 + x1) / 2 * s
    ty = size / 2 + (y0 + y1) / 2 * s
    pen = SVGPathPen(gs, ntos=lambda v: ('%.1f' % v).rstrip('0').rstrip('.'))
    g.draw(TransformPen(pen, (s, 0, 0, -s, tx, ty)))
    return pen.getCommands()


def svg(size, radius, ink_height):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}">'
            f'<rect width="{size}" height="{size}" rx="{radius}" fill="{GOLD}"/>'
            f'<path d="{section_path(size, ink_height)}" fill="{INK}"/></svg>\n')


# rounded mark: radius and § size match the old CSS logo (26px square, 8px radius, § ≈ 60 % of the square)
open(os.path.join(ROOT, 'app/icon.svg'), 'w').write(svg(512, 120, 300))
# app icons: the platform rounds/masks the square; keep the § inside the 80 % safe zone.
# Rasterised with Pillow from the same instanced font (no SVG renderer needed), 4× supersampled.
import io
from PIL import Image, ImageDraw, ImageFont
buf = io.BytesIO(); font.flavor = None; font.save(buf); buf.seek(0)
for px in (192, 512):
    S = px * 4; ink = 270 / 512 * S
    f = ImageFont.truetype(io.BytesIO(buf.getvalue()), int(ink * font['head'].unitsPerEm / (y1 - y0)))
    im = Image.new('RGB', (S, S), GOLD); d = ImageDraw.Draw(im)
    l, t, r, b = d.textbbox((0, 0), '§', font=f)
    d.text((S / 2 - (l + r) / 2, S / 2 - (t + b) / 2), '§', font=f, fill=INK)
    im.resize((px, px), Image.LANCZOS).save(os.path.join(ROOT, f'app/icon-{px}.png'), optimize=True)
print('icon.svg, icon-192.png, icon-512.png written')
