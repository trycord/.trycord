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
    const page=await browser.newPage({viewport:{width:720,height:450}});
    await fs.mkdir(output,{recursive:true});
    const html=await vite.transformIndexHtml('/relay-atlas-fixture',
      '<!doctype html><html><head></head><body style="margin:0"><canvas width="720" height="450"></canvas></body></html>');
    await page.route(origin+'/relay-atlas-fixture',route=>route.fulfill({contentType:'text/html',body:html}));
    await page.goto(origin+'/relay-atlas-fixture');
    const result=await page.evaluate(async()=>{
      const uploads=[];
      let gl=null,mips=0;
      const p=WebGL2RenderingContext.prototype,old=p.texImage3D,gen=p.generateMipmap;
      p.texImage3D=function(...args){
        gl=this;
        uploads.push({format:args[2],dimensions:args.slice(3,6),bytes:args[9]?.byteLength??0});
        return old.apply(this,args);
      };
      p.generateMipmap=function(...args){mips++;return gen.apply(this,args);};
      const {render,newRound,arenaScene}=await import('/src/features/activities/relayEngine.ts');
      const el=document.querySelector('canvas'),ctx=el.getContext('2d',{alpha:false});
      const maps=['ember-yard','switchback','signal-ring','meridian-array','foundry-local'];
      const frames={};
      const measurements=[];
      for(const map of maps){
        const state=newRound(map,true);
        state.targets=[];
        state.quality='ultra';
        state.preview=true;state.hideMinimap=true;
        const geom=arenaScene(state.arena);
        for(const view of ['level','oblique']){
          const id=map+'-'+view;
          state.yaw=view==='level'?1.66:1.75;
          state.pitch=view==='level'?-.05:-.47;
          const start=performance.now();
          render(ctx,state,el.width,el.height,geom);
          const pixels=el.toDataURL();
          measurements.push({id,renderAndReadbackMs:performance.now()-start});
          frames[id]=pixels.slice(pixels.indexOf(',')+1);
        }
      }
      return {uploads,mips,glError:gl?.getError(),renderer:el.dataset.renderer,frames,measurements};
    });
    assert.equal(result.renderer,'webgl2');
    assert.equal(result.glError,0);
    assert.ok(result.uploads.every(row=>row.bytes>0));
    for(const [name,bytes] of Object.entries(result.frames)) await fs.writeFile(path.join(output,name+'.png'),Buffer.from(bytes,'base64'));
    delete result.frames;
    await fs.writeFile(path.join(output,'measurements.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result));
  }finally{await browser?.close();await vite.close();}
})().catch(err=>{console.error(err);process.exit(1);});
