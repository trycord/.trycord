import {expect,it} from 'vitest';
import {validateClientGlb} from '../../src/features/activities/clientGlbEnvelope';
const envelope=(fields:Record<string,unknown>={},bin=new Uint8Array(4))=>{
  const json=JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:bin.length}],...fields});
  const encoded=new TextEncoder().encode(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const size=20+encoded.length+8+bin.length;
  const bytes=new ArrayBuffer(size),v=new DataView(bytes);
  for(const [offset,n] of [[0,0x46546c67],[4,2],[8,size],[12,encoded.length],[16,0x4e4f534a],[20+encoded.length,bin.length],[24+encoded.length,0x004e4942]])
    v.setUint32(offset!,n!,true);
  new Uint8Array(bytes).set(encoded,20);
  new Uint8Array(bytes).set(bin,28+encoded.length);
  return bytes;
};
it('accepts a bounded self-contained GLB and rejects truncated input',()=>{
  expect(()=>validateClientGlb(envelope())).not.toThrow();
  expect(()=>validateClientGlb(envelope().slice(0,-1))).toThrow(/header/);
});
it('rejects external dependencies, unsupported extensions and cyclic nodes',()=>{
  expect(()=>validateClientGlb(envelope({buffers:[{byteLength:4,uri:'https://example.test/other.bin'}]}))).toThrow();
  expect(()=>validateClientGlb(envelope({images:[{uri:'data:image/png;base64,abc'}]}))).toThrow();
  expect(()=>validateClientGlb(envelope({extensionsRequired:['KHR_draco_mesh_compression']}))).toThrow();
  expect(()=>validateClientGlb(envelope({nodes:[{children:[1]},{children:[0]}]}))).toThrow();
});
it('rejects accessors without valid local byte views',()=>{
  expect(()=>validateClientGlb(envelope({accessors:[{count:12,type:'VEC3'}]}))).toThrow();
  expect(()=>validateClientGlb(envelope({bufferViews:[{buffer:0,byteLength:8}]}))).toThrow();
});


const pngHeader=(width:number,height:number)=>{
  const data=new Uint8Array(36),view=new DataView(data.buffer);
  for(const [at,n] of [[0,0x89504e47],[4,0x0d0a1a0a],[8,13],[12,0x49484452],[16,width],[20,height]])view.setUint32(at!,n!);
  return data;
};
it('bounds decoded texture dimensions and combined cost before decoding',()=>{
  const body=new Uint8Array(72);
  body.set(pngHeader(8,8),0);body.set(pngHeader(8,8),36);
  const fields={images:[{mimeType:'image/png',bufferView:0},{mimeType:'image/png',bufferView:1}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:36}]};
  expect(()=>validateClientGlb(envelope(fields,body),128)).not.toThrow();
  expect(()=>validateClientGlb(envelope(fields,body),127)).toThrow(/texture budget/);
  body.set(pngHeader(4097,8),36);
  expect(()=>validateClientGlb(envelope(fields,body))).toThrow(/texture dimensions/);
  expect(()=>validateClientGlb(envelope({...fields,images:[{mimeType:'image/png',bufferView:2}]},body))).toThrow(/texture source/);
});
it('validates interleaved byte strides, component sizes and end offsets',()=>{
  const bytes=new Uint8Array(64);
  const fields={bufferViews:[{buffer:0,byteLength:64,byteStride:16}],
    accessors:[{bufferView:0,count:4,type:'VEC3',componentType:5126}]};
  expect(()=>validateClientGlb(envelope(fields,bytes))).not.toThrow();
  for(const extra of [{count:5},{byteOffset:2},{componentType:5124},{byteOffset:8}]){
    expect(()=>validateClientGlb(envelope({...fields,accessors:[{...fields.accessors[0],...extra}]},bytes))).toThrow(/accessor range/);
  }
  expect(()=>validateClientGlb(envelope({...fields,bufferViews:[{...fields.bufferViews[0],byteStride:8}]},bytes))).toThrow(/accessor range/);
});
