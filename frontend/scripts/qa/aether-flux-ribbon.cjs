const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async ()=>{
  const frontend=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const folder=await fs.mkdtemp(path.join(frontend,'aether-ribbon-qa-'));
  let server,browser;
  try {
    await fs.writeFile(path.join(folder,'index.html'),`<!doctype html><div id="view" style="width:480px;height:320px"></div>
<script type="module">
import { Scene, PerspectiveCamera, Color } from 'three';
import { openAetherThreeRenderer } from '/src/features/activities/clientThreeRenderer.ts';
import { mountAetherFluxRibbon } from '/src/features/activities/clientFluxRibbonThree.ts';
const viewport=document.querySelector('#view');
window.run=async ()=>{
  const host=await openAetherThreeRenderer(viewport,{backend:'webgl2',profile:true});
  host.resize(480,320,1);
  const scene=new Scene(),camera=new PerspectiveCamera(50,1.5,.1,80);
  scene.background=new Color(0x000000);camera.position.z=5;
  const ribbon=mountAetherFluxRibbon(scene,{width:.36,duration:.32,minDistance:.08,maxSegment:4});
  const gl=host.canvas.getContext('webgl2'), out=new Uint8Array(4);
  const sample=(x,y)=>
    ribbon.sample({x,y,z:0});
  const pixel=(x=240,y=160)=>{gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);return Array.from(out);};
  const paint=()=>host.render(scene,camera);
  paint();const base=pixel();
  sample(-1,0);sample(0,0);sample(1,0);ribbon.advance(0);paint();
  const active=pixel(),higher=pixel(240,166),offStrip=pixel(240,174);
  ribbon.advance(.1);ribbon.advance(.1);paint();const fading=pixel(),thinner=pixel(240,166);
  ribbon.advance(.1);ribbon.advance(.03);paint();const expired=pixel();
  ribbon.clear();
  sample(-1,0);sample(-.30,0);ribbon.breakTrail();sample(.31,0);sample(1,0);
  ribbon.advance(0);paint();
  const gap=pixel(),left=pixel(190),right=pixel(286);
  ribbon.clear();
  sample(-.4,.15);sample(.05,.01);sample(.45,-.04);ribbon.advance(0);
  camera.position.set(1.05,1.5,4.6);camera.lookAt(0,0,0);paint();const pivoted=pixel();
  const error=gl.getError();
  ribbon.dispose();host.dispose();
  return {base,active,higher,offStrip,fading,thinner,expired,gap,left,right,pivoted,error,remainingSceneObjects:scene.children.length};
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
    assert.equal(report.error,0);assert.equal(report.remainingSceneObjects,0);
    assert.ok(report.active[2]>100,'visible continuous center rail: '+report.active);
    assert.ok(report.higher[2]>10&&report.higher[2]>report.offStrip[2],'halo fades across width');
    assert.ok(report.fading[2]>0&&report.fading[2]<report.active[2]*.55,'rail fades with age');
    assert.ok(report.thinner[2]<report.higher[2]*.5,'width also tapers with age');
    assert.deepEqual(report.expired,report.base);
    assert.deepEqual(report.gap,report.base);
    assert.ok(report.left[2]>80&&report.right[2]>80,'both split sections remain visible');
    assert.ok(report.pivoted[2]>68,'glow remains camera-facing after viewpoint changes: '+report.pivoted);
    console.log('PASS real WebGL2 ribbon pixels, width taper, fade, discontinuity, camera rotation, and disposal',report);
  } finally {await browser?.close();await server?.close();await fs.rm(folder,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
