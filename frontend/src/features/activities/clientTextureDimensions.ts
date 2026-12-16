/** Read embedded texture bounds before any browser image decoding/allocation. */
export function clientTextureDimensions(bytes:Uint8Array,mime:string):[number,number] | undefined {
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const marker=(at:number,s:string)=>at>=0&&at+s.length<=bytes.length&&[...s].every((c,i)=>bytes[at+i]===c.charCodeAt(0));
  if(mime==='image/png'){
    if(bytes.length<33||d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(8)!==13||!marker(12,'IHDR'))return;
    return [d.getUint32(16),d.getUint32(20)];
  }
  if(mime==='image/jpeg'){
    if(bytes.length<4||d.getUint16(0)!==0xffd8)return;
    for(let i=2;i+4<=bytes.length;){
      if(bytes[i++]!==0xff)return;
      while(bytes[i]===0xff)i++;
      if(i+3>bytes.length)return;
      const mark=bytes[i++]!;
      if(mark===0xda||mark===0xd9)return;
      const size=d.getUint16(i);
      if(size<2||i+size>bytes.length)return;
      if(mark>=0xc0&&mark<=0xcf&&mark!==0xc4&&mark!==0xc8&&mark!==0xcc){
        if(size<8)return;
        return [d.getUint16(i+5),d.getUint16(i+3)];
      }
      i+=size;
    }
  }
  if(mime==='image/webp'){
    if(bytes.length<25||!marker(0,'RIFF')||!marker(8,'WEBP')||d.getUint32(4,true)!==bytes.length-8)return;
    const first=d.getUint32(16,true);
    if(first>bytes.length-20)return;
    const u24=(i:number)=>d.getUint8(i)+256*d.getUint8(i+1)+65536*d.getUint8(i+2);
    if(marker(12,'VP8X')&&first===10&&(d.getUint8(20)&2)===0)return [1+u24(24),1+u24(27)];
    if(marker(12,'VP8L')&&first>=5&&bytes[20]===0x2f){
      const size=d.getUint32(21,true);
      return [1+(size&0x3fff),1+((size>>>14)&0x3fff)];
    }
    if(marker(12,'VP8 ')&&first>=10&&!(d.getUint8(20)&1)&&d.getUint8(23)===0x9d&&d.getUint16(24)===0x012a)
      return [d.getUint16(26,true)&0x3fff,d.getUint16(28,true)&0x3fff];
  }
}
