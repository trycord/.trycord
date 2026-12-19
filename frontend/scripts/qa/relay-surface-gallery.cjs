const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');

(async()=>{
  const output=path.resolve(process.argv[2]);
  const {createServer}=await import('vite');
  const root=path.resolve(__dirname,'../..');
  const vite=await createServer({root,server:{host:'127.0.0.1',port:0,
    fs:{allow:[root,path.join(root,'../backend'),await fs.realpath(path.join(root,'node_modules'))]}}});
  let browser;
  try{
    await vite.listen();
    const origin='http://127.0.0.1:'+vite.httpServer.address().port;
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:1260,height:670}});
    await fs.mkdir(output,{recursive:true});
    const html=await vite.transformIndexHtml('/relay-finish-fixture',
      '<!doctype html><html><head></head><body style="margin:0;background:#111720"><canvas width="1260" height="670"></canvas></body></html>');
    await page.route(origin+'/relay-finish-fixture',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto(origin+'/relay-finish-fixture');
    const result=await page.evaluate(async()=>{
      let gl;
      const uploads=[];
      const p=WebGL2RenderingContext.prototype,prior=p.texImage3D;
      p.texImage3D=function(...args){
        gl=this;
        uploads.push({format:args[2],dimensions:args.slice(3,6),bytes:args[9]?.byteLength??0});
        return prior.apply(this,args);
      };
      const {paintRelayWorld}=await import('/src/features/activities/relayWebGL.ts');
      const el=document.querySelector('canvas'),ctx=el.getContext('2d',{alpha:false});
      const view={yaw:0,pitch:-.11,player:{x:0,y:1.55,z:0}};
      const mats=['#707c7c','#785044','#69727b','#7b8b90','#c0b9a2','#393b44','#5e7279'];
      const finishNames=[['Concrete'],['Painted','steel'],['Tread','plate'],['Brushed','alloy'],['Sealed','ceramic'],['Grip','rubber'],['Wet','concrete']];
      const geom=[];
      for(let i=0;i<7;i++){
        const l=(i-3.5)*.85+.025,r=l+.8,near=4.75,far=6.9;
        const pt=(x,y,z)=>({x,y,z});
        geom.push({material:i+1,color:mats[i],normal:pt(0,0,-1),
          points:[pt(l,.14,far),pt(r,.14,far),pt(r,2.38,far),pt(l,2.38,far)]});
        geom.push({material:i+1,color:mats[i],normal:pt(0,1,0),
          points:[pt(l,.14,near),pt(r,.14,near),pt(r,.14,far),pt(l,.14,far)]});
      }
      function draw(tactile,detail){
        ctx.fillStyle='#192330';ctx.fillRect(0,0,el.width,el.height);
        paintRelayWorld(ctx,view,geom,[],'#374450',detail,el.width,el.height,undefined,undefined,[],tactile);
        ctx.fillStyle='#111720';ctx.fillRect(0,el.height-70,el.width,70);
        ctx.font='600 16px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
        const scale=el.width*.66/6.9;
        for(let i=0;i<7;i++){ctx.fillStyle='#e2e8ef';for(let line=0;line<finishNames[i].length;line++)ctx.fillText(finishNames[i][line],el.width/2+(i-3)*.85*scale,el.height-45+line*21);}
        ctx.font='600 20px system-ui';ctx.textAlign='left';ctx.fillText(tactile?'RELAY / DETAILED FINISHES':'RELAY / BASIC FINISHES',30,36);
        return el.toDataURL().slice('data:image/png;base64,'.length);
      }
      const basic=draw(false,4);
      const baselineBytes=uploads.reduce((n,x)=>n+x.bytes,0);
      const detailed=draw(true,4);
      const detailedBytes=uploads.reduce((n,x)=>n+x.bytes,0);
      const finalMode=el.dataset.surfaceLighting;
      draw(true,2);
      return {uploads,baselineBytes,detailedBytes,renderer:el.dataset.renderer,finalMode,
        mediumMode:el.dataset.surfaceLighting,glError:gl?.getError(),basic,detailed};
    });
    assert.equal(result.renderer,'webgl2');
    assert.equal(result.glError,0);
    assert.equal(result.finalMode,'detailed');
    assert.equal(result.mediumMode,'basic');
    assert.ok(result.detailedBytes<96*1024,result);
    assert.equal(result.detailedBytes-result.baselineBytes,16*1024);
    assert.notEqual(result.basic,result.detailed);
    for(const mode of ['basic','detailed'])await fs.writeFile(path.join(output,mode+'.png'),Buffer.from(result[mode],'base64'));
    delete result.basic;delete result.detailed;
    await fs.writeFile(path.join(output,'proof.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result));
  }finally{await browser?.close();await vite.close();}
})().catch(err=>{console.error(err);process.exit(1);});
