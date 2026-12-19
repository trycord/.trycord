const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');

(async()=>{
  const root=path.resolve(__dirname,'../../..');
  const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
  const server=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:10578,strictPort:true,fs:{allow:[root]}}});
  await server.listen();
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:1280,height:1010}});
    const preview=new URL('/relay-operative-fixture',server.resolvedUrls.local[0]).href;
    await page.route(preview,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Relay Operatives</title><body></body>'}));
    await page.goto(preview);
    const result=await page.evaluate(async()=>{
      const files='/src/features/activities/';
      const [models,renderer]=await Promise.all([import(files+'relayModels.ts'),import(files+'relayWebGL.ts')]);
      Object.assign(document.body.style,{background:'#101316',color:'#f5efea',font:'600 15px system-ui',margin:0,padding:'20px 29px'});
      const title=document.createElement('h1');title.textContent='RELAY / Sealed operatives';title.style.cssText='font-size:23px;margin:0 0 11px;color:#ff9e7f';
      const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(4,1fr);gap:10px';
      document.body.append(title,grid);
      const facts=[];
      for(const row of [true,false]){
        for(const [frost,yaw,label] of [[false,Math.PI+.59,'EMBER / Front'],[false,.42,'EMBER / Rear'],[true,Math.PI-.60,'FROST / Front'],[true,-.44,'FROST / Rear']]){
          const frame=document.createElement('section'), tag=document.createElement('p'), canvas=document.createElement('canvas');
          tag.textContent=label+(row?' · detailed':' · coarse');tag.style.cssText='font-size:11px;letter-spacing:.08em;margin:4px 0';
          canvas.width=300;canvas.height=428;canvas.style.cssText='background:#181d23;border-radius:8px;display:block;width:100%;height:auto';
          const ctx=canvas.getContext('2d',{willReadFrequently:true});
          const geometry=row?models.detailedOperative(0,0,1.70,yaw,frost,undefined,0,frost?'scout':'carbine'):models.operative(0,0,1.70,yaw,frost);
          const drew=renderer.paintRelayWorld(ctx,{player:{x:0,y:1.04,z:0},yaw:0,pitch:-.09},[],geometry,'#181d23',4,300,428);
          const pixels=ctx.getImageData(0,0,300,428).data;
          let lit=0;for(let i=3;i<pixels.length;i+=4) if(pixels[i])lit++;
          facts.push({drew:!!drew,lit,triangles:geometry.reduce((sum,f)=>sum+f.points.length-2,0)});
          renderer.disposeRelayWorld(canvas);frame.append(tag,canvas);grid.append(frame);
        }
      }
      return facts;
    });
    assert.ok(result.every(x=>x.drew&&x.lit>2000),JSON.stringify(result));
    assert.ok(result.slice(4).every(x=>x.triangles<550),JSON.stringify(result));
    if(process.env.RELAY_OPERATIVE_CAPTURE) await page.screenshot({path:process.env.RELAY_OPERATIVE_CAPTURE});
    console.log(JSON.stringify(result));
  } finally {await browser?.close();await server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
