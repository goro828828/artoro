"""作品画像の右下にクレジット（© 作家名）を入れる。
使い方: python3 tools/credit.py <画像フォルダ> <作家名>
元の画像は <画像フォルダ>/.clean/ に残し、何度実行しても二重には入らない。"""
import sys, os, shutil
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'

def credit(path, name, clean_dir):
    os.makedirs(clean_dir, exist_ok=True)
    clean = os.path.join(clean_dir, os.path.basename(path))
    if not os.path.exists(clean): shutil.copy2(path, clean)
    im = Image.open(clean).convert('RGB')
    W, H = im.size; size = max(14, round(max(W, H) * 0.024)); m = round(max(W, H) * 0.03)
    font = ImageFont.truetype(FONT, size, index=0); text = f'© {name}'
    x0, y0, x1, y1 = ImageDraw.Draw(im).textbbox((0, 0), text, font=font)
    x, y = W - m - (x1 - x0) - x0, H - m - (y1 - y0) - y0
    shadow = Image.new('L', im.size, 0); ImageDraw.Draw(shadow).text((x, y), text, font=font, fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(size * 0.12))
    im.paste((0, 0, 0), (0, 0), shadow)
    layer = Image.new('L', im.size, 0); ImageDraw.Draw(layer).text((x, y), text, font=font, fill=225)
    im.paste((255, 255, 255), (0, 0), layer)
    im.save(path, quality=82, optimize=True, progressive=True)

if __name__ == '__main__':
    d, name = sys.argv[1], sys.argv[2]
    for f in sorted(os.listdir(d)):
        if f.lower().endswith(('.jpg', '.jpeg', '.png')): credit(os.path.join(d, f), name, os.path.join(d, '.clean'))
