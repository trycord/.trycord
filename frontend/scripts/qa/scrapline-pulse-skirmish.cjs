const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/scrapline-pulse-proof';

(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_build'}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_build');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const context=await browser.newContext({viewport:{width:1440,height:840}});
  const page=await context.newPage();page.setDefaultTimeout(25000);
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
    const [a,b,c]=(await page.getByLabel('Assembly cursor').textContent()).match(/Cell (-?\d+), (-?\d+), (-?\d+)/).slice(1).map(Number);
    for(const [delta,plus,minus] of [[x-a,'ArrowRight','ArrowLeft'],[y-b,'PageUp','PageDown'],[z-c,'ArrowDown','ArrowUp']])
      for(let i=0;i<Math.abs(delta);i++)await field.press(delta>0?plus:minus);
  }
  await go(1,0,0);await field.press('5');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts/).waitFor();
  await field.press('m');await go(0,0,-1);await field.press('7');await field.press('Enter');
  await page.getByText(/^4 parts/).waitFor();
  assert.equal(await page.getByRole('button',{name:'Enter bot skirmish',exact:true}).isEnabled(),false);
  await go(0,1,0);await field.press('f');await field.press('Enter');
  await page.getByText(/^5 parts/).waitFor();
  await page.screenshot({path:path.join(out,'00-placeable-pulse.png')});
  const loaded=page.waitForResponse(r=>r.url().endsWith('.glb')&&r.url().includes('pip-2'));
  await page.getByRole('button',{name:'Enter bot skirmish',exact:true}).click();
  assert.equal((await loaded).status(),200);
  const arena=page.locator('.sc-drive-render[data-renderer="webgl2"][data-pulse-model="pip-2"]');
  await arena.waitFor();
  if(process.env.QA_EXPECT_KEY_SHADOW==='1'){
    await arena.and(page.locator('[data-key-shadows="pcf"]')).waitFor({state:'attached'});
  }
  if(process.env.QA_EXPECT_HDR==='1'){
    await arena.and(page.locator('[data-render-pipeline="hdr-bloom"]')).waitFor({state:'attached'});
  }
  await page.getByLabel('Drive field').focus();
  await page.evaluate(()=>{
    const live=document.querySelector('.sc-drive-render');
    window.scraplinePhases=[];
    new MutationObserver(()=>{ window.scraplinePhases.push(live.dataset.pulsePhase); }).observe(live,{attributeFilter:['data-pulse-phase']});
  });
  await page.keyboard.down('w');
  try{await page.waitForFunction(()=>Number(document.querySelector('output[aria-label="Speed"]')?.textContent)>9);}
  finally{await page.keyboard.up('w');}
  const cdp=await context.newCDPSession(page),captures=[];
  let tick=0;
  cdp.on('Page.screencastFrame',async frame=>{
    await cdp.send('Page.screencastFrameAck',{sessionId:frame.sessionId}).catch(()=>{});
    captures.push({n:tick++,time:frame.metadata.timestamp,jpeg:frame.data});
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:84,everyNthFrame:1,maxWidth:1440,maxHeight:840});
  await page.keyboard.down('f');
  try{
    await arena.and(page.locator('[data-pulse-phase="travelling"]')).waitFor({state:'attached'});
    await arena.and(page.locator('[data-pulse-particles="active"]')).waitFor({state:'attached'});
    await page.screenshot({path:path.join(out,'01-pulse-travelling.png')});
    await page.getByLabel('Last pulse').filter({hasText:/You: (tag|break|core)/}).waitFor();
    await page.screenshot({path:path.join(out,'02-module-hit.png')});
    await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Skirmish score"] b')?.textContent)>0);
  }finally{await page.keyboard.up('f');}
  await page.waitForTimeout(330);
  await cdp.send('Page.stopScreencast');
  const elapsed=captures.length>1?captures.at(-1).time-captures[0].time:0;
  for(const capture of captures)await fs.writeFile(path.join(out,'frame-'+String(capture.n).padStart(4,'0')+'.jpg'),capture.jpeg,'base64');
  await fs.writeFile(path.join(out,'capture.json'),JSON.stringify({frames:captures.map(({n,time})=>({n,time})),elapsed}));
  const phases=await page.evaluate(()=>window.scraplinePhases);
  const a=phases.indexOf('charging'),b=phases.indexOf('travelling'),c=phases.indexOf('arrival');
  assert.ok(a>=0&&b>a&&c>b,JSON.stringify(phases));
  await page.getByRole('button',{name:'Return to workshop',exact:false}).first().click();
  await page.getByText(/^5 parts/).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS mounted Scrapline local skirmish: workshop PIP-2 placed and exact GLB fetched, charge → travel → arrival, player hits and destroys a bot module, original 5-part workshop draft still intact, no page errors. Screencast frames:',captures.length);
 }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
