from PIL import Image, ImageDraw, ImageFont, ImageFilter
F='/tmp/font/kr.otf'
S=4  # supersample

def gradient(n):
    im=Image.new('RGBA',(n,n))
    a=(47,111,237); b=(91,140,255); c=(34,82,200)
    px=im.load()
    for y in range(n):
        for x in range(n):
            t=(x+y)/(2*n)
            col=tuple(int(c[i]*(1-t)+b[i]*t) for i in range(3))
            px[x,y]=col+(255,)
    return im

def bubble(d, box, fill, tail):  # tail: 'bl' or 'br'
    x0,y0,x1,y1=box
    r=(y1-y0)*0.28
    d.rounded_rectangle(box, radius=r, fill=fill)
    w=x1-x0; h=y1-y0
    if tail=='bl':
        d.polygon([(x0+w*0.18,y1-2),(x0+w*0.08,y1+h*0.26),(x0+w*0.40,y1-2)], fill=fill)
    else:
        d.polygon([(x1-w*0.18,y1-2),(x1-w*0.08,y1+h*0.26),(x1-w*0.40,y1-2)], fill=fill)

def glyph(d, ch, box, color, scale=0.62):
    x0,y0,x1,y1=box
    size=int((y1-y0)*scale)
    f=ImageFont.truetype(F,size)
    l,t,r,b=d.textbbox((0,0),ch,font=f)
    d.text(((x0+x1)/2-(l+r)/2,(y0+y1)/2-(t+b)/2),ch,font=f,fill=color)

def foreground(n, mono=False, scale_area=1.0):
    N=n*S
    im=Image.new('RGBA',(N,N),(0,0,0,0))
    d=ImageDraw.Draw(im)
    # 두 말풍선을 아이콘 중앙 영역(scale_area)에 배치
    def P(v): return N*(0.5+(v-0.5)*scale_area)
    b1=(P(0.12),P(0.14),P(0.58),P(0.50))
    b2=(P(0.42),P(0.50),P(0.88),P(0.86))
    white=(255,255,255,255)
    second=(255,255,255,255) if mono else (255,214,107,255)
    # 그림자
    if not mono:
        sh=Image.new('RGBA',(N,N),(0,0,0,0)); sd=ImageDraw.Draw(sh)
        bubble(sd,tuple(v+N*0.012 for v in b2),(0,0,40,90),'br')
        sh=sh.filter(ImageFilter.GaussianBlur(N*0.012)); im.alpha_composite(sh)
    bubble(d,b1,white,'bl')
    if mono:
        # 겹치는 부분을 구분하려고 테두리만 비움
        bubble(d,tuple([b2[0]-N*0.02,b2[1]-N*0.02,b2[2]+N*0.02,b2[3]+N*0.02]),(0,0,0,0),'br')
    bubble(d,b2,second,'br')
    glyph(d,'가',(b1[0],b1[1],b1[2]-(b1[2]-b1[0])*0.12,b1[3]),(0,0,0,0) if mono else (47,111,237,255))
    glyph(d,'あ',b2,(0,0,0,0) if mono else (120,72,0,255))
    return im.resize((n,n),Image.LANCZOS)

# 안드로이드 적응형 아이콘
gradient(512).save('/tmp/icon/android-icon-background.png')
foreground(512, scale_area=0.68).save('/tmp/icon/android-icon-foreground.png')
foreground(432, mono=True, scale_area=0.68).save('/tmp/icon/android-icon-monochrome.png')
# iOS/일반 아이콘 (불투명 정사각형)
full=gradient(1024); full.alpha_composite(foreground(1024, scale_area=0.86)); full.convert('RGB').save('/tmp/icon/icon.png')
# 스플래시·파비콘
foreground(1024, scale_area=0.9).save('/tmp/icon/splash-icon.png')
fav=gradient(48); fav.alpha_composite(foreground(48, scale_area=0.95)); fav.save('/tmp/icon/favicon.png')
# 미리보기 (원형 마스크)
pv=gradient(512); pv.alpha_composite(foreground(512, scale_area=0.68))
m=Image.new('L',(512,512),0); ImageDraw.Draw(m).ellipse((0,0,511,511),fill=255)
out=Image.new('RGBA',(512,512),(246,247,249,255)); out.paste(pv,(0,0),m); out.save('/tmp/icon/preview.png')
