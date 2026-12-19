import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'vite';
import { CLIENT } from './browser-harness.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const server=await createServer({root:CLIENT,server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await server.listen();
  const url=server.resolvedUrls.local[0]+'tests/browser/scrapline-half-grid.html';
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:820}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url);
  const state=page.locator('#status');
  await page.locator('#status[data-ready], #status[data-failed]').waitFor();
  assert.equal(await state.getAttribute('data-ready'),'true',await state.innerText());
  assert.deepEqual(JSON.parse(await state.getAttribute('data-parts')),[32,165,152]);
  assert.equal(await page.locator('canvas').evaluateAll(elements=>elements.filter(canvas=>canvas.getContext('webgl2')).length),2);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0,'Fixture did not write browser saves');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  if(process.argv[2]){
    await mkdir(process.argv[2],{recursive:true});
    await page.screenshot({path:join(process.argv[2],'Scrapline-Grid-Comparison.png')});
  }
  await page.goto(url+'?scout');
  const native=page.locator('#status[data-ready]');
  await native.waitFor();
  const draft=await native.getAttribute('data-draft');
  const blueprint=JSON.parse(draft);
  assert.equal(blueprint.version,2);
  assert.equal(blueprint.originalV1,null);
  assert.equal(blueprint.parts.filter(part=>part.kind==='wheel').length,4);
  assert.ok(blueprint.parts.some(part=>part.kind==='corner'&&part.layout==='fine'));
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  if(process.argv[2]){
    await page.screenshot({path:join(process.argv[2],'Scrapline-Kestrel-Native-Scout.png')});
    await writeFile(join(process.argv[2],'Kestrel-Native-Scout.v2.json'),draft);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: Scrapline original and half-grid workshop render, matching equipment, 152 half-cell cubes, original native scout, no save side effects.');
} finally {
  try {await browser?.close();} finally {await server.close();}
}
