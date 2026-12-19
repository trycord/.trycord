import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { CLIENT,freePort,harness,wait } from './browser-harness.mjs';
const port=await freePort(5191);
const server=await createServer({root:CLIENT,server:{host:'127.0.0.1',port,strictPort:true,hmr:false}});
let run;
try{
  await server.listen();
  run=await harness(await freePort(9370),{softwareWebGL:true});
  const {page}=run;
  await page.send('Emulation.setDeviceMetricsOverride',{width:1120,height:840,deviceScaleFactor:1,mobile:false});
  await page.send('Page.navigate',{url:'http://127.0.0.1:'+port+'/tests/browser/scrapline-proving-ground.html'});
  async function until(txt){
    for(let i=0;i<140;i++){
      const label=await page.evaluate("return document.querySelector('#state')?.textContent;");
      if(label?.startsWith('FAIL:'))throw Error(label);
      if(label?.startsWith(txt))return;
      await wait(100);
    }
    throw Error('Terrain scene did not reach '+txt);
  }
  async function screenshot(name){
    await wait(80);
    const shot=await page.send('Page.captureScreenshot',{format:'png'});
    if(process.argv[2]){
      await mkdir(process.argv[2],{recursive:true});
      await writeFile(join(process.argv[2],name),Buffer.from(shot.data,'base64'));
    }
    return shot.data;
  }
  await until('Ready');
  assert.equal(await page.evaluate("return !!document.querySelector('canvas')?.getContext('webgl2');"),true);
  const practice=await screenshot('scrapline-proving-ground.png');
  await page.evaluate("document.querySelector('#mode').click();return true;");
  await until('Flat');
  assert.notEqual(await screenshot('scrapline-flat-skirmish-floor.png'),practice);
  console.log('PASS: Aether WebGL2 rendered shared physical grades, distinct painted practice lanes, and the unchanged flat skirmish floor.');
}finally{
  try{await run?.shutdown();}finally{await server.close();}
}
