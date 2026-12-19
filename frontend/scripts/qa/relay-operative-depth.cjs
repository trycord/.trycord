const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');

(async()=>{
  const {createServer}=await import('vite');
  const vite=await createServer({root:path.resolve(__dirname,'../..'),server:{host:'127.0.0.1',port:0}});
  let browser;
  try{
    await vite.listen();
    const address=vite.httpServer.address(), origin='http://127.0.0.1:'+address.port;
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:720,height:540}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(origin+'/relay-depth-fixture',route=>route.fulfill({contentType:'text/html',body:
      '<!doctype html><body style="margin:0;background:#252e38"><canvas width="720" height="540"></canvas></body>'}));
    await page.goto(origin+'/relay-depth-fixture');
    const result=await page.evaluate(async()=>{
      const {paintRelayWorld,disposeRelayWorld}=await import('/src/features/activities/relayWebGL.ts');
      const el=document.querySelector('canvas'),ctx=el.getContext('2d',{alpha:false});
      const view={yaw:0,pitch:0,player:{x:0,y:1.55,z:0}};
      const wall=[{normal:{x:0,y:0,z:-1},color:'#4b5260',
        points:[{x:-1,y:0,z:2},{x:1,y:0,z:2},{x:1,y:2.4,z:2},{x:-1,y:2.4,z:2}]}];
      const behind=[{actor:{key:'test-operative',x:0,y:0,z:3.4,yaw:Math.PI,frost:false},fallback:[],equipment:()=>[]}];
      function draw(scene,actors){
        ctx.fillStyle='#252e38';ctx.fillRect(0,0,el.width,el.height);
        paintRelayWorld(ctx,view,scene,[],'#29333f',4,el.width,el.height,undefined,undefined,actors);
      }
      const deadline=performance.now()+12000;
      while(performance.now()<deadline){
        draw(wall,behind);
        if(el.dataset.operativeModels==='1')break;
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
      if(el.dataset.operativeModels!=='1')throw new Error('Rig did not mount.');
      const pixels=()=>ctx.getImageData(0,0,el.width,el.height).data;
      const hidden=pixels();
      draw(wall,[]);const emptyWall=pixels();
      draw([],behind);const visible=pixels();
      draw([],[]);const empty=pixels();
      const different=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])n++;return n;};
      const evidence={occludedDifferentPixels:different(hidden,emptyWall),visibleDifferentPixels:different(visible,empty),renderer:el.dataset.renderer};
      draw([],behind);
      window.closeRelayFixture=()=>disposeRelayWorld(el);
      return evidence;
    });
    assert.equal(result.renderer,'webgl2');
    assert.equal(result.occludedDifferentPixels,0,'opaque arena cover preserves hardware depth for the new model');
    assert.ok(result.visibleDifferentPixels>4000,'the exact same actor paints visible pixels without the wall');
    assert.deepEqual(errors,[]);
    if(process.env.RELAY_ART)await page.screenshot({path:process.env.RELAY_ART});
    await page.evaluate(()=>window.closeRelayFixture());
    console.log(JSON.stringify(result));
  }finally{await browser?.close();await vite.close();}
})().catch(err=>{console.error(err);process.exit(1);});
