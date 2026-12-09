# 圖文選單（簡潔版）：左大格照片＋右邊 2x2 黑底金字
from PIL import Image, ImageDraw, ImageFont
F='/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc'
idx={}
for i in range(30):
    try:
        f=ImageFont.truetype(F,10,index=i)
        if 'TC' in ' '.join(f.getname()): idx[f.getname()[1]]=i
    except Exception: break
bold=lambda s: ImageFont.truetype(F,s,index=idx.get('Semibold',idx.get('Medium',0)))
reg=lambda s: ImageFont.truetype(F,s,index=idx.get('Regular',0))
W,H=2500,1686; LW=1250; GOLD=(242,201,76); INK=(245,241,232); MUTE=(150,145,136); BG=(20,20,20)
im=Image.new('RGB',(W,H),BG)
ph=Image.open('gen/v2.png').convert('RGB'); sc=H/ph.height; ph=ph.resize((round(ph.width*sc),H),Image.LANCZOS)
x=round((ph.width-LW)*0.5); ph=ph.crop((x,0,x+LW,H))
g=Image.new('L',(1,H))
for y in range(H): g.putpixel((0,y),int(240*max(0,(y-H*0.45)/(H*0.55))**1.3))
ph=Image.composite(Image.new('RGB',(LW,H),(12,12,12)),ph,g.resize((LW,H)))
im.paste(ph,(0,0)); d=ImageDraw.Draw(im)
def ctext(cx,y,t,f,fill): b=d.textbbox((0,0),t,font=f); d.text((cx-(b[2]-b[0])/2-b[0],y-b[1]),t,font=f,fill=fill)
ctext(LW//2,1190,'線上預約',bold(170),INK)
ctext(LW//2,1395,'送機・接機・包車',reg(72),(225,220,210))
# 金色膠囊按鈕
bw,bh=520,120; bx=(LW-bw)//2; by=1520
d.rounded_rectangle([bx,by,bx+bw,by+bh],60,fill=GOLD); ctext(LW//2,by+28,'點這裡預約',bold(62),(18,18,18))
cells=[('我的預約','查上車時間'),('打給司機','LINE 通話・手機'),('常見問題','車型・車資・須知'),('分享好友','傳給要出國的朋友')]
cw,ch=(W-LW)//2,H//2
for i,(t,s) in enumerate(cells):
    x0=LW+(i%2)*cw; y0=(i//2)*ch; cx=x0+cw//2
    ctext(cx,y0+300,t,bold(120),GOLD)
    ctext(cx,y0+470,s,reg(58),MUTE)
d.line([LW,0,LW,H],fill=(60,52,30),width=4)
d.line([LW+cw,40,LW+cw,H-40],fill=(48,48,48),width=3)
d.line([LW+40,ch,W-40,ch],fill=(48,48,48),width=3)
im.save('richmenu.jpg',quality=88,optimize=True); im.resize((1250,843)).save('gen/preview.jpg',quality=85)
