# 앱 아이콘 생성: 베이지 배경 + 편지 봉투(가·あ 손글씨) + 와이파이 끔 우표.
# 필요한 글꼴(모두 SIL OFL, google/fonts 저장소):
#   /tmp/fonts/Gaegu-Bold.ttf, /tmp/fonts/Yomogi-Regular.ttf
# 실행: python3 scripts/make-icon.py  -> assets/ 아래 아이콘 파일을 덮어쓴다.
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FD = '/tmp/fonts/'
S = 3
BEIGE = (238, 224, 198); PAPER = (255, 255, 255); LINE = (220, 200, 170)
RED = (232, 72, 85); BROWN = (84, 58, 38); WHITE = (255, 255, 255)

def glyph(d, ch, box, color, fp, scale, sw=0):
    x0, y0, x1, y1 = box
    f = ImageFont.truetype(FD + fp, int((y1 - y0) * scale))
    l, t, r, b = d.textbbox((0, 0), ch, font=f, stroke_width=sw)
    d.text(((x0 + x1) / 2 - (l + r) / 2, (y0 + y1) / 2 - (t + b) / 2), ch, font=f, fill=color, stroke_width=sw, stroke_fill=color)

def nowifi(d, cx, cy, s, col, w):
    for r in (s, s * .64, s * .30):
        d.arc((cx - r, cy - r, cx + r, cy + r), 225, 315, fill=col, width=w)
    d.ellipse((cx - w * 1.1, cy - w * 1.1, cx + w * 1.1, cy + w * 1.1), fill=col)
    p = [(cx - s * .7, cy - s * 1.0), (cx + s * .7, cy + s * .15)]
    d.line(p, fill=RED, width=int(w * 3)); d.line(p, fill=col, width=int(w * 1.1))

def stamp(im, N, box, mono=False, tilt=8):
    x0, y0, x1, y1 = box; w = x1 - x0; h = y1 - y0; pad = w * .12; r = w * .06
    size = (int(w + pad * 2), int(h + pad * 2)); bx = (pad, pad, pad + w, pad + h)
    m = Image.new('L', size, 0); md = ImageDraw.Draw(m); md.rectangle(bx, fill=255)
    nx = max(3, round(w / (r * 2.7))); ny = max(3, round(h / (r * 2.7)))
    for i in range(nx + 1):
        t = pad + w * i / nx
        for yy in (pad, pad + h): md.ellipse((t - r, yy - r, t + r, yy + r), fill=0)
    for i in range(ny + 1):
        t = pad + h * i / ny
        for xx in (pad, pad + w): md.ellipse((xx - r, t - r, xx + r, t + r), fill=0)
    P = Image.new('RGBA', size, (0, 0, 0, 0)); P.paste(Image.new('RGBA', size, PAPER + (255,)), (0, 0), m)
    pd = ImageDraw.Draw(P); ib = (pad + r * 1.9, pad + r * 1.9, pad + w - r * 1.9, pad + h - r * 1.9)
    if mono:
        pd.rectangle(ib, fill=(0, 0, 0, 0))
    else:
        pd.rectangle(ib, fill=RED)
        nowifi(pd, (ib[0] + ib[2]) / 2, (ib[1] + ib[3]) / 2 + (ib[3] - ib[1]) * .18, (ib[2] - ib[0]) * .42, WHITE, int((ib[2] - ib[0]) * .055))
    P = P.rotate(tilt, resample=Image.BICUBIC)
    if not mono:
        sh = Image.new('RGBA', size, (0, 0, 0, 0)); sh.paste(Image.new('RGBA', size, (90, 60, 30, 90)), (0, 0), P.split()[3])
        sh = sh.filter(ImageFilter.GaussianBlur(N * .012)); im.alpha_composite(sh, (int(x0 - pad + N * .008), int(y0 - pad + N * .014)))
    im.alpha_composite(P, (int(x0 - pad), int(y0 - pad)))

def foreground(n, area=1.0, mono=False):
    """투명 배경 위 봉투+우표. area<1 이면 가운데로 줄여 안드로이드 안전 영역에 맞춘다."""
    N = n * S; im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    def P(v): return N * (.5 + (v - .5) * area)
    eb = (P(.10), P(.32), P(.78), P(.80)); lw = max(2, int(N * .012 * area))
    if mono:
        d.rounded_rectangle(eb, radius=N * .04 * area, fill=(255, 255, 255, 255))
        ink = (0, 0, 0, 0)
    else:
        d.rounded_rectangle(eb, radius=N * .04 * area, fill=PAPER, outline=LINE, width=lw)
        d.line([(eb[0] + lw, eb[1] + lw), ((eb[0] + eb[2]) / 2, (eb[1] + eb[3]) / 2), (eb[2] - lw, eb[1] + lw)], fill=LINE, width=lw, joint='curve')
    mid = (eb[0] + eb[2]) / 2; top = eb[1] + N * .12 * area
    glyph(d, '가', (eb[0] + N * .04 * area, top, mid, eb[3]), (0, 0, 0, 0) if mono else BROWN, 'Gaegu-Bold.ttf', .78)
    glyph(d, 'あ', (mid, top, eb[2] - N * .04 * area, eb[3]), (0, 0, 0, 0) if mono else RED, 'Yomogi-Regular.ttf', .64, int(N * .006 * area))
    stamp(im, N, (P(.58), P(.12), P(.86), P(.44)), mono=mono)
    return im.resize((n, n), Image.LANCZOS)

def solid(n): return Image.new('RGBA', (n, n), BEIGE + (255,))

if __name__ == '__main__':
    out = 'assets/'
    solid(512).save(out + 'android-icon-background.png')
    foreground(512, area=.70).save(out + 'android-icon-foreground.png')
    foreground(432, area=.70, mono=True).save(out + 'android-icon-monochrome.png')
    full = solid(1024); full.alpha_composite(foreground(1024)); full.convert('RGB').save(out + 'icon.png')
    foreground(1024, area=.9).save(out + 'splash-icon.png')
    fav = solid(48); fav.alpha_composite(foreground(48)); fav.save(out + 'favicon.png')
