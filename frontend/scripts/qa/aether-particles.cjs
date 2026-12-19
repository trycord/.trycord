const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async ()=>{
  const frontend=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const folder=await fs.mkdtemp(path.join(frontend,'aether-particle-qa-'));
  let server,browser;
  try {
    await fs.writeFile(path.join(folder,'index.html'),`<!doctype html><div id="view" style="width:480px;height:320px"></div>
<script type="module">
import { Scene, PerspectiveCamera, Mesh, BoxGeometry, MeshBasicMaterial, Color } from 'three';
import { openAetherThreeRenderer } from '/src/features/activities/clientThreeRenderer.ts';
import { mountAetherParticles } from '/src/features/activities/clientParticleThree.ts';
const viewport=document.querySelector('#view');
window.run=async ()=>{
  const host=await openAetherThreeRenderer(viewport,{backend:'webgl2',profile:true});
  host.resize(480,320,1);
  const scene=new Scene(),camera=new PerspectiveCamera(50,1.5,.1,80);
  scene.background=new Color(0x000000);camera.position.z=5;
  const particles=mountAetherParticles(scene,{profile:'high'});
  const isolated=document.createElement('div');document.body.appendChild(isolated);
  const peer=await openAetherThreeRenderer(isolated,{backend:'webgl2'});
  peer.resize(100,100,1);
  const peerScene=new Scene();peerScene.background=new Color(0x000000);
  const peerParticles=mountAetherParticles(peerScene,{profile:'low',reducedMotion:true});
  peerParticles.burst({kind:'glow',origin:{x:0,y:0,z:0},size:1.55,color:0xff6231});
  peerParticles.advance(0);
  const peerGl=peer.canvas.getContext('webgl2'),peerOut=new Uint8Array(4);
  const gl=host.canvas.getContext('webgl2'), out=new Uint8Array(4);
  const center=()=>{gl.readPixels(240,160,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);return Array.from(out);};
  const paint=()=>host.render(scene,camera);
  const origin={x:0,y:0,z:0};
  const geometry=new BoxGeometry(1.7,1.7,.1),material=new MeshBasicMaterial({color:0x101010});
  const barrier=new Mesh(geometry,material);barrier.position.z=.9;
  paint();const empty=center();
  particles.burst({kind:'glow',origin,size:1.55,color:0x2ba6ff,seed:1});
  particles.burst({kind:'smoke',origin:{x:-.65,y:.11,z:-.3},count:8,size:.62,color:0x5b7f95,seed:2});
  particles.advance(0);paint();const active=center();
  scene.add(barrier);paint();const masked=center();barrier.removeFromParent();
  particles.advance(.1);particles.advance(.1);particles.advance(.1);paint();const faded=center();
  particles.clear();paint();const reset=center();
  const error=gl.getError(), count=particles.count;
  particles.dispose();geometry.dispose();material.dispose();host.dispose();
  peer.render(peerScene,camera);peerGl.readPixels(50,50,1,1,peerGl.RGBA,peerGl.UNSIGNED_BYTE,peerOut);
  const independent=Array.from(peerOut);
  peerParticles.dispose();peer.dispose();isolated.remove();
  return {empty,active,masked,faded,reset,error,count,independent,remainingSceneObjects:scene.children.length};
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
    assert.equal(report.error,0);assert.equal(report.count,0);
    assert.equal(report.remainingSceneObjects,0);
    assert.ok(report.active[2]>report.empty[2]+70,'glow is visible in actual WebGL pixels');
    assert.ok(report.masked[2]<report.active[2]/3,'opaque geometry masks effects behind it');
    assert.ok(report.faded[2]<report.active[2]/2,'expired glow removes the visible hot spot');
    assert.deepEqual(report.reset,report.empty);
    assert.ok(report.independent[0]>45&&report.independent[0]>report.independent[2],'second reduced viewport still draws after disposing first: '+report.independent);
    console.log('PASS real WebGL2 particle pixels, opaque occlusion, fade, reset and disposal',report);
  } finally {await browser?.close();await server?.close();await fs.rm(folder,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
