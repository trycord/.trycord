// Original repeating albedo/oxide masks. Every finish has its own layer so
// mipmaps cannot borrow pixels from neighboring materials.
export const relayMaterial={concrete:1,steel:2,tread:3,alloy:4,ceramic:5,rubber:6,wetConcrete:7} as const;
export type RelayMaterial=typeof relayMaterial[keyof typeof relayMaterial];
export const relayTileSize=128;
export const relayTileLayers=5;

function noise(x:number,y:number,seed:number){
  const value=Math.imul(x+19,374761393)+Math.imul(y+71,668265263)+Math.imul(seed,144664877);
  return ((Math.imul(value^(value>>>13),1274126177)>>>24)&255)/255;
}
const wrap=(n:number,s:number)=>((n%s)+s)%s;
const byte=(n:number)=>Math.max(0,Math.min(255,Math.round(n)));

// Wrap the control lattice, not just the final samples, so filtering across a
// tile border gives the same grain distribution as filtering through its middle.
function grain(x:number,y:number,sx:number,sy:number,seed:number){
  const ix=Math.floor(x/sx),iy=Math.floor(y/sy),fx=(x%sx)/sx,fy=(y%sy)/sy;
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy),nx=relayTileSize/sx,ny=relayTileSize/sy;
  const sample=(a:number,b:number)=>noise(wrap(a,nx),wrap(b,ny),seed);
  const a=sample(ix,iy),b=sample(ix,iy+1);
  return a+(sample(ix+1,iy)-a)*u+(b-a)*v
    +(sample(ix+1,iy+1)-b-sample(ix+1,iy)+a)*u*v;
}

export function makeRelayTiles() {
  const size=relayTileSize, pixels=new Uint8Array(size*size*4*relayTileLayers);
  for(let layer=0;layer<relayTileLayers;layer++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let shade=128, oxide=0;
    const grit=noise(x,y,layer);
    if(layer===relayMaterial.concrete){
      // Staggered cast slabs: dark cuts, chipped lips and distinct exposed aggregate.
      const wy=y%64,wx=wrap(x+(y>=64?32:0),64);
      const joint=Math.min(wx,wy), patch=grain(x,y,32,32,41);
      shade+=(patch-.5)*68+(grain(x,y,8,8,62)-.5)*37+(grit-.5)*30;
      if(joint<2)shade-=62;
      else if(joint<5)shade+=grit>.30?30:-23;
      if(grit>.94 || (patch<.29 && grit>.55))shade-=29;
      // Thin branching cracks remain part of the slab, not geometry.
      const fault=23+Math.floor(wy*.21)+(wy>23?3:0)+Math.floor(wy/8)%3;
      if(wy>11&&wy<54&&(wx===fault||(wy>32&&wx===fault-Math.floor((wy-31)*.39))))shade-=47;
      if(wx>51&&wy>44&&grit>.64){shade-=21;oxide=32;}
    }else if(layer===relayMaterial.steel){
      // Rolled panels with recessed seams, flush fasteners and chips in the paint.
      const seam=Math.min(x,y%64), tail=Math.min(127-x,63-y%64);
      const paint=grain(x,y,32,16,11), streak=grain(x,y,32,4,16);
      shade+=(paint-.5)*49+(streak-.5)*29+(grit-.5)*13;
      if(seam<2)shade-=68;
      else if(seam<5)shade+=32;
      if(tail<3)shade-=34;
      if(((paint>.58&&streak>.59)||(tail<7&&streak>.57))&&grit>.39){
        shade-=36;oxide=96;
        if(grit>.94)shade+=74;
      }
      const dx=Math.min(Math.abs(x-10),Math.abs(x-117));
      const dy=Math.min(Math.abs(y%64-9),Math.abs(y%64-53));
      if(dx*dx+dy*dy<17)shade+=dy<=2&&x%3===0?37:-57;
    }else if(layer===relayMaterial.tread){
      // Staggered diamond-plate lugs, with a bright shoulder and cast dark edge.
      const row=Math.floor(y/16),u=wrap(x+(row%2?8:0),16)-8,v=y%16-8;
      const lug=Math.abs((row%2?u:-u)+v*.83)*.6+Math.abs(v);
      shade-=18;
      shade+=(grain(x,y,32,32,23)-.5)*47+(grit-.5)*24;
      if(lug<4.8)shade+=v<=0?66:44;
      else if(lug<7.3&&v>0)shade-=34;
      if(x<2||y%64<2||x>=126)shade-=37;
    }else if(layer===relayMaterial.alloy){
      // Machined grain across longer plates, separated by a shadowed gasket.
      shade+=(grain(x,y,32,16,31)-.5)*51+(grain(x,y,32,2,32)-.5)*53+(grit-.5)*12;
      if(y%64<2)shade-=62;
      else if(y%64<5)shade+=32;
      if(x%64<3&&y%64>6)shade-=37;
      if(8<x&&x<119&&grain(x,y,32,2,57)>.68&&grit>.66)shade+=26;
    }
    const offset=((layer*size+y)*size+x)*4;
    pixels[offset]=byte(shade);pixels[offset+1]=oxide;pixels[offset+3]=255;
  }
  return pixels;
}

// Layer zero was never sampled by the arena shader. Each other layer needs
// one full-resolution shade byte; only concrete and steel have an oxide mask,
// and each mask has exactly two original values. Retain every close texel as
// one bit and keep real filterable coverage at smaller mip levels.
const shadeLayers=relayTileLayers-1;
const oxideLayers=2;
const bitsWidth=relayTileSize/8;
const oxideMipSize=relayTileSize/2;
const oxideLevel=(layer:number)=>layer===relayMaterial.concrete?32:96;
const mipBytes=(size:number,layers:number)=>{
  let bytes=0;
  for(let n=size;n>=1;n>>=1)bytes+=n*n*layers;
  return bytes;
};
export function packRelayMaterials(source=makeRelayTiles()){
  const size=relayTileSize,pixels=size*size;
  if(source.length!==pixels*4*relayTileLayers)throw new RangeError('Unexpected Relay material interleave');
  const shade=new Uint8Array(pixels*shadeLayers);
  const oxideBits=new Uint8Array(bitsWidth*size*oxideLayers);
  const oxideCoverage=new Uint8Array(oxideMipSize*oxideMipSize*oxideLayers);
  for(let layer=1;layer<=shadeLayers;layer++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const texel=(layer*pixels+y*size+x)*4;
    shade[(layer-1)*pixels+y*size+x]=source[texel]!;
    if(layer>oxideLayers)continue;
    const oxide=source[texel+1]!;
    if(oxide!==0&&oxide!==oxideLevel(layer))throw new RangeError('Relay oxide mask must remain binary');
    if(oxide)oxideBits[((layer-1)*size+y)*bitsWidth+(x>>3)]!|=1<<(x&7);
    if((x&1)||(y&1))continue;
    const a=source[texel+1]!+source[texel+5]!+source[texel+size*4+1]!+source[texel+size*4+5]!;
    oxideCoverage[((layer-1)*oxideMipSize+(y>>1))*oxideMipSize+(x>>1)]=Math.round(a/4);
  }
  return {shade,oxideBits,oxideCoverage};
}
export const relayMaterialUploadBudget={
  shadeLayers,oxideLayers,bitsWidth,oxideMipSize,
  baseBytes:relayTileSize**2*shadeLayers+bitsWidth*relayTileSize*oxideLayers+oxideMipSize**2*oxideLayers,
  mipBytes:mipBytes(relayTileSize,shadeLayers)+bitsWidth*relayTileSize*oxideLayers+mipBytes(oxideMipSize,oxideLayers),
} as const;


// Optional per-finish relief. The 64px height planes run alongside the original
// 128px shade/oxide atlas; both stay within 96 KiB of base GPU relief+material
// uploads. Fine optical qualities are derived from material response below.
export const relayReliefSize=64;
export const relayReliefLayers=4;
export const relayReliefBytes={base:relayReliefSize**2*relayReliefLayers,mips:mipBytes(relayReliefSize,relayReliefLayers)} as const;
export function makeRelaySurfaceRelief(){
  const n=relayReliefSize, pixels=new Uint8Array(n*n*relayReliefLayers);
  for(let layer=1;layer<=relayReliefLayers;layer++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x*2+1,v=y*2+1, fleck=noise(u,v,150+layer), wobble=grain(u,v,16,16,96+layer);
    let z=128;
    if(layer===relayMaterial.concrete){
      const ySlab=v%64,xSlab=wrap(u+(v>=64?32:0),64);
      const joint=Math.min(xSlab,ySlab,64-xSlab,64-ySlab);
      const crack=23+Math.floor(ySlab*.21)+(ySlab>23?3:0)+Math.floor(ySlab/8)%3;
      z+=((wobble-.5)*18+(fleck-.5)*31);
      if(joint<2)z-=54;
      else if(joint<5)z+=8;
      if(ySlab>11&&ySlab<54&&Math.abs(xSlab-crack)<=1.4)z-=36;
      if(fleck>.92)z-=23;
    }else if(layer===relayMaterial.steel){
      const seam=Math.min(u,128-u,v%64,64-v%64);
      const rivetX=Math.min(Math.abs(u-10),Math.abs(u-117));
      const rivetY=Math.min(Math.abs(v%64-9),Math.abs(v%64-53));
      z+=(wobble-.5)*8+(fleck-.5)*6;
      if(seam<2)z-=55;
      else if(seam<5)z+=22;
      const rivet=rivetX*rivetX+rivetY*rivetY;
      if(rivet<18)z+=49-rivet*2.35;
    }else if(layer===relayMaterial.tread){
      const row=Math.floor(v/16),cx=wrap(u+(row%2?8:0),16)-8,cy=v%16-8;
      const lug=Math.abs((row%2?cx:-cx)+cy*.83)*.6+Math.abs(cy);
      z+=Math.max(0,1-lug/6.1)*102+(wobble-.5)*7;
    }else{
      const seam=Math.min(v%64,64-v%64);
      z+=(grain(u,v,32,2,109)-.5)*29+(fleck-.5)*4;
      if(seam<2)z-=39;
      else if(seam<4)z+=18;
    }
    pixels[((layer-1)*n+y)*n+x]=byte(z);
  }
  return pixels;
}
