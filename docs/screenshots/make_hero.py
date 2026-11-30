"""README hero: phone screenshots side by side with captions. Usage: python docs/screenshots/make_hero.py"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

D = os.path.dirname(os.path.abspath(__file__))
SHOTS = [('card.png', 'Every card, linked to its rules'), ('lang.png', 'Cards in 11 languages'),
         ('interaction.png', 'Card × card interactions'), ('keyword.png', 'Keywords in 10 languages')]
W, GAP, TOP, CAP = 360, 44, 48, 70
FONT = next(p for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf'] if os.path.exists(p))

phones = []
for f, cap in SHOTS:
    im = Image.open(os.path.join(D, f)).convert('RGB')
    h = round(im.height * W / im.width)
    im = im.resize((W, h), Image.LANCZOS).crop((0, 0, W, min(h, 720)))
    phones.append((im, cap))
H = max(p.height for p, _ in phones)
cw, ch = len(phones) * W + (len(phones) + 1) * GAP, TOP + H + CAP + 20

bg = Image.new('RGB', (cw, ch), '#0d0f12')
grad = Image.new('L', (1, ch))
for y in range(ch): grad.putpixel((0, y), int(40 * (1 - y / ch)))
bg.paste(Image.new('RGB', (cw, ch), '#3a2a10'), mask=grad.resize((cw, ch)))
draw = ImageDraw.Draw(bg)
font = ImageFont.truetype(FONT, 21)
for i, (im, cap) in enumerate(phones):
    x = GAP + i * (W + GAP)
    shadow = Image.new('L', (W + 60, im.height + 60), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((30, 34, W + 30, im.height + 34), 28, fill=160)
    bg.paste(Image.new('RGB', shadow.size, '#000'), (x - 30, TOP - 30), shadow.filter(ImageFilter.GaussianBlur(14)))
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, im.height - 1), 26, fill=255)
    bg.paste(im, (x, TOP), mask)
    ImageDraw.Draw(bg).rounded_rectangle((x, TOP, x + W - 1, TOP + im.height - 1), 26, outline='#2b3039', width=2)
    tw = draw.textlength(cap, font=font)
    draw.text((x + (W - tw) / 2, TOP + H + 24), cap, font=font, fill='#ecebe6')
bg.save(os.path.join(D, 'hero.png'), optimize=True)
print('hero.png', bg.size, os.path.getsize(os.path.join(D, 'hero.png')) // 1024, 'KB')
