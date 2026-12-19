from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parents[2]/'src/features/activities/scraplineBasinAssets'
out.mkdir(parents=True,exist_ok=True)
r=np.random.default_rng(411)
n=1024
def octave(m):
    ar=r.random((m,m))
    a=Image.fromarray(np.uint8(np.tile(ar,(3,3))*255))
    q=a.resize((n*3,n*3),Image.Resampling.BICUBIC)
    return np.asarray(q,dtype=np.float32)[n:2*n,n:2*n]/255-.5
m1,m2,m3,m4,m5=[octave(k) for k in (8,24,71,200,430)]
y,x=np.mgrid[0:n,0:n]/n
ripple=np.sin((y*29+x*8+m2*1.1)*np.pi*2)*(.028+m1*.028)
ground=m1*.21+m2*.15+m3*.085+m4*.048+m5*.026+ripple
rock=m1*.33+m2*.19+m3*.14+m4*.053+m5*.025+.054*np.sin((y*8+m1*.25+m2*.08)*np.pi*2)
for name,h,light in [('dust',ground,(192,131,82)),('strata',rock,(175,103,63))]:
    base=np.array(light)[None,None,:]+h[...,None]*np.array([198,164,132])[None,None,:]
    flecks=(m5>.35)*(m3<.025)
    base+=flecks[...,None]*np.array([9,7,5])
    Image.fromarray(np.uint8(np.clip(base,0,255))).save(out/(name+'-color.webp'),quality=88)
    dx=np.roll(h,-1,1)-np.roll(h,1,1);dy=np.roll(h,-1,0)-np.roll(h,1,0)
    vectors=np.stack((-dx*6,dy*6,np.ones_like(h)),axis=2)
    vectors/=np.linalg.norm(vectors,axis=2,keepdims=True)
    Image.fromarray(np.uint8((vectors*.5+.5)*255)).save(out/(name+'-normal.webp'),quality=94)
    rough=np.uint8(np.clip(218+h*95,0,255))
    Image.fromarray(rough).convert('RGB').save(out/(name+'-rough.webp'),quality=83)
