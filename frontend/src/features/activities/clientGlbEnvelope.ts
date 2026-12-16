import { clientTextureDimensions } from './clientTextureDimensions';

/** Aether's initial asset subset: self-contained glTF 2.0 binary, from a manifest. */
const JSON_CHUNK=0x4e4f534a, BIN_CHUNK=0x004e4942;
const supportedExtensions = new Set([
  'KHR_materials_emissive_strength','KHR_materials_unlit','KHR_texture_transform',
]);

export const CLIENT_GLB_TEXTURE_BUDGET=16*1024*1024;
const MAX_TEXTURE_EDGE=4096;

export function validateClientGlb(data:ArrayBuffer,maxDecodedTexels=CLIENT_GLB_TEXTURE_BUDGET) {
  function fail(reason='unsupported contents'):never {throw new TypeError('Invalid Aether GLB: '+reason);}
  if(!Number.isSafeInteger(maxDecodedTexels)||maxDecodedTexels<1||maxDecodedTexels>CLIENT_GLB_TEXTURE_BUDGET)fail('texture budget');
  if(data.byteLength<28||data.byteLength>16*1024*1024)fail('size');
  const view=new DataView(data);
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==data.byteLength||view.getUint32(16,true)!==JSON_CHUNK)fail('header');
  const jsonLength=view.getUint32(12,true),binHeader=20+jsonLength;
  if(jsonLength<2||jsonLength>2*1024*1024||jsonLength%4||binHeader+8>data.byteLength)fail('JSON chunk');
  const binLength=view.getUint32(binHeader,true);
  if(binLength===0||binLength%4||view.getUint32(binHeader+4,true)!==BIN_CHUNK||binHeader+8+binLength!==data.byteLength)fail('binary chunk');
  let document:Record<string,unknown>;
  try {
    document=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(data,20,jsonLength)));
  } catch {return fail();}
  if(!document||typeof document!=='object'||Array.isArray(document)||
    (document.asset as {version?:unknown}|undefined)?.version!=='2.0')fail();
  const entries=(key:string,limit:number):Record<string,unknown>[]=>{
    const value=document[key]??[];
    if(!Array.isArray(value)||value.length>limit||value.some(entry=>!entry||typeof entry!=='object'||Array.isArray(entry)))return fail();
    return value;
  };
  const buffers=entries('buffers',1);
  if(buffers.length!==1||'uri' in buffers[0]!||!Number.isSafeInteger(buffers[0]!.byteLength)||
    Number(buffers[0]!.byteLength)>binLength||Number(buffers[0]!.byteLength)<binLength-3)fail();
  for(const required of ['extensionsRequired','extensionsUsed']){
    const names=document[required]??[];
    if(!Array.isArray(names)||names.some(name=>!supportedExtensions.has(name)))fail();
  }
  const views=entries('bufferViews',512);
  for(const entry of views){
    const offset=entry.byteOffset??0,length=entry.byteLength;
    if(entry.buffer!==0||!Number.isSafeInteger(offset)||Number(offset)<0||
      !Number.isSafeInteger(length)||Number(length)<1||Number(offset)+Number(length)>Number(buffers[0]!.byteLength))fail();
  }
  let decodedTexels=0;
  for(const image of entries('images',16)){
    const index=Number(image.bufferView);
    if('uri' in image||!Number.isSafeInteger(image.bufferView)||!views[index]||
      !['image/png','image/jpeg','image/webp'].includes(String(image.mimeType)))fail('texture source');
    const source=views[index]!;
    const start=binHeader+8+Number(source.byteOffset??0);
    const dimensions=clientTextureDimensions(new Uint8Array(data,start,Number(source.byteLength)),String(image.mimeType));
    if(!dimensions)return fail('texture dimensions');
    const [width,height]=dimensions;
    if(width<1||height<1||width>MAX_TEXTURE_EDGE||height>MAX_TEXTURE_EDGE)fail('texture dimensions');
    decodedTexels+=width*height;
    if(decodedTexels>maxDecodedTexels)fail('texture budget');
  }
  const accessors=entries('accessors',512);
  let scalars=0;
  const scalarBytes:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
  const components:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  for(const accessor of accessors){
    const count=Number(accessor.count),type=String(accessor.type);
    const width=Object.hasOwn(components,type)?components[type]!:0;
    if('sparse' in accessor||!Number.isSafeInteger(accessor.count)||count<1||count>250_000||
      !width||!Number.isSafeInteger(accessor.bufferView)||!views[Number(accessor.bufferView)])fail();
    const source=views[Number(accessor.bufferView)]!;
    const unit=scalarBytes[Number(accessor.componentType)]??0;
    const elementBytes=unit*width;
    const offset=Number(accessor.byteOffset??0), sourceOffset=Number(source.byteOffset??0);
    const stride=Number(source.byteStride??elementBytes);
    if(!unit||!Number.isSafeInteger(accessor.componentType)||
      !Number.isSafeInteger(accessor.byteOffset??0)||offset<0||
      (sourceOffset+offset)%unit!==0||
      !Number.isSafeInteger(source.byteStride??elementBytes)||stride<elementBytes||stride%unit!==0||
      ('byteStride' in source && (stride<4||stride>252||stride%4!==0))||
      offset+(count-1)*stride+elementBytes>Number(source.byteLength))fail('accessor range');
    scalars+=count*width;
    if(scalars>4_000_000)fail();
  }
  const nodes=entries('nodes',384);
  const stack=new Set<number>(),visited=new Set<number>();
  const checkHierarchy=(i:number)=>{
    if(!nodes[i]||stack.has(i))return fail();
    if(visited.has(i))return;
    stack.add(i);
    const children=nodes[i]!.children??[];
    if(!Array.isArray(children)||children.some(n=>!Number.isSafeInteger(n)))return fail();
    for(const child of children)checkHierarchy(child);
    stack.delete(i);visited.add(i);
  };
  nodes.forEach((_,i)=>checkHierarchy(i));
  for(const skin of entries('skins',8)){
    if(!Array.isArray(skin.joints)||skin.joints.length<1||skin.joints.length>128||
      skin.joints.some(n=>!Number.isSafeInteger(n)||!nodes[n]))fail();
  }
  entries('animations',24);entries('meshes',96);entries('materials',48);
}
