const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
(async()=>{
 const root=path.resolve(__dirname,'../../..');
 assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
 const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
 const server=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:Number(process.env.QA_PORT||10547),strictPort:true,fs:{allow:[root]}}});
 await server.listen();
 try{
  for(const soft of [true,false]){
   const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox',...(soft?['--disable-webgl']:['--enable-unsafe-swiftshader','--use-angle=swiftshader'])]});
   try{
    const p=await b.newPage();
    await p.goto('http://127.0.0.1:'+(process.env.QA_PORT||10547)+'/');
    const out=await p.evaluate(async()=>{
     const {bridgeActors,bridgeFill,bridgeScene,defaultBridgeCamera}=await import('/src/features/activities/bridgeGeometry.ts');
     const {bridgeMission,defaults}=await import('/src/features/activities/bridgeSimulation.ts');
     const {paintClientWorld,disposeClientWorld}=await import('/src/features/activities/clientWorldRenderer.ts');
     const c=document.createElement('canvas');c.width=640;c.height=380;
     const ctx=c.getContext('2d',{alpha:false});
     const stable=bridgeMission(),emergency={...stable,heat:91};
     const actors=bridgeActors(stable,defaults),camera=defaultBridgeCamera();
     function frame(light){
      ctx.fillStyle='#081321';ctx.fillRect(0,0,c.width,c.height);
      paintClientWorld(ctx,camera,bridgeScene,actors,'#172538',2,c.width,c.height,light);
      return {data:ctx.getImageData(0,0,c.width,c.height).data,url:c.toDataURL()};
     }
     const normal=frame(bridgeFill(stable)),alert=frame(bridgeFill(emergency)),restored=frame(bridgeFill(stable));
     let changed=0,redder=0;
     for(let i=0;i<normal.data.length;i+=4){
      if(normal.data[i]!==alert.data[i]||normal.data[i+1]!==alert.data[i+1]||normal.data[i+2]!==alert.data[i+2])changed++;
      if(alert.data[i]-normal.data[i]>18)redder++;
     }
     const renderer=c.dataset.renderer;disposeClientWorld(c);
     return {renderer,changed,redder,normal:normal.url,alert:alert.url,restored:normal.url===restored.url};
    });
    assert.equal(out.renderer,soft?'canvas2d':'webgl2');
    assert.ok(out.redder>=1000,JSON.stringify({changed:out.changed,redder:out.redder}));
    assert.equal(out.restored,true);
    if(process.env.QA_SCREENSHOTS){
     await fs.mkdir(process.env.QA_SCREENSHOTS,{recursive:true});
     for(const mode of ['normal','alert'])await fs.writeFile(path.join(process.env.QA_SCREENSHOTS,out.renderer+'-'+mode+'.png'),Buffer.from(out[mode].split(',')[1],'base64'));
    }
    console.log('PASS',out.renderer,'Bridge uses bounded crisis light and restores neutral state:',out.changed,'changed pixels,',out.redder,'redder');
   }finally{await b.close();}
  }
 }finally{await server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
