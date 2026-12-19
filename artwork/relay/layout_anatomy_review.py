"""Typeset unmodified rendered cards. Needs Pillow; never crops or rescales panels selectively."""
from pathlib import Path
import argparse
import json
from PIL import Image,ImageDraw,ImageFont

parser=argparse.ArgumentParser()
parser.add_argument('render_dir',type=Path)
parser.add_argument('--font',default='DejaVuSans.ttf')
parser.add_argument('--bold-font',default='DejaVuSans-Bold.ttf')
args=parser.parse_args()
source=args.render_dir
meta=json.loads((source/'measurements.json').read_text())
columns=('reference','synthetic','ember','frost')
labels=('HUMAN REFERENCE','SYNTHETIC CHASSIS','EMBER','FROST')
colors=('#ddd8cb','#93bfbf','#ff6b45','#aacbff')
angles=('front','side','rear','three-quarter')
first=meta['framing']['front']
w,h=first['width'],first['height']
frame_w=90+4*w+3*16+40
band=148
footer=92
def ft(size,bold=False):return ImageFont.truetype(args.bold_font if bold else args.font,size)
def render_row(view):
    card=Image.new('RGB',(frame_w,band+h+footer),'#10171d')
    draw=ImageDraw.Draw(card)
    draw.rectangle((0,0,9,band+h+footer),fill='#ff4d24')
    draw.text((40,27),'RELAY',font=ft(43,True),fill='#faf9f7')
    draw.text((216,32),f'ANATOMY STUDY / {view.upper()}',font=ft(31,True),fill='#aebfcd')
    subtitle='Orthographic · same origin, pose and scale · meters marked on the left'
    if view=='cranial':subtitle='Head study · identical camera and 0.434 m vertical framing'
    draw.text((40,83),subtitle,font=ft(23),fill='#9cacb9')
    for idx,(key,label,color) in enumerate(zip(columns,labels,colors)):
        x=90+idx*(w+16)
        picture=Image.open(source/f'{key}-{view}.png').convert('RGB')
        if picture.size!=(w,h):raise ValueError(f'Unexpected canvas: {key}-{view}')
        card.paste(picture,(x,band))
        draw.rectangle((x,band-7,x+w-1,band-1),fill=color)
        draw.text((x+10,band+h+23),label,font=ft(27,True),fill=color)
    if view=='cranial':return card
    framing=meta['framing'][view]
    baseline=framing['floor_y']
    k=(baseline-framing['reference_184cm_y'])/1.84
    for m in (0,.5,1.0,1.5,1.84):
        y=round(band+baseline-m*k)
        draw.line((66,y,87,y),fill='#9bafbf',width=2)
        draw.text((13,y-12),f'{m:g}',font=ft(18),fill='#c0cdd8')
    return card

combined=Image.new('RGB',(frame_w,4*(band+h+footer)),'#10171d')
for i,angle in enumerate(angles):
    row=render_row(angle)
    row.save(source/f'BOARD-{angle}.jpg',quality=93,optimize=True,subsampling=0)
    combined.paste(row,(0,i*row.height))
combined.save(source/'BOARD-all-views.jpg',quality=91,optimize=True,subsampling=0)

if 'cranial_framing' in meta:render_row('cranial').save(source/'BOARD-cranial.jpg',quality=93,optimize=True,subsampling=0)
