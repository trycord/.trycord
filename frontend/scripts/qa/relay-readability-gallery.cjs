const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright-core');

(async()=>{
  const root=path.resolve(__dirname,'../../..');
  const theDir=path.join(root,'frontend/src/features/activities');
  const old=process.env.RELAY_ART_BASE||'e3cf7cd';
  const names=['.relayComparisonMeshes.ts','.relayComparisonPreview.ts'];
  const source=(file)=>execFileSync('git',['show',old+':frontend/src/features/activities/'+file],{cwd:root,encoding:'utf8'});
  const generated=[];
  const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
  let server,browser;
  try {
    await fs.writeFile(path.join(theDir,names[0]),source('relayWeaponMeshes.ts'),{flag:'wx'});
    generated.push(names[0]);
    await fs.writeFile(path.join(theDir,names[1]),source('relayWeaponPreviewRenderer.ts').replace("'./relayWeaponMeshes'","'./.relayComparisonMeshes'"),{flag:'wx'});
    generated.push(names[1]);
    server=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:10573,strictPort:true,fs:{allow:[root]}}});
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:1160,height:920}});
    const preview=new URL('/relay-readability-fixture',server.resolvedUrls.local[0]).href;
    await page.route(preview,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Relay readability fixture</title><body></body>'}));
    await page.goto(preview);
    const stats=await page.evaluate(async()=>{
      const at='/src/features/activities/';
      const [old,now,models,engine]=await Promise.all([
        import(at+'.relayComparisonPreview.ts'),import(at+'relayWeaponPreviewRenderer.ts'),import(at+'relayModels.ts'),import(at+'relayEngine.ts'),
      ]);
      document.body.replaceChildren();
      Object.assign(document.body.style,{background:'#101114',color:'#f5efea',font:'600 15px system-ui',margin:0,padding:'20px 30px'});
      const heading=document.createElement('h1');heading.textContent='RELAY / Gear silhouette review';
      heading.style.cssText='font-size:23px;margin:0 0 15px;color:#ff9e7f';
      document.body.append(heading);
      const row=(heading,panels)=>{
        const el=document.createElement('section');
        el.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0 0 10px';
        for(const [caption,canvas] of panels) {
          const box=document.createElement('div'), label=document.createElement('div');
          label.textContent=caption;label.style.cssText='font-size:12px;padding:3px 4px';
          canvas.style.cssText='display:block;width:100%;height:auto;border-radius:4px';
          box.append(label,canvas);el.append(box);
        }
        document.body.append(el);
      };
      const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
      const comparison=[],terrain=engine.newRound('ember-yard',true);
      terrain.state='playing';terrain.player={x:4,y:1.55,z:4};terrain.yaw=.75;terrain.targets=[];
      terrain.hideMinimap=true;terrain.quality='balanced';
      const scene=engine.arenaScene(terrain.arena);
      for(const id of ['sidearm','compact','carbine','bullpup','scout']){
        const sheets=[];
        for(const [renderer,label] of [[old,'Before'],[now,'New']]){
          const c=canvas(352,126),ctx=c.getContext('2d',{willReadFrequently:true});
          renderer.drawRelayWeaponPreview(ctx,id,c.width,c.height,{yaw:-.32,pitch:.16},false);
          sheets.push([label+' · '+models.taggerName[id],c]);
        }
        const held=canvas(352,126),stage=canvas(480,270),ctx=stage.getContext('2d',{alpha:false});
        terrain.tagger=id;
        engine.render(ctx,terrain,480,270,scene);
        held.getContext('2d').drawImage(stage,125,109,355,161,0,0,352,126);
        sheets.push(['In-hand · '+stage.dataset.renderer,held]);
        row(id,sheets);
        const first=sheets[0][1].getContext('2d').getImageData(0,0,352,126).data;
        const second=sheets[1][1].getContext('2d').getImageData(0,0,352,126).data;
        let delta=0;for(let i=0;i<first.length;i+=4) if(Math.abs(first[i]-second[i])+Math.abs(first[i+1]-second[i+1])+Math.abs(first[i+2]-second[i+2])>30)delta++;
        comparison.push({id,renderer:stage.dataset.renderer,pixelsChanged:delta});
      }
      return comparison;
    });
    for(const result of stats) {
      assert.equal(result.renderer,'webgl2');
      assert.ok(result.pixelsChanged>250,result.id+' appearance did not materially change');
    }
    console.table(stats);
    if(process.env.RELAY_GALLERY)await page.screenshot({path:process.env.RELAY_GALLERY,fullPage:true});
  }finally{
    await browser?.close();await server?.close();
    await Promise.all(generated.map(name=>fs.unlink(path.join(theDir,name))));
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
