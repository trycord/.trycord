const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
 const root=path.resolve(process.argv[2]||path.resolve(__dirname,'../../..'));
 assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
 const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
 const server=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:10572,strictPort:true,fs:{allow:[root]}}});
 await server.listen();
 try{for(const sw of [true,false]){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox',...(sw?['--disable-webgl']:['--enable-unsafe-swiftshader','--use-angle=swiftshader'])]});
  try {
   const page=await browser.newPage();await page.goto('http://127.0.0.1:10572/');
   const stats=await page.evaluate(async()=>{
    const E=await import('/src/features/activities/relayEngine.ts');
    const L=await import('/src/features/activities/relayLocomotion.ts');
    const S=await import('/src/features/activities/relayModels.ts');
    const c=document.createElement('canvas'),s=E.newRound('ember-yard');
    s.state='playing';s.player={x:7,y:1.55,z:2};s.yaw=0;s.pitch=0;
    s.targets=Array.from({length:9},(_,i)=>({x:7+(i%3-1)*1.45,y:1.55,z:4.2+Math.floor(i/3)*1.9,modelYaw:Math.PI,hit:false,frost:!!(i%2)}));
    const map=E.arenaScene(s.arena);
    const ctx=c.getContext('2d',{alpha:false});
    const result=[];
    for(const [quality,w,h] of [['performance',480,270],['balanced',640,360],['ultra',960,540]]){
     s.quality=quality;c.width=w;c.height=h;
     const times=[];let gait=L.initialRelayGait;
     for(let i=0;i<36;i++){
      const move=L.advanceRelayGait(gait,.013,0,Math.PI,1/60,false);gait=move.gait;
      s.targets.forEach(t=>{t.pose=move.pose;t.x+=.006;});
      const start=performance.now();E.render(ctx,s,w,h,map);const ms=performance.now()-start;
      if(i>=12)times.push(ms);
      await new Promise(requestAnimationFrame);
     }
     times.sort((a,b)=>a-b);
     result.push({quality,renderer:c.dataset.renderer,median_ms:times[12],p95_ms:times[22]});
    }
    const tris=faces=>faces.reduce((sum,f)=>sum+Math.max(0,f.points.length-2),0);
    return {results:result,detailed_triangles:tris(S.detailedOperative(0,0,0,0,false)),coarse_triangles:tris(S.operative(0,0,0,0,false))};
   });
   assert.ok(stats.results.every(r=>r.renderer===(sw?'canvas2d':'webgl2')));
   for(const q of stats.results)console.log(JSON.stringify({...q,root:path.basename(root),detailed_triangles:stats.detailed_triangles,coarse_triangles:stats.coarse_triangles}));
  }finally{await browser.close();}
 }}finally{await server.close();}
})().catch(err=>{console.error(err);process.exit(1);});
