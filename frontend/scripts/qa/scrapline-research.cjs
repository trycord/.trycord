const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/scrapline-research-check';

(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_build'}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_build');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:840},reducedMotion:'reduce'});
  page.setDefaultTimeout(25000);
  const errors=[];page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack);});
  await page.addInitScript(({url,token})=>{
    localStorage.setItem('trycord.backendUrl',url);
    localStorage.setItem('trycord.token.'+url,token);
  },{url:instance.baseUrl,token:owner.token});
  await page.goto(instance.baseUrl+'/app/home/scrapline');
  const menu=name=>page.getByRole('button',{name,exact:true});
  const status=()=>page.locator('.sc-research-header strong');
  const workshop=()=>menu('Workshop').click();
  await menu('Technology').click();
  assert.equal(await status().textContent(),'0 RP');
  assert.equal(await menu('Research Tracked traction').isEnabled(),false);
  assert.equal(await menu('Research Impulse thrust').isEnabled(),false);
  await page.screenshot({path:path.join(out,'01-technology-unresearched.png')});
  await menu('Back to launch bay').click();
  await workshop();
  const field=page.getByRole('region',{name:'Assembly surface',exact:true});
  await page.locator('.sc-assembly[data-renderer="webgl2"][data-perspective="first-person"]').waitFor();
  async function go(x,y,z){
   await field.focus();
   const a=(await page.getByLabel('Assembly cursor').textContent()).match(/Cell (-?\d+), (-?\d+), (-?\d+)/).slice(1).map(Number);
   for(const [d,plus,minus] of [[x-a[0],'ArrowRight','ArrowLeft'],[y-a[1],'PageUp','PageDown'],[z-a[2],'ArrowDown','ArrowUp']])
    for(let i=0;i<Math.abs(d);i++)await field.press(d>0?plus:minus);
  }
  async function rig(slot){
    await go(1,0,0);await field.press(String(slot));await field.press('m');await field.press('Enter');
    await page.getByText(/^3 parts/).waitFor();
    await field.press('m');await go(0,1,0);await field.press('7');await field.press('Enter');
    await page.getByText(/^4 parts/).waitFor();
  }
  await rig(5);
  await menu('Test drive').click();
  await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
  await page.getByLabel('Drive field').focus();
  await page.keyboard.down('w');
  try{await page.getByText('Road certification earned · +2 RP').waitFor();}
  finally{await page.keyboard.up('w');}
  await page.screenshot({path:path.join(out,'02-road-certification.png')});
  await page.getByRole('button',{name:/Return to workshop/}).click();
  await menu('Exit workshop').click();
  await workshop();
  await rig(8);
  await go(0,1,-1);
  await go(0,0,-1);await field.press('f');await field.press('Enter');
  await page.getByText(/^5 parts/).waitFor();
  await page.getByText('Research required',{exact:true}).waitFor();
  assert.equal(await menu('Enter bot skirmish').isEnabled(),false);
  await menu('Blueprint').click();await menu('Save locally').click();
  await page.getByText('Blueprint saved in this browser.').waitFor();
  await menu('Exit workshop').click();
  await menu('Technology').click();
  assert.equal(await status().textContent(),'2 RP');
  await menu('Research Tracked traction').click();
  await menu('Tracked traction researched').waitFor();
  assert.equal(await status().textContent(),'0 RP');
  await page.screenshot({path:path.join(out,'03-technology-traction-researched.png')});
  await page.reload();
  await menu('Technology').click();
  await menu('Tracked traction researched').waitFor();
  await menu('Back to launch bay').click();
  await workshop();
  await page.getByText('Ready to deploy',{exact:true}).waitFor();
  assert.equal(await menu('Enter bot skirmish').isEnabled(),true);
  await menu('Enter bot skirmish').click();
  await page.getByLabel('Drive field').focus();
  await page.keyboard.down('f');
  try{await page.getByRole('region',{name:'Match results'}).waitFor({timeout:150000});}
  finally{await page.keyboard.up('f');}
  await page.getByRole('region',{name:'Match results'}).getByRole('button',{name:'Return to workshop'}).click();
  await menu('Exit workshop').click();
  await menu('Technology').click();
  assert.ok(Number((await status().textContent()).split(' ')[0])>=1);
  assert.deepEqual(errors,[]);
  console.log('PASS research starts locked, actual driving earns certification, unauthorised track deployment blocked, unlocked track fits skirmish, persisted after reload, and completed skirmish earns RP.');
 }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
