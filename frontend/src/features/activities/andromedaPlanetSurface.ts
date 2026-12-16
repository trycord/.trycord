import type { AndromedaBody } from './andromedaStellarScene';

// Surface patterns sample in three dimensions, so the longitude seam and
// polar rows are not special cases. Colours are sRGB bytes for GPU upload.
function value(x:number,y:number,z:number,seed:number){
  const gx=Math.floor(x),gy=Math.floor(y),gz=Math.floor(z);
  const smooth=(t:number)=>t*t*(3-2*t);
  const u=smooth(x-gx),v=smooth(y-gy),w=smooth(z-gz);
  function at(i:number,j:number,k:number){
    let h=Math.imul(seed^Math.imul(i,0x357a52bd),0x6eed0e9d);
    h=Math.imul(h^Math.imul(j,0x15df61d7),0x85ebca6b)^Math.imul(k,0xc2b2ae35);
    h=Math.imul(h^(h>>>16),0x27d4eb2d);
    return ((h^(h>>>15))>>>8)/16777216;
  }
  const low=mix(mix(at(gx,gy,gz),at(gx+1,gy,gz),u),mix(at(gx,gy+1,gz),at(gx+1,gy+1,gz),u),v);
  const high=mix(mix(at(gx,gy,gz+1),at(gx+1,gy,gz+1),u),mix(at(gx,gy+1,gz+1),at(gx+1,gy+1,gz+1),u),v);
  return mix(low,high,w);
}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const normalized=(t:number)=>Math.max(0,Math.min(1,t));
const ease=(lo:number,hi:number,t:number)=>{
  const u=normalized((t-lo)/(hi-lo));
  return u*u*(3-2*u);
};
const byte=(n:number)=>Math.round(normalized(n)*255);

export function makeAndromedaPlanetSurface(body:AndromedaBody,width:64|128|256=128) {
  if(width!==64&&width!==128&&width!==256)throw new RangeError('Planet surface quality is out of bounds.');
  if(body.kind==='star')throw new Error('Stars use an emissive material, not planetary albedo.');
  const height=width/2,rgba=new Uint8Array(width*height*4);
  let seed=0x811c9dc5;
  for(const char of body.kind+':'+body.id+':'+body.at.x+':'+body.at.y+':'+body.at.z) {
    seed=Math.imul(seed^char.charCodeAt(0),0x01000193);
  }
  const base=body.color;
  const isGas=body.kind==='gas-giant'||body.kind==='ice-giant';
  for(let row=0;row<height;row++){
    const latitude=Math.PI*(row/(height-1)-.5);
    const y=Math.sin(latitude),r=Math.cos(latitude);
    for(let col=0;col<width;col++){
      // Both edges and both poles evaluate to exactly the same coordinates.
      const longitude=col===width-1?0:col/(width-1)*Math.PI*2;
      const x=row===0||row===height-1?0:r*Math.cos(longitude);
      const z=row===0||row===height-1?0:r*Math.sin(longitude);
      const broad=value(x*2.7,y*2.7,z*2.7,seed);
      const medium=value(x*6.2,y*6.2,z*6.2,seed^0x51ea);
      const fine=value(x*14,y*14,z*14,seed^0x381d);
      let offset=0;
      let red=base[0],green=base[1],blue=base[2];
      if(isGas){
        const jet=value(x*4.8,y*18,z*4.8,seed^0x211c);
        const bands=.55*ease(-.68,.74,Math.sin(y*24+1.6*medium))
          +.25*ease(-.75,.71,Math.sin(y*51+2.7*jet))+.20*jet;
        const pale=ease(.53,.86,bands);
        const ivory=body.kind==='ice-giant'?[.64,.81,.9]:[.91,.76,.58];
        red=mix(red*.72,ivory[0]!,pale*.84);
        green=mix(green*.70,ivory[1]!,pale*.84);
        blue=mix(blue*.70,ivory[2]!,pale*.84);
        offset=(bands-.46)*.19+(fine-.5)*.045;
      }else if(body.kind==='terrestrial'){
        const elevation=broad*.65+medium*.26+fine*.09;
        const land=ease(.49,.54,elevation);
        const heightTint=ease(.52,.77,elevation);
        const snowy=ease(.76,.97,Math.abs(y)+medium*.19-.08);
        const shore=ease(.44,.51,elevation);
        red=mix(.035+shore*.042,.27+heightTint*.18,land);
        green=mix(mix(.13,base[1]*.72,shore),.38+heightTint*.12,land);
        blue=mix(mix(.26,base[2]*.94,shore),.22+heightTint*.16,land);
        red=mix(red,.79,snowy*.88);
        green=mix(green,.84,snowy*.88);
        blue=mix(blue,.89,snowy*.88);
        offset=(medium-.5)*.09;
      }else{
        const basin=ease(.24,.54,broad*.8+medium*.2);
        const minerals=ease(.49,.73,medium*.7+fine*.3);
        offset=(basin-.5)*.26+(minerals-.5)*.13+(fine-.5)*.065;
        red*=.90;
        green*=.91;
        blue*=.93;
      }
      const i=4*(row*width+col);
      rgba[i]=byte(red+offset);
      rgba[i+1]=byte(green+offset);
      rgba[i+2]=byte(blue+offset);
      rgba[i+3]=255;
    }
  }
  return {width,height,rgba};
}
