const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/scrapline-flight-check';

(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_build'}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_build');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:840}});
  page.setDefaultTimeout(25000);
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(({url,token})=>{
    localStorage.setItem('trycord.backendUrl',url);
    localStorage.setItem('trycord.token.'+url,token);
  },{url:instance.baseUrl,token:owner.token});
  await page.goto(instance.baseUrl+'/app/home/scrapline');
  await page.getByRole('button',{name:'Workshop',exact:true}).click();
  const field=page.getByRole('region',{name:'Assembly surface',exact:true});
  await page.locator('.sc-assembly[data-renderer="webgl2"][data-perspective="first-person"]').waitFor();
  async function go(x,y,z){
   await field.focus();
   const a=(await page.getByLabel('Assembly cursor').textContent()).match(/Cell (-?\d+), (-?\d+), (-?\d+)/).slice(1).map(Number);
   for(const [d,plus,minus] of [[x-a[0],'ArrowRight','ArrowLeft'],[y-a[1],'PageUp','PageDown'],[z-a[2],'ArrowDown','ArrowUp']])
    for(let i=0;i<Math.abs(d);i++)await field.press(d>0?plus:minus);
  }
  await page.getByRole('button',{name:'Enter build mode',exact:true}).click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.keyboard.press('0');
  await page.getByText('CLEAR',{exact:true}).waitFor();
  await page.mouse.down();await page.mouse.up();
  await page.getByText(/^2 parts/).waitFor();
  await page.evaluate(()=>document.exitPointerLock());
  await page.waitForFunction(()=>!document.pointerLockElement);
  await go(1,0,0);await field.press('9');await field.press('m');await field.press('Enter');
  await page.getByText(/^4 parts/).waitFor();
  await field.press('m');await go(0,1,0);await field.press('7');await field.press('Enter');
  await page.getByText('Ready for flight test',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  await page.getByRole('button',{name:'Save locally',exact:true}).click();
  const savedKey=await page.evaluate(()=>Object.keys(localStorage).find(k=>{
    if(!k.startsWith('trycord.scrapline.blueprint.1:')||k.includes(':garage:'))return false;
    try{return Array.isArray(JSON.parse(localStorage.getItem(k))?.parts);}catch{return false;}
  }));
  assert.ok(savedKey,'workshop blueprint key exists');
  const saved=async()=>await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).parts,savedKey);
  const craft=await saved();
  assert.equal(craft.filter(p=>p.kind==='wing').length,2);
  assert.equal(craft.filter(p=>p.kind==='thruster').length,1);
  assert.deepEqual(craft.filter(p=>p.kind==='wing').map(p=>p.x),[-1,1]);
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  await page.getByRole('button',{name:'Inspect in orbit'}).click();
  await page.getByRole('button',{name:'Fit build'}).click();
  await page.screenshot({path:path.join(out,'01-workshop-player-built-airframe.png')});
  await page.getByRole('button',{name:'Test drive',exact:true}).click();
  await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
  await page.getByText('2 aerofoil · 1 thruster').waitFor();
  assert.equal(await page.getByLabel('Altitude',{exact:true}).textContent(),'0.0');
  await page.getByLabel('Drive field').focus();
  async function waitAltitude(min){
    await page.waitForFunction(value=>Number(document.querySelector('output[aria-label="Altitude"]')?.textContent)>value,min,{polling:'raf'});
  }
  await page.keyboard.down('w');
  try{
    await waitAltitude(1.0);
    await page.screenshot({path:path.join(out,'02-proving-ground-takeoff.png'),animations:'disabled'});
  }finally{await page.keyboard.up('w');}
  const fault=page.getByRole('button',{name:'Simulate drive failure'});
  await fault.click();
  await page.getByText('1 aerofoil · 1 thruster').waitFor();
  await page.screenshot({path:path.join(out,'03-aerofoil-failure.png')});
  await fault.click();
  await page.getByText('0 aerofoil · 1 thruster').waitFor();
  await page.waitForFunction(()=>Number(document.querySelector('output[aria-label="Altitude"]')?.textContent)===0);
  await page.getByRole('button',{name:'Repair test craft'}).click();
  await page.getByText('2 aerofoil · 1 thruster').waitFor();
  assert.deepEqual(await saved(),craft);
  await page.getByRole('button',{name:/Return to workshop/}).click();
  await page.getByText(/^5 parts/).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS mounted Workshop authoring, saved five-part aircraft, takeoff >1 m AGL, wing fault and full lift loss, repair, original blueprint intact, no page errors.');
 }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
