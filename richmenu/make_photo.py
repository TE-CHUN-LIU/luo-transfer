# 圖文選單（照片版）：GPT 生的紀實照片當底，中文用程式壓字（不讓 AI 寫字）
from PIL import Image, ImageDraw, ImageFont, ImageFilter
F='/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc'
idx={}
for i in range(30):
    try:
        f=ImageFont.truetype(F,10,index=i)
        if 'TC' in ' '.join(f.getname()): idx[f.getname()[1]]=i
    except Exception: break
bold=lambda s: ImageFont.truetype(F,s,index=idx.get('Semibold',idx.get('Medium',0)))
reg=lambda s: ImageFont.truetype(F,s,index=idx.get('Medium',idx.get('Regular',0)))
W,H=2500,1686; cw,ch=W//3,H//2
GOLD=(242,201,76); INK=(250,247,240)
cells=[('線上預約','送機・接機・包車','c1',0.42),('我的預約','會員中心・上車時間','c2',0.55),('直接來電','0906-800-735','c3',0.35),
       ('車型介紹','賓士 10 人座','c4',0.5),('車資說明','怎麼報價','c5',0.45),('接送須知','改班機・凌晨班機','c0',0.5)]
im=Image.new('RGB',(W,H),(18,18,18))
for i,(t,s,src,fx) in enumerate(cells):
    x0,y0=(i%3)*cw,(i//3)*ch; w=cw if i%3<2 else W-2*cw; h=ch if i<3 else H-ch
    ph=Image.open(f'gen/{src}.png').convert('RGB'); sc=max(w/ph.width,h/ph.height)
    ph=ph.resize((round(ph.width*sc),round(ph.height*sc)),Image.LANCZOS)
    left=round((ph.width-w)*fx); top=round((ph.height-h)*0.4)
    ph=ph.crop((left,top,left+w,top+h))
    # 下半部漸層壓暗，字才讀得到
    g=Image.new('L',(1,h)); 
    for y in range(h): g.putpixel((0,y), int(235*max(0,(y-h*0.35)/(h*0.65))**1.2))
    g=g.resize((w,h)); dark=Image.new('RGB',(w,h),(10,10,10)); ph=Image.composite(dark,ph,g)
    ph=Image.blend(ph,Image.new('RGB',(w,h),(10,10,10)),0.12)
    im.paste(ph,(x0,y0)); d=ImageDraw.Draw(im)
    if i==0: d.rectangle([x0,y0,x0+w,y0+14],fill=GOLD)
    f=bold(118); b=d.textbbox((0,0),t,font=f); tx=x0+58
    d.text((tx,y0+h-300-b[1]),t,font=f,fill=GOLD if i==0 else INK)
    f2=reg(60); b2=d.textbbox((0,0),s,font=f2)
    d.text((tx,y0+h-140-b2[1]),s,font=f2,fill=GOLD if i!=0 else INK)
d=ImageDraw.Draw(im)
for x in (cw,2*cw): d.line([x,0,x,H],fill=(12,12,12),width=6)
d.line([0,ch,W,ch],fill=(12,12,12),width=6)
im.save('richmenu.jpg',quality=86,optimize=True)
im.resize((1250,843)).save('gen/preview.jpg',quality=85)
import os; print(os.path.getsize('richmenu.jpg'))
