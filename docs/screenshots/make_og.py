"""Social preview image (1200x630) for link previews: app/og.jpg. Usage: python docs/screenshots/make_og.py"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

D = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(D, '..', '..', 'app', 'og.jpg')
W, H = 1200, 630
# the app's own fonts (app/fonts/*.woff2, converted once to TTF for PIL; needs fontTools + brotli)
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
def ttf(name, wght):
    out = os.path.join(D, f'.{name}-{wght}.ttf')
    if not os.path.exists(out):
        f = TTFont(os.path.join(D, '..', '..', 'app', 'fonts', name + '.woff2'))
        if 'fvar' in f: f = instantiateVariableFont(f, {a.axisTag: (wght if a.axisTag == 'wght' else a.defaultValue) for a in f['fvar'].axes})
        f.flavor = None; f.save(out)
    return out
SERIF = ttf('serif', 600)
SANS = ttf('sans', 400)
SANSB = ttf('sans', 700)

img = Image.new('RGB', (W, H), '#12100e')
glow = Image.new('L', (W, H), 0)
ImageDraw.Draw(glow).ellipse((-300, -350, 700, 450), fill=70)
img.paste(Image.new('RGB', (W, H), '#5a3e10'), mask=glow.filter(ImageFilter.GaussianBlur(120)))
d0 = ImageDraw.Draw(img)
def brand_mark(draw, x, cap_top, cap_bottom, size, word_font, word, word_fill, mark_ink):
    """Gold § square + wordmark: the square is centred on the wordmark's cap height, the § centred by its ink."""
    cy = (cap_top + cap_bottom) / 2
    draw.rounded_rectangle((x, cy - size / 2, x + size, cy + size / 2), round(size * .19), fill='#e8af4f')
    fm = ImageFont.truetype(SERIF, round(size * .72))
    l, t, r, b = draw.textbbox((0, 0), '§', font=fm)
    draw.text((x + size / 2 - (l + r) / 2, cy - (t + b) / 2), '§', font=fm, fill=mark_ink)
    # wordmark: place so that the top/bottom of "R" (cap height) is at cap_top/cap_bottom
    l, t, r, b = draw.textbbox((0, 0), 'R', font=word_font)
    draw.text((x + size + round(size * .3), cap_top - t), word, font=word_font, fill=word_fill)

d = ImageDraw.Draw(img)

# phones on the right, slightly fanned
shots = ['interaction.png', 'card.png', 'keyword.png']
pw = 250
for k, f in enumerate(shots):
    im = Image.open(os.path.join(D, f)).convert('RGB')
    im = im.resize((pw, round(im.height * pw / im.width)), Image.LANCZOS).crop((0, 0, pw, 520))
    mask = Image.new('L', im.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw - 1, im.height - 1), 22, fill=255)
    layer = Image.new('RGBA', (pw + 80, im.height + 80), (0, 0, 0, 0))
    sh = Image.new('L', layer.size, 0); ImageDraw.Draw(sh).rounded_rectangle((40, 48, pw + 40, im.height + 48), 22, fill=170)
    layer.paste((0, 0, 0, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(16)))
    layer.paste(im, (40, 40), mask)
    ImageDraw.Draw(layer).rounded_rectangle((40, 40, pw + 39, im.height + 39), 22, outline=(60, 66, 78), width=2)
    angle = (-6, 0, 6)[k]
    layer = layer.rotate(angle, resample=Image.BICUBIC, expand=True)
    x = 560 + k * 205 - (layer.width - pw - 80) // 2
    y = (70, 40, 70)[k]
    img.paste(layer, (x, y), layer)

# brand + tagline on the left
d.text((66, 112), 'MAGIC: THE GATHERING', font=ImageFont.truetype(SANSB, 22), fill='#e8af4f', spacing=4)
f_word = ImageFont.truetype(SERIF, 72); _l, _t, _r, _b = d.textbbox((0, 0), 'R', font=f_word)
brand_mark(d, 64, 168, 168 + (_b - _t), 74, f_word, 'Rulebook', '#efebe2', '#291906')
f_tag = ImageFont.truetype(SERIF, 32)
for i, line in enumerate(['The official rules for', 'every card, keyword', 'and interaction.']):
    d.text((66, 262 + i * 42), line, font=f_tag, fill='#efebe2')
f_small = ImageFont.truetype(SANS, 22)
for i, line in enumerate(['Free · offline · 11 languages', 'mtg.slashdev.space']):
    d.text((66, 410 + i * 36), line, font=f_small if i == 0 else ImageFont.truetype(SANSB, 22), fill='#bbb7af' if i == 0 else '#e8af4f')
img.save(OUT, quality=86, optimize=True, progressive=True)
print(OUT, img.size, os.path.getsize(OUT) // 1024, 'KB')

# badge for the wide per-card share image (worker/index.js, ?w=1 for Facebook/LinkedIn/X/WhatsApp: drawn over the blurred card art, the card on the right)
b = Image.new('RGBA', (560, 300), (0, 0, 0, 0)); bd = ImageDraw.Draw(b)
bd.text((2, 0), 'MAGIC: THE GATHERING', font=ImageFont.truetype(SANSB, 22), fill='#e8af4f')
f_word2 = ImageFont.truetype(SERIF, 68); _l, _t, _r, _b = bd.textbbox((0, 0), 'R', font=f_word2)
brand_mark(bd, 0, 62, 62 + (_b - _t), 70, f_word2, 'Rulebook', '#f5f1e8', '#291906')
for i, line in enumerate(['Rules, keywords and', 'rulings for this card']):
    bd.text((2, 140 + i * 42), line, font=ImageFont.truetype(SERIF, 34), fill='#f5f1e8')
bd.text((2, 246), 'mtg.slashdev.space', font=ImageFont.truetype(SANSB, 24), fill='#e8af4f')
# soft shadow so the text holds on bright art
sh = Image.new('RGBA', b.size, (0, 0, 0, 0)); sh.putalpha(b.getchannel('A').filter(ImageFilter.GaussianBlur(6)).point(lambda a: int(a * .75)))
badge = Image.alpha_composite(sh, b)
BADGE = os.path.join(D, '..', '..', 'app', 'og-badge.png'); badge.save(BADGE, optimize=True)
print(BADGE, badge.size, os.path.getsize(BADGE) // 1024, 'KB')
