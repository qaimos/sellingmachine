from PIL import Image, ImageDraw, ImageFont
import glob
NAVY=(15,27,45); TEAL=(45,212,191); WHITE=(245,248,250); ORANGE=(251,146,60)
P=sorted(glob.glob('/usr/share/fonts/truetype/sand-box/google/Poppins/Poppins-Bold.ttf'))
S=sorted(glob.glob('/usr/share/fonts/truetype/sand-box/google/Poppins/Poppins-Medium.ttf'))
def font(lst,size):
    return ImageFont.truetype(lst[0], size) if lst else ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size)

def mark(d, cx, cy, s, bg=NAVY):
    # cart basket body: trapezoid, with SM in it
    w=s*1.0; h=s*0.62
    x0,y0=cx-w/2, cy-h/2+s*0.08
    body=[(x0, y0),(x0+w, y0),(x0+w*0.88, y0+h),(x0+w*0.12, y0+h)]
    d.polygon(body, fill=TEAL)
    # handle: line from left-top going up-left
    d.line([(x0-s*0.22, y0-s*0.18),(x0-s*0.06, y0-s*0.18),(x0+s*0.02, y0)], fill=WHITE, width=int(s*0.07), joint='curve')
    # wheels
    r=s*0.075
    for wx in (x0+w*0.25, x0+w*0.75):
        wy=y0+h+s*0.13
        d.ellipse([wx-r,wy-r,wx+r,wy+r], fill=ORANGE)
    f=font(P,int(s*0.38))
    t='SM'
    bb=d.textbbox((0,0),t,font=f)
    d.text((cx-(bb[2]-bb[0])/2-bb[0], y0+h/2-(bb[3]-bb[1])/2-bb[1]), t, font=f, fill=NAVY)

# avatar 400x400, supersampled
k=4
av=Image.new('RGB',(400*k,400*k),NAVY)
d=ImageDraw.Draw(av)
# subtle ring
d.ellipse([20*k,20*k,380*k,380*k], outline=(30,48,72), width=6*k)
mark(d, 200*k, 195*k, 250*k)
av=av.resize((400,400), Image.LANCZOS); av.save('avatar.png')

b=Image.new('RGB',(1500*2,500*2),NAVY)
d=ImageDraw.Draw(b)
k=2
# decorative faint grid lines
for x in range(0,1500,60):
    d.line([(x*k,0),(x*k,500*k)], fill=(19,33,54), width=2)
for y in range(0,500,60):
    d.line([(0,y*k),(1500*k,y*k)], fill=(19,33,54), width=2)
mark(d, 750*k, 120*k, 150*k)
f1=font(P,64*k)
t='SellingMachine'
bb=d.textbbox((0,0),t,font=f1)
d.text((750*k-(bb[2]-bb[0])/2-bb[0], 262*k-bb[1]), t, font=f1, fill=WHITE)
f2=font(S,36*k)
t='Open storefront engine, built in public'
bb=d.textbbox((0,0),t,font=f2)
d.text((750*k-(bb[2]-bb[0])/2-bb[0], 360*k-bb[1]), t, font=f2, fill=TEAL)
d.rounded_rectangle([690*k,440*k,810*k,447*k], radius=3*k, fill=ORANGE)
b=b.resize((1500,500), Image.LANCZOS); b.save('banner.png')
for f in ('avatar.png','banner.png'):
    print(f, Image.open(f).size, Image.open(f).mode)
