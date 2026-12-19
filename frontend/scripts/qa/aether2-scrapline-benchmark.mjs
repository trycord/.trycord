import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=fileURLToPath(new URL('../..',import.meta.url));
const vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0}});
let browser;
try{
  await vite.listen();
  const base=vite.resolvedUrls.local[0];
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const runs=[];
  for(const mode of ['direct','hdr']){
    const page=await browser.newPage({viewport:{width:720,height:420},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('console',msg=>{if(msg.type()==='error'&&/shader|INVALID_OPERATION|framebuffer/i.test(msg.text()))errors.push(msg.text());});
    await page.goto(new URL('/tests/browser/aether2-scrapline.html?mode='+mode,base).href);
    await page.waitForFunction(()=>/^(PASS|FAIL) /.test(document.querySelector('#result')?.textContent??''),null,{timeout:150000});
    const result=await page.locator('#result').textContent();
    assert.ok(result.startsWith('PASS '),result);assert.deepEqual(errors,[]);
    const observation=JSON.parse(result.slice(5));
    assert.equal(observation.profile.drawingBuffer.width,720);
    assert.equal(observation.profile.drawingBuffer.height,420);
    runs.push(observation);
    await page.close();
  }
  assert.deepEqual(runs[0].workload,runs[1].workload,'presentation quality changed deterministic gameplay state');
  console.log(JSON.stringify({environment:'Chromium WebGL2 via software SwiftShader; not hardware FPS',resolution:[720,420],runs},null,2));
}finally{await browser?.close();await vite.close();}
