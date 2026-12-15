// Original pixel materials. Each layer repeats independently; mipmaps never
// bleed across concrete, painted steel, rubber tread or alloy.
export const relayMaterial={concrete:1,steel:2,tread:3,alloy:4} as const;
export type RelayMaterial=typeof relayMaterial[keyof typeof relayMaterial];
export const relayTileSize=64;
export const relayTileLayers=5;

export function makeRelayTiles() {
  const size=relayTileSize, pixels=new Uint8Array(size*size*4*relayTileLayers);
  function noise(x:number,y:number,seed:number){
    const value=Math.imul(x+19,374761393)+Math.imul(y+71,668265263)+Math.imul(seed,144664877);
    return ((Math.imul(value^(value>>>13),1274126177)>>>24)&255)/255;
  }
  for(let layer=0;layer<relayTileLayers;layer++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let shade=128, oxide=0;
    const grit=noise(x,y,layer);
    if(layer===relayMaterial.concrete){
      // Broad aggregate clusters under scattered sharp chips and pixel pits.
      shade+=(Math.floor(noise(x>>2,y>>2,41)*5)-2)*9+(grit>.87?23:grit<.18?-22:0);
      if(y%32===0)shade-=33;
      if(y%32===1)shade+=17;
      if((x+((y>>5)*17))%32===0)shade-=26;
      if(noise(x>>1,y>>2,19)>.82){shade-=14;oxide=24;}
    }else if(layer===relayMaterial.steel){
      // Long scratched paint and oxide under chipped, stepped edges.
      shade+=(noise(x>>2,y>>3,11)-.5)*39;
      const flake=noise(x>>1,y>>1,12)>.82 && noise(x>>3,y>>3,13)>.42;
      if(flake){shade-=25;oxide=86;if(grit>.75)shade+=28;}
      if(noise(x>>3,y,17)>.94 && grit>.25)shade+=37;
      if(y===1||y===62)shade+=28;
      if(y===0||y===63)shade-=32;
      if((x===5||x===58)&&(y===4||y===59))shade+=65;
      if((x===6||x===59)&&(y===5||y===60))shade-=58;
    }else if(layer===relayMaterial.tread){
      const u=x%16,v=y%16;
      // Alternating embossed chevrons, not a screen-space noise overlay.
      const lug=(u>2&&u<13&&Math.abs(v-(u<8?u+2:17-u))<1.6);
      if(lug)shade+=v%2===0?37:16;
      if(u>2&&u<13&&v===((u<8?u+2:17-u)+2))shade-=25;
      shade+=(Math.floor(noise(x>>3,y>>3,23)*4)-2)*9;
      shade+=grit>.93?22:grit<.07?-18:0;
      if(u<2||v<2)shade-=14;
    }else if(layer===relayMaterial.alloy){
      shade+=(noise(x>>2,y>>3,31)-.5)*23;
      if(noise(x>>3,y,32)>.90&&grit>.35)shade+=31;
      if(y%32===0)shade-=25;
      if(y%32===1)shade+=16;
    }
    const offset=((layer*size+y)*size+x)*4;
    pixels[offset]=shade;pixels[offset+1]=oxide;pixels[offset+2]=0;pixels[offset+3]=255;
  }
  return pixels;
}
