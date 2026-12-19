const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async ()=>{
  const frontend=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const folder=await fs.mkdtemp(path.join(frontend,'aether-bloom-qa-'));
  let server,browser;
  try {
    await fs.writeFile(path.join(folder,'index.html'),`<!doctype html>
<script type="module">
import {Scene, OrthographicCamera, Mesh, PlaneGeometry, MeshBasicMaterial, Color} from 'three';
import {openAetherThreeRenderer} from '/src/features/activities/clientThreeRenderer.ts';
window.run=async()=>{
  async function mount(bloom) {
    const node=document.createElement('div');document.body.appendChild(node);
    const host=await openAetherThreeRenderer(node,{backend:'webgl2',bloom,profile:true});host.resize(320,240,1);
    const gl=host.canvas.getContext('webgl2'), camera=new OrthographicCamera(-2,2,1.5,-1.5,.1,10);
    camera.position.z=5;
    const scene=new Scene();scene.background=new Color(0);
    const geometry=new PlaneGeometry(.38,.38);
    const gray=new Mesh(geometry,new MeshBasicMaterial({color:0x555555}));gray.position.x=-1.05;
    const emitter=new Mesh(geometry,new MeshBasicMaterial({color:new Color().setRGB(.1,2.2,5)}));
    scene.add(gray,emitter);
    function pixel(x,y){const out=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);return Array.from(out);}
    return {host,gl,scene,camera,geometry,gray,emitter,pixel};
  }
  const bloom=await mount({profile:'high',threshold:1.15,strength:1.2}),direct=await mount({profile:'high',reducedMotion:true});
  const sample=(m)=>{m.host.render(m.scene,m.camera);return {center:m.pixel(160,120), halo:m.pixel(180,120),ordinary:m.pixel(76,120),status:m.host.getBloomStatus(),calls:m.host.getProfileSnapshot()?.counters?.drawCalls,error:m.gl.getError()};};
  const active=sample(bloom), reduced=sample(direct);
  bloom.scene.remove(bloom.emitter);const noEmitter=sample(bloom);
  bloom.host.resize(240,180,1);bloom.host.render(bloom.scene,bloom.camera);const resize=bloom.host.getBloomStatus();
  const original=WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension=function(name){return name==='EXT_color_buffer_float'?null:original.call(this,name);};
  let unsupported;try {unsupported=await mount({profile:'high'});} finally {WebGL2RenderingContext.prototype.getExtension=original;}
  const fallback=sample(unsupported);
  const canvas=bloom.host.canvas; bloom.host.dispose();bloom.host.dispose();
  const disposed={status:bloom.host.getBloomStatus(), detached:!canvas.isConnected};
  const peer=sample(direct);
  for(const item of [bloom,direct,unsupported]) {item.geometry.dispose();item.gray.material.dispose();item.emitter.material.dispose();item.host.dispose();}
  return {active,reduced,noEmitter,resize,fallback,disposed,peer};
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
    const {active,reduced,noEmitter,resize,fallback,disposed,peer}=report;
    assert.equal(active.status.mode,'hdr-bloom');
    assert.equal(active.error,0);assert.equal(active.calls,6);assert.equal(reduced.calls,2);
    assert.ok(active.halo[2]>reduced.halo[2]+8,'HDR energy visible outside emitter');
    assert.deepEqual(active.ordinary,reduced.ordinary);
    assert.deepEqual(noEmitter.halo,reduced.halo);
    assert.equal(reduced.status.reason,'reduced-motion');
    assert.equal(fallback.status.reason,'float-target');
    assert.equal(fallback.error,0);
    assert.deepEqual(fallback.ordinary,reduced.ordinary);
    assert.deepEqual(resize.sceneSize,[240,180]);assert.deepEqual(resize.bloomSize,[84,63]);
    assert.deepEqual(disposed,{status:{mode:'direct',reason:'disposed'},detached:true});
    assert.deepEqual(peer,reduced);
    console.log('PASS real WebGL2 HDR bloom, selective threshold, resize, fallbacks and independent disposal',JSON.stringify(report));
  } finally {await browser?.close();await server?.close();await fs.rm(folder,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
