from PIL import Image, ImageDraw, ImageFont, ImageFilter
from pathlib import Path

out = Path('assets')
hero = Image.open(out / 'hero.jpg').convert('RGB')
w, h = hero.size

# 用原图中干净的木纹区域覆盖旧品牌文字
patch = hero.crop((0, 0, w, 42)).resize((w, 160), Image.Resampling.BICUBIC)
hero.paste(patch, (0, 38))
hero = hero.filter(ImageFilter.GaussianBlur(0.4))

d = ImageDraw.Draw(hero)
font = ImageFont.truetype(r'C:\Windows\Fonts\msyhbd.ttc', 74)
small = ImageFont.truetype(r'C:\Windows\Fonts\msyh.ttc', 18)
text = '萝卜BBS'
box = d.textbbox((0, 0), text, font=font)
tw = box[2] - box[0]
x = (w - tw) // 2
y = (h - 74) // 2 - 16
d.text((x + 3, y + 3), text, font=font, fill=(120, 105, 78))
d.text((x, y), text, font=font, fill=(255, 252, 245))
sub = 'LUOBO BBS  ·  家具与生活方式'
sb = d.textbbox((0, 0), sub, font=small)
d.text(((w - (sb[2] - sb[0])) // 2, y + 84), sub, font=small, fill=(245, 240, 230))
hero.save(out / 'hero.jpg', quality=94)

logo = Image.new('RGB', (200, 200), '#171717')
dl = ImageDraw.Draw(logo)
f = ImageFont.truetype(r'C:\Windows\Fonts\msyhbd.ttc', 92)
bb = dl.textbbox((0, 0), '萝', font=f)
dl.text(((200 - (bb[2] - bb[0])) // 2, (200 - (bb[3] - bb[1])) // 2 - bb[1]), '萝', font=f, fill='white')
logo.save(out / 'logo.png')

print('hero', hero.size, 'logo', logo.size)
