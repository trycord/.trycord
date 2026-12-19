const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/sc-paint-proof';
(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_paint'}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_paint');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:840},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(({token,url})=>{
    localStorage.setItem('trycord.backendUrl',url);
    localStorage.setItem('trycord.token.'+url,token);
  },{token:owner.token,url:instance.baseUrl});
  const button=n=>page.getByRole('button',{name:n,exact:true});
  const field=page.getByRole('region',{name:'Assembly surface',exact:true});
  const live=page.locator('.sc-assembly[data-renderer="webgl2"][data-perspective="first-person"]');
  await page.goto(instance.baseUrl+'/app/home/scrapline');await button('Workshop').click();await live.waitFor();
  await field.press('p');await button('Violet paint').click();
  await button('Enter build mode').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.mouse.down();await page.mouse.up();
  await page.getByText('Part painted.',{exact:true}).waitFor();
  await page.keyboard.press('Tab');
  const inventory=page.getByRole('complementary',{name:'Component inventory'});
  await inventory.waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.pointerLockElement);
  await field.focus();await field.press('ArrowRight');await field.press('9');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts/).waitFor();
  await field.press('p');await button('Orange paint').click();
  await field.focus();await field.press('Enter');
  await page.getByText('2 parts painted.',{exact:true}).waitFor();
  await button('Undo').click();await button('Redo').click();
  await button('Inspect in orbit').click();await button('Fit build').click();
  await page.screenshot({path:path.join(out,'Scrapline-Workshop-Paint.png')});
  await button('Blueprint').click();await button('Save locally').click();
  await page.getByText('Blueprint saved in this browser.',{exact:true}).waitFor();
  const saved=async()=>await page.evaluate(()=>{
    for(const k of Object.keys(localStorage))if(k.startsWith('trycord.scrapline.blueprint.1:')&&!k.includes(':garage:')){
      const v=JSON.parse(localStorage.getItem(k));if(Array.isArray(v?.parts))return v.parts;
    }
  });
  const craft=await saved();
  assert.equal(craft.find(p=>p.kind==='core').paint,4);
  assert.deepEqual(craft.filter(p=>p.kind==='wing').map(p=>p.paint),[1,1]);
  await page.reload();await button('Workshop').click();await live.waitFor();
  await page.getByText(/^3 parts/).waitFor();
  assert.deepEqual(await saved(),craft);
  assert.deepEqual(errors,[]);
  console.log('PASS mounted first-person pointer paint, visible swatches, mirrored wing paint, undo/redo, save and reload of all colors.');
 }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
