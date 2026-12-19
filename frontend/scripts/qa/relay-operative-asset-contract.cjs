const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
const files='frontend/src/features/activities/relayOperativeAssets';
function read(b){
  assert.equal(b.readUInt32LE(0),0x46546c67);
  assert.equal(b.readUInt32LE(4),2);
  assert.equal(b.readUInt32LE(8),b.length);
  const end=20+b.readUInt32LE(12);
  return {json:JSON.parse(b.toString('utf8',20,end)),bin:b.subarray(end+8)};
}
function bind({json:j,bin}){
  assert.equal(j.skins.length,1);
  const skin=j.skins[0];
  const ac=j.accessors[skin.inverseBindMatrices];
  const bv=j.bufferViews[ac.bufferView];
  const off=(bv.byteOffset??0)+(ac.byteOffset??0);
  return {bones:skin.joints.map(i=>{
    const {name,rotation,scale,translation}=j.nodes[i];
    return {name,rotation,scale,translation};
  }), inverse:bin.subarray(off,off+ac.count*16*4)};
}
for (const team of ['ember','frost']){
  const name=files+'/'+team+'.glb',buf=fs.readFileSync(path.join(root,name)),data=read(buf),j=data.json;
  const rig=bind(data);
  assert.equal(rig.bones.length,48);
  for(const name of ['pelvis','spine','neck','head'])assert.ok(rig.bones.some(b=>b.name===name),name);
  for(const side of ['l','r'])for(let digit=1;digit<=5;digit++)for(let joint=1;joint<4;joint++)
    assert.ok(rig.bones.some(b=>b.name===side+'_digit'+digit+'_'+joint));
  if(process.env.RELAY_ART_BASELINE){
    const original=read(cp.execFileSync('git',['show',process.env.RELAY_ART_BASELINE+':'+name],{cwd:root,maxBuffer:9*1024*1024}));
    const prev=bind(original);
    assert.deepEqual(rig,prev,'48 bone transforms and inverse binds must stay byte-for-byte identical');
  }
  assert.equal(j.meshes.length,1);assert.equal(j.animations?.length??0,0);
  assert.ok(buf.length<3*1024*1024);
  const p=j.meshes[0].primitives;
  assert.ok(p.length<=12);
  assert.ok(p.every(x=>x.attributes.WEIGHTS_0!==undefined&&x.attributes.JOINTS_0!==undefined));
  const tris=p.reduce((n,x)=>n+j.accessors[x.indices].count/3,0);
  assert.ok(tris>=50000&&tris<65000,tris);
  const positions=p.map(x=>j.accessors[x.attributes.POSITION]);
  const bottom=Math.min(...positions.map(x=>x.min[1])),top=Math.max(...positions.map(x=>x.max[1]));
  assert.ok(bottom>=-.003&&bottom<.01);
  assert.ok(top-bottom>=1.8&&top-bottom<=1.95);
  assert.ok(Math.max(...positions.map(x=>x.max[2]))>.3,'front-facing palms point along +Z');
  const suit=j.materials.find(m=>m.name.includes('membrane'));
  assert.ok(suit.normalTexture&&suit.pbrMetallicRoughness.metallicRoughnessTexture);
  assert.equal(j.images.length,2);
  for(const image of j.images){
    assert.equal(image.mimeType,'image/png');
    const off=j.bufferViews[image.bufferView].byteOffset??0;
    assert.equal(data.bin.readUInt32BE(off+16),128);
    assert.equal(data.bin.readUInt32BE(off+20),128);
  }
  console.log(team,buf.length+' bytes',tris+' triangles',p.length+' primitives', (top-bottom).toFixed(3)+'m high','48 joints',j.images.length+'×128px PNG');
}
