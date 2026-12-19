const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');

(async()=>{
  const root=path.resolve(__dirname,'../../..');
  const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
  const server=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:10598,strictPort:true,fs:{allow:[root]}}});
  await server.listen();
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:1510,height:1200}});
    const preview=new URL('/relay-original-kit-proof',server.resolvedUrls.local[0]).href;
    await page.route(preview,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Relay Kit QA</title><body></body>'}));
    await page.goto(preview);
    const stats=await page.evaluate(async()=>{
      const at='/src/features/activities/';
      const [art,rigs,engine,renderer]=await Promise.all([
        import(at+'relayWeaponMeshes.ts'),import(at+'relayViewModelRigs.ts'),import(at+'relayEngine.ts'),import(at+'relayWeaponPreviewRenderer.ts'),
      ]);
      Object.assign(document.body.style,{background:'#13171d',color:'#f5efea',font:'600 16px system-ui',margin:0,padding:'20px 24px'});
      const heading=document.createElement('h1');heading.textContent='RELAY / Rectangular field kit';
      heading.style.cssText='font-size:24px;margin:0 0 12px;color:#ff9e7f';
      const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,1fr);gap:10px';
      document.body.append(heading,grid);
      const result=[];
      const terrain=engine.newRound('ember-yard',true);
      terrain.state='playing';terrain.player={x:4,y:1.55,z:4};terrain.yaw=.75;terrain.targets=[];
      terrain.hideMinimap=true;terrain.quality='balanced';
      const scene=engine.arenaScene(terrain.arena);
      for(const [id,title] of [['carbine','Cinder · rectangular refresh'],['arc-pistol','Arc sidearm'],['ion-pistol','Ion sidearm'],['arc-blade','Arc blade'],['coil-lmg','Coil'],['forge-hmg','Forge']]){
        const card=document.createElement('section'), label=document.createElement('div');
        label.textContent=title;label.style.cssText='padding:3px 4px';
        const stage=Object.assign(document.createElement('canvas'),{width:912,height:513});
        stage.style.cssText='display:block;width:100%;height:auto';
        const ctx=stage.getContext('2d',{alpha:false});
        terrain.tagger=id;
        terrain.anchoredLens=id!=='arc-blade';
        engine.render(ctx,terrain,912,513,scene);
        const details=Object.assign(document.createElement('canvas'),{width:912,height:218});
        details.style.cssText='display:block;width:100%;height:auto';
        renderer.drawRelayWeaponPreview(details.getContext('2d'),id,912,218,{yaw:-.32,pitch:.16},false);
        card.append(label,stage,details);grid.append(card);
        const mesh=art.weaponMesh(id), rig=rigs.relayViewModelRig(id,false),tip=art.relayEmitterPoint(id);
        const coords=mesh.flatMap(f=>f.points);
        const fallback=rigs.relayViewModelRig(id,false,'fallback');
        const meshFinite=coords.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z));
        result.push({id,renderer:stage.dataset.renderer, faces:mesh.length, handFaces:rig.mesh.length-mesh.length, fallbackFaces:fallback.mesh.length-mesh.length, meshFinite,
          tipMatches:tip.x===rig.emitter.x&&tip.y===rig.emitter.y, maxX:Math.max(...coords.map(p=>p.x)), tipX:tip.x});
      }
      return result;
    });
    for(const result of stats) {
      assert.equal(result.renderer,'webgl2');
      assert.ok(result.meshFinite&&result.tipMatches&&Math.abs(result.maxX-result.tipX)<.001,result.id);
      assert.ok(result.faces>56&&result.handFaces>10000&&result.handFaces<18500,result.id);
      assert.equal(result.fallbackFaces,400);
    }
    if(process.env.RELAY_KIT_SCREENSHOT)await page.screenshot({path:process.env.RELAY_KIT_SCREENSHOT,fullPage:true});
    console.table(stats);
  }finally{await browser?.close();await server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
