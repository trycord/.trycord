import { expect,it } from 'vitest';
import { clientTextureDimensions as bounds } from '../../src/features/activities/clientTextureDimensions';
it('reads JPEG frame dimensions after bounded metadata',()=>{
  const jpeg=Uint8Array.of(0xff,0xd8,0xff,0xe0,0,4,0,0,0xff,0xc0,0,8,8,0,25,0,50,1,0xff,0xd9);
  expect(bounds(jpeg,'image/jpeg')).toEqual([50,25]);
  expect(bounds(jpeg.slice(0,14),'image/jpeg')).toBeUndefined();
  expect(bounds(jpeg,'image/png')).toBeUndefined();
});
it('reads static WebP native and extended headers without accepting animation',()=>{
  function webp(type:string,size:number){
    const data=new Uint8Array(20+size+(size%2)), d=new DataView(data.buffer);
    for(const [at,s] of [[0,'RIFF'],[8,'WEBP'],[12,type]] as const)data.set(new TextEncoder().encode(s),at);
    d.setUint32(4,data.length-8,true);d.setUint32(16,size,true);
    return data;
  }
  const extended=webp('VP8X',10);extended[24]=49;extended[27]=24;
  expect(bounds(extended,'image/webp')).toEqual([50,25]);
  extended[20]=2;expect(bounds(extended,'image/webp')).toBeUndefined();
  const lossless=webp('VP8L',5);lossless[20]=0x2f;new DataView(lossless.buffer).setUint32(21,49|24<<14,true);
  expect(bounds(lossless,'image/webp')).toEqual([50,25]);
  const lossy=webp('VP8 ',10);lossy.set([0x9d,1,0x2a,50,0,25,0],23);
  expect(bounds(lossy,'image/webp')).toEqual([50,25]);
});
