const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');

(async ()=>{
  const root=path.resolve(__dirname,'../..');
  const vite=await import('vite');
  const output=process.env.QA_SCREENSHOTS||'/tmp/scrapline-native-workshop-proof';
  let server,browser;
  try {
    await fs.mkdir(output,{recursive:true});
    server=await vite.createServer({root,configFile:false,server:{host:'127.0.0.1',port:0}});
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox',
      '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1360,height:940},acceptDownloads:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    await page.addInitScript(()=>{
      localStorage.setItem('trycord.scrapline.blueprint','legacy-sentinel-v1');
      localStorage.setItem('trycord.scrapline.garage','legacy-garage-sentinel');
    });
    const port=server.httpServer.address().port;
    await page.goto('http://127.0.0.1:'+port+'/tests/browser/scrapline-native-workshop.html');
    const status=page.locator('#state'),canvas=page.locator('#surface canvas');
    await status.and(page.locator('[data-phase="ready"]')).waitFor();
    assert.equal(await canvas.count(),1);
    const attr=(name)=>status.getAttribute('data-'+name);
    const draft=async()=>JSON.parse(await attr('draft'));
    const snapshot=()=>page.evaluate(()=>Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
    const legacyBefore=await snapshot();
    const parts=async(n)=>await status.and(page.locator('[data-parts="'+n+'"]')).waitFor();
    const action=async(name)=>await status.and(page.locator('[data-action="'+name+'"]')).waitFor();
    const target=async(id)=>await status.and(page.locator('[data-target="'+id+'"]')).waitFor();
    const click=async(button)=>{await page.mouse.down({button});await page.mouse.up({button});};
    await parts(1);assert.equal(await attr('occupied'),'8');
    assert.equal((await draft()).version,2);
    await page.getByRole('button',{name:'Enter first-person edit'}).click();
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#surface canvas'));
    await target('core');
    const cubeAt=(await attr('snap')).split(',').map(Number);
    assert.deepEqual(cubeAt,[1,0,2]);
    await click('left');await action('place');await parts(2);
    let entries=(await draft()).parts;
    const cube=entries.find(p=>p.kind==='cube');
    assert.deepEqual(cube.anchor,{x:1,y:0,z:2});
    assert.equal(await attr('occupied'),'9');
    await target(cube.id);
    await page.keyboard.press('2');assert.equal(await attr('selected'),'wedge');
    await click('left');await parts(3);
    const wedge=(await draft()).parts.find(p=>p.kind==='wedge');
    assert.deepEqual(wedge.anchor,{x:1,y:0,z:3});
    await target(wedge.id);
    await page.keyboard.press('r');await action('rotate');
    assert.notEqual((await draft()).parts.find(p=>p.id===wedge.id).rotation,wedge.rotation);
    assert.equal(await attr('occupied'),'10');
    await page.keyboard.press('3');assert.equal(await attr('selected'),'corner');
    await click('left');await parts(4);
    const corner=(await draft()).parts.find(p=>p.kind==='corner');
    assert.deepEqual(corner.anchor,{x:1,y:0,z:4});
    await target(corner.id);
    await page.screenshot({path:path.join(output,'01-native-first-person.png')});
    await click('right');await action('remove');await parts(3);
    assert.equal((await draft()).parts.some(p=>p.id===corner.id),false);
    await page.keyboard.press('Control+z');await action('undo');await parts(4);
    assert.ok((await draft()).parts.some(p=>p.id===corner.id));
    await page.keyboard.press('Control+y');await action('redo');await parts(3);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.pointerLockElement===null);

    const archive=await draft();
    const downloading=page.waitForEvent('download');
    await page.getByRole('button',{name:'Export v2 file'}).click();
    const download=await downloading;
    assert.equal(download.suggestedFilename(),'scrapline-native-v2.json');
    const chunks=[];
    for await(const chunk of await download.createReadStream())chunks.push(chunk);
    const file=Buffer.concat(chunks);
    assert.deepEqual(JSON.parse(file.toString('utf8')),archive);
    await page.locator('#import').setInputFiles({name:'invalid-v1.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({version:1,parts:archive.parts}))});
    await page.getByText('Rejected: not a valid native v2 workspace. Draft unchanged.').waitFor();
    assert.deepEqual(await draft(),archive);
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    await action('undo');await parts(4);
    await page.locator('#import').setInputFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:file});
    await action('import');await parts(3);
    assert.deepEqual(await draft(),archive);
    assert.deepEqual(await snapshot(),legacyBefore);
    await page.screenshot({path:path.join(output,'02-native-v2-roundtrip.png')});
    const oldArchive=Buffer.from('  '+JSON.stringify({version:1,parts:[
      {kind:'core',x:0,y:0,z:0,rotation:0,paint:0},
      {kind:'cube',x:0,y:0,z:1,rotation:0,paint:2},
      {kind:'wheel',x:-1,y:0,z:0,rotation:0,paint:6},
      {kind:'wheel',x:1,y:0,z:0,rotation:0,paint:6},
      {kind:'wedge',x:0,y:0,z:2,rotation:0,paint:1},
    ]},null,2)+'\n');
    await page.locator('#import-v1').setInputFiles({name:'legacy-review.json',mimeType:'application/json',buffer:oldArchive});
    await action('import-v1-copy');await parts(12);
    assert.deepEqual(Buffer.from((await draft()).originalV1,'utf8'),oldArchive);
    assert.equal((await draft()).parts.filter(p=>p.kind==='cube'&&p.layout==='fine').length,8);
    assert.equal((await draft()).parts.filter(p=>p.kind==='wheel'&&p.layout==='retained').length,2);
    const recopy=page.waitForEvent('download');
    await page.getByRole('button',{name:'Export v2 file'}).click();
    const exportedCopy=[];
    for await(const chunk of await (await recopy).createReadStream())exportedCopy.push(chunk);
    const copied=JSON.parse(Buffer.concat(exportedCopy).toString('utf8'));
    assert.equal(copied.version,2);assert.deepEqual(Buffer.from(copied.originalV1,'utf8'),oldArchive);
    assert.deepEqual(await snapshot(),legacyBefore);
    await page.screenshot({path:path.join(output,'03-detached-legacy-copy.png')});
    assert.deepEqual(errors,[]);
    console.log('PASS actual WebGL2 pointer-lock fine workshop: exact snapped cube/wedge/corner placements, in-place rotation, removal, undo/redo, separate v2 download and round-trip, v1 rejection on v2 input and separate detached v1 copy with original text preserved in export, old storage unchanged. No physics or combat tested.',output);
  } finally {await browser?.close();await server?.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
