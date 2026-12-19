import {
  DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,RGBAFormat,
  UnsignedByteType,Vector2,type MeshStandardMaterial,
} from 'three';
import { bindAetherThreeMaps } from './clientThreeMaterials';

/** Original runtime textures, isolated to Scrapline. Color is stored in sRGB;
 * packed roughness/metalness and tangent normals remain linear data. */
export type ScraplineSurface='paint'|'rail'|'rubber';
const indexed={paint:0,rail:1,rubber:2} as const;
const tau=Math.PI*2;
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const byte=(v:number)=>Math.round(255*clamp(v));
const wrap=(n:number,p:number)=>(n%p+p)%p;
const fade=(v:number)=>v*v*(3-2*v);
function hash(x:number,y:number,seed:number){
  let h=Math.imul(x+151,0x297a2d39)^Math.imul(y+71,0x1b873593)^Math.imul(seed+17,0x5bd1e995);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)/4294967295;
}
function lattice(u:number,v:number,xs:number,ys:number,seed:number){
  const x=u*xs,y=v*ys,xi=Math.floor(x),yi=Math.floor(y);
  const x0=wrap(xi,xs),x1=wrap(xi+1,xs),y0=wrap(yi,ys),y1=wrap(yi+1,ys);
  const dx=fade(x-xi),dy=fade(y-yi);
  return mix(mix(hash(x0,y0,seed),hash(x1,y0,seed),dx),mix(hash(x0,y1,seed),hash(x1,y1,seed),dx),dy);
}
function surface(kind:ScraplineSurface,u:number,v:number):readonly [number,number,number,number]{
  const k=indexed[kind],major=lattice(u,v,3,3,k),cloud=lattice(u,v,7,9,k+9);
  const micro=lattice(u,v,52,61,k+31);
  if(kind==='paint'){
    // Powder-coated enamel. Clouds and fine application stipple, not a repeating chip mask.
    const pores=Math.pow(micro,4);
    return [.90+.08*major+.031*(cloud-.5)-.07*pores,.50+.18*cloud+.10*pores,.055, .39*micro+.25*cloud];
  }
  if(kind==='rail'){
    // A long-grain finish cut by irregular brushing; all parameters wrap at the UV edges.
    const brush=lattice(u,v,5,71,29),oxide=clamp((lattice(u,v,8,7,15)-.57)*2.1);
    return [.77+.17*major+.10*(brush-.5)-.21*oxide,.30+.23*cloud+.23*oxide,.88-.27*oxide,.53*brush+.17*micro];
  }
  // Seamless diagonal relief impressed in molded rubber, with broad mold variation.
  const tread=Math.pow(.5+.5*Math.cos(tau*(u*12+v*8)+.39*Math.sin(tau*v*4)),10);
  return [.65+.16*major+.10*micro-.13*tread,.72+.18*cloud-.05*tread,.015,.42*micro+.34*tread];
}

export function bakeScraplineSurface(kind:ScraplineSurface,size:64|128|256=128) {
  const color=new Uint8Array(size*size*4),packed=new Uint8Array(color.length),normal=new Uint8Array(color.length);
  const heights=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,p=i*4;
    const [shade,rough,metal,height]=surface(kind,(x+.5)/size,(y+.5)/size);
    const cool=kind==='rail'?.027:kind==='rubber'?.013:0;
    color.set([byte(shade-cool),byte(shade-cool*.33),byte(shade),255],p);
    packed.set([255,byte(rough),byte(metal),255],p);
    heights[i]=height;
  }
  const at=(x:number,y:number)=>heights[wrap(y,size)*size+wrap(x,size)]!;
  const strength=kind==='rubber'?.88:kind==='rail'?.56:.49;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const nx=(at(x-1,y)-at(x+1,y))*strength,ny=(at(x,y-1)-at(x,y+1))*strength;
    const d=Math.hypot(nx,ny,1);
    normal.set([byte(.5+.5*nx/d),byte(.5+.5*ny/d),byte(.5+.5/d),255],(y*size+x)*4);
  }
  return {color,packed,normal};
}

function raster(data:Uint8Array,size:number){
  const tex=new DataTexture(data,size,size,RGBAFormat,UnsignedByteType);
  tex.wrapS=RepeatWrapping;tex.wrapT=RepeatWrapping;
  tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter;tex.generateMipmaps=true;
  tex.anisotropy=4;tex.needsUpdate=true;
  return tex;
}

type FinishSet=Record<ScraplineSurface,MeshStandardMaterial>;
let users=0;
let cache:Record<ScraplineSurface,readonly [DataTexture,DataTexture,DataTexture]>|undefined;
export function applyScraplineSurfaceMaterials(finishes:FinishSet){
  const kinds=Object.keys(indexed) as ScraplineSurface[];
  if(!cache){
    const size=128;
    cache=Object.fromEntries(kinds.map(kind=>{
      const {color,packed,normal}=bakeScraplineSurface(kind,size);
      return [kind,[raster(color,size),raster(packed,size),raster(normal,size)] as const];
    })) as NonNullable<typeof cache>;
  }
  users++;
  for(const kind of kinds){
    const mat=finishes[kind];
    const [color,packed,normal]=cache[kind];
    bindAetherThreeMaps(mat,{baseColor:color,normal,orm:packed});
    mat.roughness=1;mat.metalness=1;mat.normalScale=new Vector2(1,1);
  }
  let live=true;
  return()=>{
    if(!live)return;live=false;
    if(--users)return;
    for(const kind of kinds)for(const tex of cache![kind])tex.dispose();
    cache=undefined;
  };
}
