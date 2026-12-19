const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async ()=>{
  const frontend=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const folder=await fs.mkdtemp(path.join(frontend,'aether-shadow-qa-'));
  let server,browser;
  try {
    await fs.writeFile(path.join(folder,'index.html'),`<!doctype html>
<script type="module">
import {AmbientLight, BoxGeometry, MeshStandardMaterial, Mesh, Scene, OrthographicCamera, PlaneGeometry} from 'three';
import {openAetherThreeRenderer} from '/src/features/activities/clientThreeRenderer.ts';
window.run=async()=>{
  async function mount(keyShadows,bloom) {
    const node=document.createElement('div');document.body.appendChild(node);
    const host=await openAetherThreeRenderer(node,{backend:'auto',keyShadows,bloom,profile:true});
    host.resize(320,240,1);
    let gl=host.canvas.getContext('webgl2');
    const scene=new Scene(),camera=new OrthographicCamera(-4,4,3,-3,.1,18);
    camera.position.y=8;camera.up.set(0,0,-1);camera.lookAt(0,0,0);
    const floor=new Mesh(new PlaneGeometry(10,10),new MeshStandardMaterial({color:0xbcbcbc,roughness:1}));
    floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;
    const block=new Mesh(new BoxGeometry(.65,.65,.65),new MeshStandardMaterial({color:0x394857}));
    block.position.set(-1.2,1.35,0);block.castShadow=true;
    scene.add(floor,block,new AmbientLight(0xffffff,.25));
    const key=await host.mountKeyLight(scene,{direction:[-1,1,0],radius:5,update:'static'});
    const light=scene.children.find(object=>object.isDirectionalLight);
    let shadowDisposals=0;
    function frame(){
      host.render(scene,camera);
      gl=host.canvas.getContext('webgl2');
      const pixel=(x,y)=>{const a=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,a);return a[0];};
      return {shadow:pixel(165,120),lit:pixel(210,160),map:light.shadow.map?.width??0,status:key.getStatus(),
        backend:host.backend,calls:host.getProfileSnapshot()?.counters?.drawCalls,error:gl.getError()};
    }
    function dispose(){
      light.shadow.map?.addEventListener('dispose',()=>shadowDisposals++);
      key.dispose();const reap={shadowDisposals,children:scene.children.length,status:key.getStatus()};
      host.dispose();floor.geometry.dispose();floor.material.dispose();block.geometry.dispose();block.material.dispose();
      return reap;
    }
    return {scene, block, key, light, host, gl, frame, dispose};
  }
  // Exercise renderer auto fallback explicitly: an unavailable WebGPU adapter on a secure localhost origin.
  Object.defineProperty(navigator,'gpu',{configurable:true,value:{requestAdapter:async()=>null}});
  const shadow=await mount('high'),plain=await mount('off'),withBloom=await mount('medium',{profile:'medium'});
  const fresh=shadow.frame(),off=plain.frame(),both=withBloom.frame();
  shadow.block.position.z=1.5;
  const cached=shadow.frame();shadow.key.markDirty();const updated=shadow.frame();
  shadow.block.position.z=0;shadow.key.retarget([0,0,0]);const restored=shadow.frame();
  const old=shadow.host.canvas;
  shadow.gl.getExtension('WEBGL_lose_context')?.loseContext();
  for(let retry=0;retry<60&&shadow.host.canvas===old;retry++)await new Promise(r=>setTimeout(r,25));
  const recoveredShadow=shadow.frame();
  const recovered=shadow.host.canvas!==old;
  const cleanup=shadow.dispose(),peer=plain.frame();
  plain.dispose();withBloom.dispose();
  return {fresh,off,both,cached,updated,restored,recovered,recoveredShadow,cleanup,peer};
};
</script>`);
    server=await vite.createServer({root:frontend,configFile:false,server:{host:'127.0.0.1',port:0}});
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    const addr=server.httpServer.address();
    await page.goto('http://127.0.0.1:'+addr.port+'/'+path.basename(folder)+'/');
    await page.waitForFunction(()=>window.run);
    const report=await page.evaluate(()=>window.run());
    assert.deepEqual(errors,[]);
    const {fresh,off,both,cached,updated,restored,recovered,recoveredShadow,cleanup,peer}=report;
    assert.equal(fresh.backend,'webgl2');assert.equal(fresh.error,0);assert.equal(fresh.status.mode,'pcf');
    assert.ok(off.shadow-fresh.shadow>50,'directional shadow visibly changes the occluded floor');
    assert.equal(fresh.lit,off.lit);assert.equal(fresh.map,1024);assert.equal(fresh.status.estimatedTargetBytes,8388608);
    assert.equal(off.status.reason,'profile');assert.equal(off.map,0);
    assert.equal(fresh.shadow,cached.shadow);assert.equal(updated.shadow,off.shadow);
    assert.equal(restored.shadow,fresh.shadow);
    assert.equal(both.map,512);assert.equal(both.error,0);assert.ok(both.lit-both.shadow>50);
    assert.ok(fresh.calls>cached.calls,'cached shadow saves real submissions');
    assert.equal(recovered,true);assert.equal(recoveredShadow.shadow,fresh.shadow);
    assert.deepEqual(cleanup,{shadowDisposals:1,children:3,status:{mode:'unshadowed',reason:'disposed',edge:0,estimatedTargetBytes:0,worldUnitsPerTexel:null}});
    assert.deepEqual(peer,off);
    console.log('PASS real WebGL2 key shadows, static draw savings, HDR coexistence, recovery and disposal',JSON.stringify(report));
  } finally {await browser?.close();await server?.close();await fs.rm(folder,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
