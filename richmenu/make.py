from PIL import Image, ImageDraw, ImageFont
F='/System/Library/AssetsV2/com_apple_MobileAsset_Font8/86ba2c91f017a3749571a82f2c6d890ac7ffb2fb.asset/AssetData/PingFang.ttc'
idx={}
for i in range(30):
    try:
        f=ImageFont.truetype(F,10,index=i); n=' '.join(f.getname())
        if 'TC' in n: idx[f.getname()[1]]=i
    except Exception: break
print(idx)
bold=lambda s: ImageFont.truetype(F,s,index=idx.get('Semibold',idx.get('Medium',0)))
reg=lambda s: ImageFont.truetype(F,s,index=idx.get('Regular',0))
W,H=2500,1686; cw,ch=W//3,H//2
im=Image.new('RGB',(W,H),(18,18,18)); d=ImageDraw.Draw(im)
GOLD=(242,201,76); INK=(243,239,230); MUTE=(169,163,154)
cells=[('線上預約','送機・接機・包車',True),('我的預約','查上車時間',False),('直接來電','0906-800-735',False),
       ('車型介紹','載客與行李',False),('車資說明','怎麼報價',False),('接送須知','改班機・凌晨班機',False)]
def icon(cx,cy,k,col):
    w=10
    if k==0: # car
        d.rounded_rectangle([cx-120,cy-20,cx+120,cy+50],20,outline=col,width=w); d.polygon([(cx-80,cy-20),(cx-50,cy-70),(cx+50,cy-70),(cx+80,cy-20)],outline=col,width=w)
        for x in (cx-70,cx+70): d.ellipse([x-24,cy+30,x+24,cy+78],fill=(18,18,18) if col!=(18,18,18) else GOLD,outline=col,width=w)
    if k==1: # ticket list
        d.rounded_rectangle([cx-90,cy-80,cx+90,cy+80],16,outline=col,width=w)
        for y in (cy-35,cy+5,cy+45): d.line([cx-55,y,cx+55,y],fill=col,width=w)
    if k==2: # phone
        d.rounded_rectangle([cx-60,cy-95,cx+60,cy+95],24,outline=col,width=w); d.line([cx-20,cy+65,cx+20,cy+65],fill=col,width=w)
    if k==3: # seats
        for x in (cx-60,cx+60): d.rounded_rectangle([x-40,cy-70,x+40,cy+20],14,outline=col,width=w); d.line([x-50,cy+50,x+50,cy+50],fill=col,width=w)
    if k==4: # coin
        d.ellipse([cx-85,cy-85,cx+85,cy+85],outline=col,width=w); t='$'; f=bold(120); b=d.textbbox((0,0),t,font=f); d.text((cx-(b[2]-b[0])/2-b[0],cy-(b[3]-b[1])/2-b[1]),t,font=f,fill=col)
    if k==5: # plane
        d.polygon([(cx-110,cy+10),(cx+110,cy-40),(cx+120,cy-20),(cx-100,cy+30)],outline=col,width=w)
        d.polygon([(cx-10,cy-10),(cx+30,cy-90),(cx+55,cy-90),(cx+40,cy-20)],outline=col,width=w)
        d.polygon([(cx-20,cy+20),(cx+10,cy+90),(cx+35,cy+90),(cx+30,cy+5)],outline=col,width=w)
for i,(t,s,hi) in enumerate(cells):
    x0,y0=(i%3)*cw,(i//3)*ch
    if hi: d.rectangle([x0,y0,x0+cw,y0+ch],fill=GOLD)
    fg=(18,18,18) if hi else GOLD; tc=(18,18,18) if hi else INK; sc=(60,48,0) if hi else MUTE
    cx=x0+cw//2; icon(cx,y0+270,i,fg)
    f=bold(112); b=d.textbbox((0,0),t,font=f); d.text((cx-(b[2]-b[0])/2-b[0],y0+430),t,font=f,fill=tc)
    f=reg(62); b=d.textbbox((0,0),s,font=f); d.text((cx-(b[2]-b[0])/2-b[0],y0+590),s,font=f,fill=sc)
for x in (cw,2*cw): d.line([x,0,x,H],fill=(51,51,51),width=4)
d.line([0,ch,W,ch],fill=(51,51,51),width=4)
im.save('richmenu.jpg',quality=88); print('ok')
