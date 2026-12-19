const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async ()=>{
  const frontend=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const folder=await fs.mkdtemp(path.join(frontend,'aether-audio-qa-'));
  let server,browser;
  try {
    await fs.writeFile(path.join(folder,'index.html'),`<!doctype html>
<script type="module">
import { mountAetherResonance } from '/src/features/activities/clientResonance.ts';
const rate=48000;
const point=(x,y=0,z=0)=>({x,y,z});
const tone=(context,seconds)=>{
  const buffer=context.createBuffer(1,Math.floor(rate*seconds),rate);
  const channel=buffer.getChannelData(0);
  for(let i=0;i<channel.length;i++)channel[i]=.32*Math.sin((2*Math.PI*440*i)/rate);
  return buffer;
};
const rms=(buffer,from,to)=>[0,1].map(n=>{
  const data=buffer.getChannelData(n);
  let squares=0,count=0;
  for(let i=Math.ceil(from*rate);i<Math.floor(to*rate);i++){
    squares+=data[i]*data[i];count++;
  }
  return Math.sqrt(squares/count);
});
window.run=async ()=>{
  const ctx=new OfflineAudioContext(2,rate*.67,rate);
  const graph=mountAetherResonance(ctx,{maxVoices:4});
  const buffer=tone(ctx,.09),base={buffer,gain:1,referenceDistance:1,maxDistance:70};
  if(!graph.playBuffer({...base,position:point(1),startAt:.02})||
     !graph.playBuffer({...base,position:point(-1),startAt:.15})||
     !graph.playBuffer({...base,position:point(0,0,-1),startAt:.30})||
     !graph.playBuffer({...base,position:point(0,0,-10),startAt:.45}))throw new Error('Rejected a valid emitter');
  const data=await ctx.startRendering();
  graph.dispose();
  const moving=new OfflineAudioContext(2,rate*.7,rate),listener=mountAetherResonance(moving);
  const voice=listener.playBuffer({buffer:tone(moving,.61),position:point(1),gain:1});
  if(!voice)throw new Error('Rejected moving emitter');
  const first=moving.suspend(.20).then(async ()=>{
    if(!voice.setPosition(point(-1)))throw new Error('Failed to move emitter');
    await moving.resume();
  });
  const second=moving.suspend(.39).then(async ()=>{
    if(!listener.setListener({position:point(0),forward:point(0,0,1)}))throw new Error('Failed to turn listener');
    await moving.resume();
  });
  const dynamic=await moving.startRendering();
  await Promise.all([first,second]);
  listener.dispose();
  return {right:rms(data,.032,.082),left:rms(data,.162,.213),near:rms(data,.316,.366),far:rms(data,.465,.516),
    movingStart:rms(dynamic,.07,.15),emitterMoved:rms(dynamic,.27,.34),listenerTurned:rms(dynamic,.46,.54),
    closedVoices:graph.count+listener.count,active:voice.active};
};
</script>`);
    server=await vite.createServer({root:frontend,configFile:false,server:{host:'127.0.0.1',port:0}});
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const addr=server.httpServer.address();
    await page.goto('http://127.0.0.1:'+addr.port+'/'+path.basename(folder)+'/');
    await page.waitForFunction(()=>window.run);
    const r=await page.evaluate(()=>window.run());
    assert.deepEqual(errors,[]);
    const prefer=(measurement,wanted,label)=>{
      assert.ok(measurement[wanted]>.12&&measurement[wanted]>measurement[1-wanted]*7,label+': '+measurement);
    };
    prefer(r.right,1,'right');prefer(r.left,0,'left');
    prefer(r.movingStart,1,'starting direction');prefer(r.emitterMoved,0,'moving source');prefer(r.listenerTurned,1,'moving listener');
    assert.ok(r.far[0]>.005&&r.near[0]>r.far[0]*8&&Math.abs(r.near[0]-r.near[1])<.001,'near dupe and far attenuation');
    assert.equal(r.closedVoices,0);assert.equal(r.active,false);
    console.log('PASS real Chromium OfflineAudioContext stereo samples, distance falloff, movement and teardown',r);
  } finally {await browser?.close();await server?.close();await fs.rm(folder,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
