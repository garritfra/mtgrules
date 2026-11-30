"""Social preview image (1200x630) for link previews: app/og.jpg. Usage: python docs/screenshots/make_og.py"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

D = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(D, '..', '..', 'app', 'og.jpg')
W, H = 1200, 630
SERIF = next((p for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'] if os.path.exists(p)), None)
SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
SANSB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

img = Image.new('RGB', (W, H), '#0d0f12')
glow = Image.new('L', (W, H), 0)
ImageDraw.Draw(glow).ellipse((-300, -350, 700, 450), fill=70)
img.paste(Image.new('RGB', (W, H), '#5a3e10'), mask=glow.filter(ImageFilter.GaussianBlur(120)))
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
mark = 74
d.rounded_rectangle((64, 150, 64 + mark, 150 + mark), 14, fill='#e7b04b')
f_mark = ImageFont.truetype(SERIF or SANSB, 54)
tw = d.textlength('§', font=f_mark); d.text((64 + (mark - tw) / 2, 154), '§', font=f_mark, fill='#1d1406')
d.text((64 + mark + 22, 146), 'Regelbuch', font=ImageFont.truetype(SERIF or SANSB, 70), fill='#ecebe6')
f_tag = ImageFont.truetype(SANS, 31)
for i, line in enumerate(['The rules for every', 'Magic: The Gathering card.']):
    d.text((66, 268 + i * 44), line, font=f_tag, fill='#e4e1d8')
f_small = ImageFont.truetype(SANS, 22)
for i, line in enumerate(['Linked · offline · in 11 languages', 'mtg.slashdev.space']):
    d.text((66, 400 + i * 36), line, font=f_small if i == 0 else ImageFont.truetype(SANSB, 22), fill='#9aa1ab' if i == 0 else '#e7b04b')
img.save(OUT, quality=86, optimize=True, progressive=True)
print(OUT, img.size, os.path.getsize(OUT) // 1024, 'KB')
