import { strict as assert } from 'node:assert';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer, preview } from 'vite';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT || 'playwright-core');

const root=fileURLToPath(new URL('../..',import.meta.url));
const entry='tests/browser/aether-three-profile.html';
const scratch=await mkdtemp(join(tmpdir(),'aether-profile-prod-'));
let dev,prod,browser;
const host='127.0.0.1';
const origin=http=>{
  const address=http.address();
  if(!address||typeof address==='string')throw new Error('No local fixture port');
  return 'http://'+host+':'+address.port;
};
try{
  // Running dev and build in one Node process otherwise reuses Vite's
  // NODE_ENV initialization and can make a 'production' fixture a dev build.
  process.env.NODE_ENV='production';
  await build({configFile:false,root,build:{outDir:scratch,emptyOutDir:true,rollupOptions:{input:join(root,entry)}}});
  prod=await preview({configFile:false,root,build:{outDir:scratch},preview:{host,port:0}});
  process.env.NODE_ENV='development';
  dev=await createServer({configFile:false,root,server:{host,port:0}});
  await dev.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-unsafe-webgpu']});
  const proof=async(server,params)=>{
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.goto(origin(server)+'/'+entry+params);
      await page.waitForFunction(()=>/^(PASS|FAIL) /.test(document.querySelector('#result')?.textContent??''));
      const output=await page.locator('#result').innerText();
      assert.ok(output.startsWith('PASS '),output);
      // Three/Chromium may finish an in-flight error scope after the isolated
      // fixture destroys its WebGPU device. Keep this visible in the report.
      const result=JSON.parse(output.slice(5));
      await new Promise(resolve=>setTimeout(resolve,150));
      assert.ok(errors.every(error=>result.backend==='webgpu'&&error.includes('Instance dropped in popErrorScope')),errors.join('\n'));
      return {...result,errors};
    }finally{await page.close();}
  };
  const isolation=await proof(dev.httpServer,'?isolation=1');
  const devGL=await proof(dev.httpServer,'?backend=webgl2');
  const devAuto=await proof(dev.httpServer,'?backend=auto');
  const off=await proof(dev.httpServer,'?profile=0');
  const offAuto=await proof(dev.httpServer,'?profile=0&backend=auto');
  const production=await proof(prod.httpServer,'?profile=1');
  assert.equal(off.profiling,false);assert.equal(production.profiling,false);
  console.log(JSON.stringify({isolation,devGL,devAuto,off,offAuto,production},null,2));
}finally{
  await browser?.close();await dev?.close();await new Promise(resolve=>prod?prod.httpServer.close(resolve):resolve());
  await rm(scratch,{recursive:true,force:true});
}
