import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { CLIENT, freePort, harness, wait } from './browser-harness.mjs';

const port=await freePort(5192);
const server=await createServer({root:CLIENT,server:{host:'127.0.0.1',port,strictPort:true,hmr:false}});
let run;
try {
  await server.listen();
  run=await harness(await freePort(9370),{softwareWebGL:true,liveBackend:true});
  const {page}=run;
  const url='http://127.0.0.1:'+port+'/tests/browser/scrapline-workshop-preview.html';
  const send=(type,x,y)=>page.send('Input.dispatchMouseEvent',{type,x,y,
    ...(type==='mousePressed'||type==='mouseReleased'?{button:'left',clickCount:1}:type==='mouseMoved'?{buttons:1}:{})});
  async function until(expression,label){
    for(let i=0;i<120;i++){
      const ready=await page.evaluate('return '+expression).catch(()=>undefined);
      if(ready)return ready;
      await wait(100);
    }
    throw Error(label+': '+await page.evaluate('return document.body.innerText'));
  }
  async function shot(name){
    if(!process.argv[2])return;
    await mkdir(process.argv[2],{recursive:true});
    const result=await page.send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(process.argv[2],name),Buffer.from(result.data,'base64'));
  }
  await page.send('Emulation.setDeviceMetricsOverride',{width:980,height:720,deviceScaleFactor:1,mobile:false});
  await page.send('Page.navigate',{url});
  await until("document.querySelector('#state')?.textContent.startsWith('Ready')",'Real 3D editor scene');
  assert.equal(await page.evaluate("return !!document.querySelector('canvas')?.getContext('webgl2');"),true);
  await wait(220);
  await shot('scrapline-3d-stacked.png');
  await send('mousePressed',490,385);await send('mouseReleased',490,385);
  const cell=await until("document.querySelector('#state').dataset.selected",'Screen pick reached the editor callback');
  assert.equal(JSON.parse(cell).y,1);
  await send('mousePressed',580,385);await send('mouseMoved',675,426);await send('mouseReleased',675,426);
  assert.equal(await page.evaluate("return document.querySelector('#state').dataset.selections;"),'1');
  await wait(120);
  await shot('scrapline-3d-orbit.png');
  await page.evaluate("document.querySelector('#drive').click(); return true;");
  await until("document.querySelector('#state').dataset.drive==='1'",'Chase pose switched on');
  await wait(150);
  await shot('scrapline-3d-chase.png');
  async function canvasFrame(){
    const frame=await page.send('Page.captureScreenshot',{format:'png'});
    return frame.data;
  }
  const solo=await canvasFrame();
  await page.evaluate("document.querySelector('#opponent').click(); return true;");
  await until("document.querySelector('#state').dataset.opponent==='1'",'Opponent attached and pulse visible');
  await wait(120);
  const withOpponent=await canvasFrame();
  assert.notEqual(withOpponent,solo,'Opponent with a pulse changes the rendered view');
  await shot('scrapline-3d-opponent.png');
  await page.evaluate("document.querySelector('#opponent').click(); return true;");
  await until("document.querySelector('#state').dataset.opponent==='2'",'Pose-only movement');
  await wait(120);
  assert.notEqual(await canvasFrame(),withOpponent,'Pose-only movement and pulse clearing change the rendered view');
  await page.evaluate("document.querySelector('#opponent').click(); return true;");
  await until("document.querySelector('#state').dataset.opponent==='3'",'Opponent cleared');
  await wait(120);
  assert.equal(await canvasFrame(),solo,'Clearing opponent leaves original scene unchanged');

  await send('mousePressed',490,385);await send('mouseReleased',490,385);
  assert.equal(await page.evaluate("return document.querySelector('#state').dataset.selections;"),'1');
  await page.evaluate("document.querySelector('#drive').click(); return true;");
  await until("document.querySelector('#state').dataset.drive==='0'",'Edit orbit restored');
  await wait(150);
  await send('mousePressed',490,385);await send('mouseReleased',490,385);
  await until("document.querySelector('#state').dataset.selections==='2'",'Returned to editor picking');
  await page.evaluate("document.querySelector('#edit').click(); return true;");
  await until("document.querySelector('#state').dataset.edits==='1'",'Canvas edits update preview');
  await page.send('Page.navigate',{url:url+'?faces'});
  await until("document.querySelector('#state').textContent.startsWith('Ready')",'Hangar and ghost preview initialized');
  await wait(180);
  await shot('scrapline-hangar-ghost.png');
  await page.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:490,y:385});
  const hov=await until("document.querySelector('#state').dataset.hovered",'Canvas hover reported');
  assert.ok(JSON.parse(hov).pick,'Hover supplied the occupied lattice face and neighboring cell');
  await page.send('Input.dispatchMouseEvent',{type:'mousePressed',x:490,y:385,button:'right',clickCount:1,modifiers:8});
  await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:490,y:385,button:'right',clickCount:1,modifiers:8});
  const face=JSON.parse(await until("document.querySelector('#state').dataset.face",'Occupied face and pointer intent'));
  assert.equal(face.pointer.button,2);assert.equal(face.pointer.shiftKey,true);
  assert.equal(Math.abs(face.pick.normal.x)+Math.abs(face.pick.normal.y)+Math.abs(face.pick.normal.z),1);
  assert.deepEqual(face.pick.adjacent,Object.fromEntries(['x','y','z'].map(k=>[k,face.pick.cell[k]+face.pick.normal[k]])));
  await page.send('Page.navigate',{url:url+'?title'});
  await until("document.querySelector('#state').textContent.startsWith('Ready')",'Title backdrop initialized');
  await wait(180);await shot('scrapline-hangar-title.png');
  await send('mousePressed',490,385);await send('mouseReleased',490,385);
  assert.equal(await page.evaluate("return document.querySelector('#state').dataset.selections;"),undefined);
  await page.send('Page.navigate',{url:url+'?disable-webgl'});
  await until("document.querySelector('#state')?.textContent.startsWith('WebGL unavailable')",'WebGL-off failure is reported');
  await page.evaluate("document.querySelector('#edit').click(); return true;");
  await until("document.querySelector('#state').dataset.edits==='1'",'A DOM editor control still works without 3D');
  console.log('PASS: Scrapline stacked WebGL2 scene, active-layer hit test, orbit/no accidental pick, drive chase/return, opponent spawn/move/clear, hangar ghost and face pick, cinematic no-pick, and WebGL-disabled fallback fixture.');
} finally {
  try {await run?.shutdown();} finally {await server.close();}
}
