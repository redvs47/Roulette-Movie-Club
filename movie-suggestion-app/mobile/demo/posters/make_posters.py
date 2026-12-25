# Draws the made-up posters for the web demo (python3 make_posters.py, needs Pillow).
# Uses the Roboto fonts that ship with the Flutter SDK.
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, os, random, shutil
W,H=500,750
F=os.path.join(os.environ.get('FLUTTER_ROOT') or os.path.dirname(os.path.dirname(os.path.realpath(shutil.which('flutter')))),'bin/cache/artifacts/material_fonts/')
def font(name,size): return ImageFont.truetype(F+name,size)
def grad(top,bot):
    im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im)
    for y in range(H):
        t=y/(H-1); d.line([(0,y),(W,y)],fill=tuple(int(top[i]+(bot[i]-top[i])*t) for i in range(3)))
    return im
def hx(h): h=h.lstrip('#'); return tuple(int(h[i:i+2],16) for i in (0,2,4))
def glow(im,xy,r,col,a=120):
    lay=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(lay)
    d.ellipse([xy[0]-r,xy[1]-r,xy[0]+r,xy[1]+r],fill=col+(a,)); lay=lay.filter(ImageFilter.GaussianBlur(r*0.6))
    im.paste(lay,(0,0),lay)
def hills(d,base,amp,col,seed,step=25):
    random.seed(seed); pts=[(0,H)]
    phase=random.random()*6
    for x in range(0,W+step,step):
        y=base+amp*math.sin(x/90+phase)+random.uniform(-amp*0.3,amp*0.3); pts.append((x,y))
    pts.append((W,H)); d.polygon(pts,fill=col)
def title(im,t,sub,col=(245,245,247),pos='bottom'):
    d=ImageDraw.Draw(im)
    words=t.upper().split(); lines=[]; cur=''
    f=font('Roboto-Black.ttf',58)
    for w in words:
        test=(cur+' '+w).strip()
        if d.textlength(test,font=f)>W-60 and cur: lines.append(cur); cur=w
        else: cur=test
    lines.append(cur)
    lh=62; total=lh*len(lines)
    y0=H-70-total if pos=='bottom' else 60
    shade=Image.new('RGBA',(W,H),(0,0,0,0)); sd=ImageDraw.Draw(shade)
    if pos=='bottom':
        for y in range(H-300,H): sd.line([(0,y),(W,y)],fill=(0,0,0,int(170*(y-(H-300))/300)))
    im.paste(shade,(0,0),shade); d=ImageDraw.Draw(im)
    for i,l in enumerate(lines): d.text((W/2,y0+i*lh),l,font=f,fill=col,anchor='ma')
    d.text((W/2,y0+total+10),sub.upper(),font=font('Roboto-Medium.ttf',16),fill=col+(0,) if False else (210,210,218),anchor='ma')
def stars(d,n,seed,area=0.5):
    random.seed(seed)
    for _ in range(n):
        x=random.randint(0,W); y=random.randint(0,int(H*area)); r=random.choice([1,1,1,2])
        d.ellipse([x-r,y-r,x+r,y+r],fill=(255,255,255))
P={}
def poster(fn):
    P[fn.__name__]=fn; return fn
@poster
def midnight_ferry():
    im=grad(hx('#0b1f3a'),hx('#02060d')); d=ImageDraw.Draw(im); stars(d,90,1,0.45)
    glow(im,(360,170),70,(200,220,255),150); d.ellipse([320,130,400,210],fill=(235,240,250))
    d.rectangle([0,470,W,H],fill=(6,18,34))
    for i in range(14): y=480+i*14; d.line([(0,y),(W,y)],fill=(20,45,75),width=2)
    d.polygon([(110,470),(390,470),(360,510),(140,510)],fill=(12,12,16)); d.rectangle([170,430,330,470],fill=(14,14,18)); d.rectangle([215,400,250,430],fill=(14,14,18))
    for x in range(180,325,18): d.rectangle([x,442,x+9,452],fill=(255,205,120))
    for x in range(170,340,22): d.line([(x,515),(x+6,560)],fill=(255,205,120),width=2)
    title(im,'Midnight Ferry','A Reel Society sample film')
    return im
@poster
def the_last_orchard():
    im=grad(hx('#f7b267'),hx('#7a2e1a')); d=ImageDraw.Draw(im)
    glow(im,(250,330),110,(255,230,160),180); d.ellipse([190,270,310,390],fill=(255,226,160))
    hills(d,420,15,(120,50,30),3)
    for row,(y,s) in enumerate([(430,26),(470,34),(520,44),(590,58)]):
        for x in range(-20,W+60,int(s*2.4)):
            xx=x+(row%2)*s; d.rectangle([xx-3,y,xx+3,y+s*0.8],fill=(40,18,12)); d.ellipse([xx-s,y-s*1.2,xx+s,y+s*0.3],fill=(55+row*6,25,15))
    title(im,'The Last Orchard','A Reel Society sample film')
    return im
@poster
def low_tide():
    im=grad(hx('#cfe3ea'),hx('#7fa7b5')); d=ImageDraw.Draw(im)
    glow(im,(150,200),60,(255,255,240),160); d.ellipse([120,170,180,230],fill=(255,252,235))
    d.rectangle([0,380,W,H],fill=(150,180,186)); d.polygon([(0,520),(W,470),(W,H),(0,H)],fill=(214,196,160))
    for i,x in enumerate(range(260,500,30)): h=80-i*6; d.rectangle([x,380-h+i*10,x+10,470+i*4],fill=(60,52,44))
    d.rectangle([250,368,W,380],fill=(70,60,50))
    title(im,'Low Tide','A Reel Society sample film',(20,30,40) if False else (245,245,247))
    return im
@poster
def hollow_creek():
    im=grad(hx('#1d2b22'),hx('#060a07')); d=ImageDraw.Draw(im)
    glow(im,(250,250),160,(120,160,130),90)
    random.seed(4)
    for i in range(26):
        x=random.randint(-20,W+20); w=random.randint(14,34); d.rectangle([x,0,x+w,H],fill=(10+random.randint(0,12),20+random.randint(0,12),14))
    d.polygon([(210,H),(290,H),(260,420),(245,420)],fill=(90,120,130))
    fog=Image.new('RGBA',(W,H),(0,0,0,0)); fd=ImageDraw.Draw(fog); fd.rectangle([0,380,W,480],fill=(200,210,205,90)); fog=fog.filter(ImageFilter.GaussianBlur(30)); im.paste(fog,(0,0),fog)
    title(im,'Hollow Creek','A Reel Society sample film')
    return im
@poster
def paper_lanterns():
    im=grad(hx('#2b1846'),hx('#e07a5f')); d=ImageDraw.Draw(im); stars(d,40,5,0.3)
    hills(d,560,20,(35,20,45),6)
    random.seed(7)
    for _ in range(22):
        x=random.randint(30,W-30); y=random.randint(80,520); s=random.randint(10,26)
        glow(im,(x,y),s*2,(255,170,80),110); d=ImageDraw.Draw(im); d.rounded_rectangle([x-s*0.7,y-s,x+s*0.7,y+s],radius=s*0.4,fill=(255,190,110))
    title(im,'Paper Lanterns','A Reel Society sample film')
    return im
@poster
def signal_lost():
    im=grad(hx('#5c1f22'),hx('#140708')); d=ImageDraw.Draw(im)
    glow(im,(250,560),180,(255,80,60),90)
    d.polygon([(250,140),(205,600),(295,600)],outline=(20,8,8),width=8)
    for y in range(180,600,40): d.line([(250-(y-140)*0.1,y),(250+(y-140)*0.1,y)],fill=(20,8,8),width=4)
    d.ellipse([240,128,260,148],fill=(255,70,60))
    for r in (40,70,100): d.arc([250-r,138-r,250+r,138+r],200,340,fill=(255,120,100),width=3)
    random.seed(8)
    for _ in range(800): x=random.randint(0,W); y=random.randint(0,H); d.point((x,y),fill=(255,255,255) if random.random()<0.5 else (0,0,0))
    title(im,'Signal Lost','A Reel Society sample film')
    return im
@poster
def glass_garden():
    im=grad(hx('#cfe8d5'),hx('#2f6a4f')); d=ImageDraw.Draw(im)
    d.polygon([(70,620),(70,330),(250,200),(430,330),(430,620)],fill=(190,225,205))
    for x in range(70,431,45): d.line([(x,620),(x,330 if x in (70,430) else 330-(180-abs(x-250))*0.72)],fill=(60,90,75),width=4)
    for y in range(360,620,52): d.line([(70,y),(430,y)],fill=(60,90,75),width=3)
    random.seed(9)
    for _ in range(40): x=random.randint(85,415); y=random.randint(420,610); r=random.randint(10,26); d.ellipse([x-r,y-r,x+r,y+r],fill=(40+random.randint(0,40),110+random.randint(0,50),70))
    title(im,'Glass Garden','A Reel Society sample film')
    return im
@poster
def northbound():
    im=grad(hx('#061224'),hx('#0b0b0e')); d=ImageDraw.Draw(im); stars(d,70,10,0.5)
    aur=Image.new('RGBA',(W,H),(0,0,0,0)); ad=ImageDraw.Draw(aur)
    for i in range(6): ad.arc([-200+i*20,40+i*15,700-i*20,500+i*10],190,350,fill=(80,220,160,70),width=18)
    aur=aur.filter(ImageFilter.GaussianBlur(10)); im.paste(aur,(0,0),aur); d=ImageDraw.Draw(im)
    d.rectangle([0,430,W,H],fill=(14,16,22))
    d.polygon([(245,430),(255,430),(420,H),(80,H)],fill=(30,30,36))
    d.line([(248,430),(140,H)],fill=(170,170,180),width=4); d.line([(252,430),(360,H)],fill=(170,170,180),width=4)
    for i in range(12): t=(i/12)**1.6; y=430+t*(H-430); hw=5+t*150; d.line([(250-hw,y),(250+hw,y)],fill=(70,60,50),width=max(2,int(t*8)))
    title(im,'Northbound','A Reel Society sample film')
    return im
def simple(name,top,bot,motif):
    def fn():
        im=grad(hx(top),hx(bot)); d=ImageDraw.Draw(im); motif(im,d); title(im,name,'A Reel Society sample film'); return im
    fn.__name__=name.lower().replace(' ','_'); P[fn.__name__]=fn
def diner(im,d):
    d.rectangle([60,330,440,560],fill=(30,30,40)); d.rounded_rectangle([90,250,410,320],radius=20,outline=(255,90,160),width=6)
    d.text((250,285),'DINER',font=font('Roboto-Black.ttf',40),fill=(255,120,180),anchor='mm')
    for x in range(85,420,60): d.rectangle([x,380,x+45,440],fill=(255,214,140))
simple('Starlight Diner','#1a1036','#05040a',diner)
def valley(im,d):
    glow(im,(330,250),60,(255,240,200),140)
    for i,c in enumerate(['#8fa8c8','#6f8db3','#4f6f98','#34507a']): hills(d,330+i*70,40-i*5,hx(c),20+i)
simple('The Quiet Valley','#f3d9c4','#9bb3d1',valley)
def kites(im,d):
    hills(d,600,15,(120,90,60),30)
    for (x,y,c) in [(150,220,(205,120,60)),(320,160,(230,160,70)),(260,330,(180,90,50))]:
        d.polygon([(x,y-40),(x+30,y),(x,y+50),(x-30,y)],fill=c); d.line([(x,y+50),(x-60,y+260)],fill=(80,60,40),width=2)
simple('Copper Kites','#9ad0ec','#f0d9b5',kites)
def rain(im,d):
    random.seed(11)
    for _ in range(260): x=random.randint(0,W); y=random.randint(0,H); d.line([(x,y),(x-6,y+24)],fill=(160,180,210),width=1)
    d.pieslice([170,330,330,450],180,360,fill=(200,60,70)); d.line([(250,390),(250,500)],fill=(30,30,40),width=5)
simple('Rainbound','#2f3a52','#11141c',rain)
def market(im,d):
    for i,x in enumerate(range(20,480,92)):
        d.polygon([(x,420),(x+80,420),(x+90,450),(x-10,450)],fill=[(200,70,60),(230,160,60),(70,120,180)][i%3]); d.rectangle([x,450,x+80,540],fill=(40,30,30))
    random.seed(12)
    for x in range(0,W,24): y=330+12*math.sin(x/40); glow(im,(x,y),10,(255,200,120),140); ImageDraw.Draw(im).ellipse([x-4,y-4,x+4,y+4],fill=(255,220,150))
simple('Night Market','#1b1030','#0b0b0e',market)
def harbor(im,d):
    d.rectangle([0,480,W,H],fill=(14,30,48))
    d.polygon([(330,480),(370,480),(362,260),(338,260)],fill=(235,235,240)); d.rectangle([332,240,368,262],fill=(40,40,48))
    glow(im,(350,250),70,(255,230,150),160)
    d=ImageDraw.Draw(im); d.polygon([(350,250),(0,180),(0,320)],fill=(255,240,180))
simple('Old Harbor Lights','#22324f','#0a0f1a',harbor)
if __name__=='__main__':
    import sys
    for k,fn in P.items():
        im=fn().convert('RGB'); im.save(f'{k}.jpg',quality=86)
    print(sorted(P))
