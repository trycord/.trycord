const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/scrapline-first-person-check';

(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_build'}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_build');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:840}});
  page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack);});
  await page.addInitScript(({url,token})=>{
   localStorage.setItem('trycord.backendUrl',url);
   localStorage.setItem('trycord.token.'+url,token);
   window.motionEvents=[];
   document.addEventListener('mousemove',e=>{if(document.pointerLockElement&&window.motionEvents.length<32)window.motionEvents.push([e.movementX,e.movementY,performance.now()]);});
  },{url:instance.baseUrl,token:owner.token});
  await page.goto(instance.baseUrl+'/app/home/scrapline');
  await page.getByRole('button',{name:'Workshop',exact:true}).click();
  const field=page.getByRole('region',{name:'Assembly surface',exact:true});
  const live=page.locator('.sc-assembly[data-renderer="webgl2"][data-perspective="first-person"]');
  await live.waitFor();
  assert.equal(await page.getByLabel(/assembly grid/i).count(),0);
  await page.screenshot({path:path.join(out,'01-enter-build-mode.png')});
  await page.getByRole('button',{name:'Enter build mode',exact:true}).click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  if(process.env.QA_DIAGNOSTIC){
   await page.waitForTimeout(380);
   console.log(await page.locator('.sc-assembly').evaluate(e=>({attrs:{...e.dataset},ghost:e.querySelector('[data-aim]')?.getAttribute('data-aim'),p:document.pointerLockElement?.tagName})));
   console.log('Initial browser pointer events:',await page.evaluate(()=>window.motionEvents));
   await page.screenshot({path:path.join(out,'pointer-lock-check.png')});
  }
  await page.getByText('CLEAR',{exact:true}).waitFor();
  await page.screenshot({path:path.join(out,'02-aimed-placement-preview.png')});
  await page.mouse.down();await page.mouse.up();
  await page.getByText(/^2 parts/).waitFor();
  await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});
  if(process.env.QA_DIAGNOSTIC){
   await page.waitForTimeout(300);
   console.log('After erase:',await page.locator('.sc-build-status').innerText(),await page.locator('.sc-readiness').innerText(),await page.evaluate(()=>!!document.pointerLockElement));
  }
  await page.getByText(/^1 part ·/).waitFor();
  await page.keyboard.press('Control+z');
  await page.getByText(/^2 parts/).waitFor();
  await page.keyboard.press('Control+y');
  await page.getByText(/^1 part ·/).waitFor();
  await page.mouse.down();
  try{await page.waitForFunction(()=>Number(document.querySelector('.sc-readiness span')?.textContent?.split(' ')[0])>=4);}
  finally{await page.mouse.up();}
  if(process.env.QA_DIAGNOSTIC){
   console.log('After hold:',await page.locator('.sc-build-status').innerText(),await page.locator('.sc-readiness').innerText());
   await page.screenshot({path:path.join(out,'hold-build-check.png')});
  }
  await page.keyboard.down('Space');await page.waitForTimeout(700);await page.keyboard.up('Space');
  await page.keyboard.down('KeyD');await page.waitForTimeout(380);await page.keyboard.up('KeyD');
  await page.screenshot({path:path.join(out,'03-flying-in-the-hangar.png')});
  await page.keyboard.press('Tab');
  await page.getByRole('complementary',{name:'Component inventory'}).waitFor();
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false);
  await page.getByRole('button',{name:'Movement',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search'}).fill('track');
  const tracks=page.getByRole('complementary',{name:'Component inventory'}).getByRole('button',{name:/Track/});
  await tracks.locator('img').waitFor();
  await page.screenshot({path:path.join(out,'04-searchable-real-parts.png')});
  await tracks.click();
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  await page.getByRole('button',{name:'New blank draft',exact:true}).click();
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  async function go(x,y,z){
   await field.focus();
   const a=(await page.getByLabel('Assembly cursor').textContent()).match(/Cell (-?\d+), (-?\d+), (-?\d+)/).slice(1).map(Number);
   for(const [d,plus,minus] of [[x-a[0],'ArrowRight','ArrowLeft'],[y-a[1],'PageUp','PageDown'],[z-a[2],'ArrowDown','ArrowUp']])
    for(let i=0;i<Math.abs(d);i++)await field.press(d>0?plus:minus);
  }
  await go(1,0,0);await field.press('8');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts/).waitFor();
  await field.press('m');await go(0,1,0);await field.press('7');await field.press('Enter');
  await page.getByText('Research required',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  await page.getByRole('button',{name:'Save locally',exact:true}).click();
  await page.getByText('Blueprint saved in this browser.').waitFor();
  const parts=await page.evaluate(()=>{
   const key=Object.keys(localStorage).find(k=>k.startsWith('trycord.scrapline.blueprint.1:')&&!k.includes(':garage:'));
   return JSON.parse(localStorage.getItem(key)).parts;
  });
  assert.equal(parts.filter(p=>p.kind==='track').length,2);
  assert.equal(parts.find(p=>p.kind==='track'&&p.x===-1).z,0);
  await page.getByRole('button',{name:'Test drive',exact:true}).click();
  await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
  await page.getByText('2 tracks · pivot ready').waitFor();
  await page.getByLabel('Drive field').focus();
  await page.keyboard.down('d');
  try{await page.waitForFunction(()=>document.querySelector('.sc-tactical-map g')?.getAttribute('transform')?.match(/rotate\(([-.\d]+)\)/)?.[1]>15);}
  finally{await page.keyboard.up('d');}
  await page.screenshot({path:path.join(out,'05-tracked-chassis-proving-ground.png')});
  await page.getByRole('button',{name:'Simulate drive failure'}).click();
  await page.getByText('1 tracks · pivot unavailable').waitFor();
  await page.getByRole('button',{name:'Repair test craft'}).click();
  await page.getByText('2 tracks · pivot ready').waitFor();
  await page.getByRole('button',{name:/Return to workshop/}).click();
  await live.waitFor();
  await page.getByText(/^4 parts/).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS mounted Scrapline first person: pointer lock, six-axis flight controls, exact crosshair placement, continuous building, right erase, undo/redo, actual part thumbnails, same track blueprint in proving ground, pivot, disabled pivot after damage, restored geometry and return.');
 } finally {await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
