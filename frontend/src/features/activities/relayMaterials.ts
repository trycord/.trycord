// Original repeating albedo/oxide masks. Every finish has its own layer so
// mipmaps cannot borrow pixels from neighboring materials.
export const relayMaterial={concrete:1,steel:2,tread:3,alloy:4} as const;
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
      if(lug<5.2)shade+=v<=0?81:53;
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
