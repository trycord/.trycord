import {expect,it} from 'vitest';
import {validateClientGlb} from '../../src/features/activities/clientGlbEnvelope';
const envelope=(fields:Record<string,unknown>={})=>{
  const json=JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:4}],...fields});
  const encoded=new TextEncoder().encode(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const size=20+encoded.length+8+4;
  const bytes=new ArrayBuffer(size),v=new DataView(bytes);
  for(const [offset,n] of [[0,0x46546c67],[4,2],[8,size],[12,encoded.length],[16,0x4e4f534a],[20+encoded.length,4],[24+encoded.length,0x004e4942]])
    v.setUint32(offset!,n!,true);
  new Uint8Array(bytes).set(encoded,20);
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
