const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
(async()=>{
 const root=path.resolve(__dirname,'../../..');
 const glbDir=path.resolve(process.env.AETHER_GLB_DIR||path.join(root,'../RelayAndroidReview/GLB'));
 const names=['Ember-Android.glb','Frost-viewmodel.glb'];
 await Promise.all(names.map(n=>fs.access(path.join(glbDir,n))));
 const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
 const port=Number(process.env.QA_PORT||10639),base='http://127.0.0.1:'+port;
 const vite=await createServer({configFile:false,appType:'custom',root:path.join(root,'frontend'),server:{host:'127.0.0.1',port,strictPort:true,fs:{allow:[root]}}});
 vite.middlewares.use((req,res,next)=>{
  if(req.url==='/rigged-check'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset=utf-8><title>Aether GLB fixture</title><body>');return;}
  const n=names.find(file=>req.url==='/qa-models/'+file);
  if(!n)return next();
  fs.readFile(path.join(glbDir,n)).then(data=>{res.setHeader('content-type','model/gltf-binary');res.end(data);},next);
 });
 await vite.listen();let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  const c=await browser.newContext(),p=await c.newPage(),outbound=[];
  await c.route(u=>u.origin!==base,r=>{outbound.push(r.request().url());return r.abort();});
  await p.goto(base+'/rigged-check');
  const result=await p.evaluate(async()=>{
    const fixture=await import('/scripts/qa/rigged-preview-browser.ts');
    return await fixture.inspectRiggedPreview();
  });
  assert.deepEqual(outbound,[]);
  assert.equal(result.requests.length,2,'two copies of the body must use one request');
  for(const key of ['keptAlive','sharedDisposed','noGeometryRetained','bodyMoved','handMoved'])assert.equal(result[key],true,key);
  assert.notEqual(result.normal,result.pose,'different animation poses produce different pixels');
  if(process.env.QA_SCREENSHOTS){
   await fs.mkdir(process.env.QA_SCREENSHOTS,{recursive:true});
   for(const name of ['normal','pose','grip'])await fs.writeFile(path.join(process.env.QA_SCREENSHOTS,name+'.png'),Buffer.from(result[name].split(',')[1],'base64'));
  }
  console.log('PASS real GLBs rendered locally; independent bone poses, one fetch per asset, cleanup after last release.');
 }finally{await browser?.close();await vite.close();}
})().catch(err=>{console.error(err);process.exit(1)});
