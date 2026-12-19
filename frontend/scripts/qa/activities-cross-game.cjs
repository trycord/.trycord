const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const project=path.resolve(process.env.QA_PROJECT||path.join(__dirname,'../../..'));
const {startInstance,registerUser,freePort}=require(path.join(project,'backend/tests/helpers/instance'));
const dist=path.resolve(process.env.QA_DIST||path.join(project,'frontend/dist'));
const out=process.env.QA_SCREENSHOTS;
const release=process.env.QA_RELEASE_ONLY==='1';
const ownerName='integration_owner',peerName='integration_peer';

(async()=>{
 assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
 const port=await freePort(),origin='http://127.0.0.1:'+port;
 const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:dist,ADMIN_USERNAMES:ownerName,
  TRYCORD_PUBLIC_URL:origin,TRYCORD_API_URL:origin,VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
 const url=instance.baseUrl;
 let browser;
 try{
  if(out)await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,ownerName);
  await registerUser(instance,peerName);
  const flags=await owner.put('/api/admin/settings',{'activities.velocitySolo':true,'activities.andromedaEnabled':true,
    'activities.andromedaSolo':true,'activities.relayPractice':true});
  assert.equal(flags.status,200,JSON.stringify(flags.data));
  const community=await owner.post('/api/servers',{name:'Integration QA'});
  assert.ok(community.data.serverId);
  const voice=await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'Activity Bay',type:'voice'});
  assert.ok(voice.data.id);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--disable-background-networking']});
  const errors=[];
  let phase='authentication';
  async function tab(mobile=false){
   const ctx=await browser.newContext(mobile?{...devices['iPhone 13'],viewport:{width:844,height:390},deviceScaleFactor:1,serviceWorkers:'block'}:
     {viewport:{width:1440,height:900},serviceWorkers:'block'});
   await ctx.route(request=>request.origin!==url,r=>r.abort());
   await ctx.addInitScript(origin=>{
    localStorage.setItem('trycord.backendUrl',origin);
    localStorage.setItem('trycord.relay.pointer','off');
    localStorage.setItem('trycord.scrapline.menu-motion','off');
   },url);
   const page=await ctx.newPage();page.setDefaultTimeout(20000);
   page.on('pageerror',error=>{
    const record={phase,path:new URL(page.url()).pathname,error:String(error),stack:error.stack};
    errors.push(record);console.error('Activity browser error',JSON.stringify(record));
   });
   return page;
  }
  async function signIn(page,name,route){
   await page.goto(url+'/app/login?next='+encodeURIComponent(route));
   await page.getByLabel('Username or email').fill(name);
   await page.locator('input[autocomplete=current-password]').fill('correct-horse-battery');
   await page.getByRole('button',{name:'Sign in',exact:true}).click();
   await page.waitForURL(url+'/app'+route);
  }
  const button=(page,name)=>page.getByRole('button',{name,exact:typeof name==='string'});
  const take=(page,name)=>out&&page.screenshot({path:path.join(out,name+'.png')});
  const activities=page=>page.getByRole('region',{name:'Activities',exact:true});
  async function viewWebgl(page,selector,name){
   await page.locator(selector).locator('canvas').waitFor();
   await page.waitForFunction(selector=>{
    const canvas=document.querySelector(selector)?.querySelector('canvas');
    const renderer=canvas?.closest('[data-renderer]')?.getAttribute('data-renderer');
    return !!canvas&&canvas.width>20&&canvas.height>20&&/webgl2|webgpu/i.test(renderer??'');
   },selector);
   await take(page,name);
  }
  async function openGarage(page){
   const menu=button(page,'Garage'),panel=page.getByRole('region',{name:'Menu details'});
   await menu.or(panel).waitFor();
   if(await menu.isVisible())await menu.click();
   return panel;
  }
  const page=await tab();
  await signIn(page,ownerName,'/home/activities');
  if(release){
   const menu=activities(page);
   assert.equal(await menu.getByRole('link',{name:/Open Scrapline|Play Scrapline/}).count(),0);
   await menu.getByRole('link',{name:'Open Velocity',exact:true}).click();
   await button(page,'Start race').click();
   await page.getByLabel('Three-dimensional race circuit',{exact:true}).waitFor();
   assert.equal(await page.getByRole('region',{name:'Scrapline launch bay'}).count(),0);
   assert.deepEqual(errors,[]);
   console.log('PASS release-hold smoke: unflagged build lists Velocity, opens the legacy race, and does not list Scrapline.');
   return;
  }
  phase='Scrapline title and Garage';
  const scrapline=page.getByRole('region',{name:'Scrapline launch bay'});
  await activities(page).getByRole('link',{name:'Open Scrapline',exact:true}).click();
  await scrapline.waitFor();
  await viewWebgl(page,'.sc-title-scene','01-activity-scrapline-title');
  let garage=await openGarage(page);
  await garage.getByRole('radio',{name:/Original draft.*Blank/}).waitFor();
  await page.getByLabel('New chassis name').fill('Isolation fixture');
  await button(page,'Create blank slot').click();
  await garage.getByRole('radio',{name:/Isolation fixture.*Blank/}).waitFor();
  await button(page,'Enter Workshop').click();
  const field=page.getByRole('region',{name:'Assembly surface',exact:true});
  await field.press('5');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts ·/).waitFor();
  await button(page,'Blueprint').click();
  await button(page,'Save locally').click();
  await page.getByText('Blueprint saved in this browser.',{exact:true}).waitFor();
  await button(page,'Exit workshop').click();
  garage=await openGarage(page);
  await garage.getByRole('radio',{name:/Isolation fixture.*3 components/}).waitFor();
  await button(page,'Duplicate saved chassis').click();
  await page.reload();
  garage=await openGarage(page);
  assert.equal(await garage.getByRole('radio',{name:/Isolation fixture copy.*3 components/}).isChecked(),true);
  assert.equal(await garage.getByRole('radio',{name:/Original draft.*Blank/}).isChecked(),false);
  await take(page,'02-activity-garage');
  await button(page,'Back to launch bay').click();
  await viewWebgl(page,'.sc-title-scene','03-activity-garage-active-chassis');
  await page.evaluate(()=>{
   const canvas=document.querySelector('.sc-title-scene canvas');
   const gl=canvas.getContext('webgl2');
   if(!gl||gl.isContextLost())throw new Error('Expected live Scrapline WebGL2 context before leave');
   window.__scraplineSmoke={canvas,gl};
  });
  phase='Scrapline exit to Activities';
  await button(page,'Exit').click(); // Real link back to Activities, not page.goto.
  await page.waitForURL(url+'/app/home/activities');
  await page.waitForFunction(()=>window.__scraplineSmoke&&!window.__scraplineSmoke.canvas.isConnected&&window.__scraplineSmoke.gl.isContextLost());
  console.log('PASS Garage reload and Scrapline WebGL2 disposal in the original document.');
  phase='Andromeda desktop campaign';
  await activities(page).getByRole('link',{name:'Open Andromeda',exact:true}).click();
  await button(page,'Start campaign').click();
  await viewWebgl(page,'.tc-andromeda-chart','04-activity-andromeda-after-scrapline');
  await button(page,'Orbit right').click();
  phase='Return to Activities';
  await page.goBack();
  await page.waitForURL(url+'/app/home/activities');
  assert.equal(await page.locator('.tc-andromeda-chart canvas').count(),0);
  assert.equal(await page.locator('.sc-title-scene canvas').count(),0);
  console.log('PASS Andromeda 3D after Scrapline SPA teardown.');
  phase='Relay Practice';
  await page.goto(url+'/app/server/'+community.data.serverId+'/channel/'+voice.data.id+'/relay/practice');
  await button(page,'Play Practice').click();
  await page.getByLabel('Practice field',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('canvas[aria-label="Practice field"]')?.dataset.renderer==='webgl2');
  await take(page,'05-activity-relay-practice');
  assert.equal(await page.locator('.sc-title-scene canvas,.tc-andromeda-chart canvas').count(),0);
  phase='Return to Activities';
  await page.goBack();
  await page.waitForURL(url+'/app/home/activities');
  phase='Trycord logout';
  await button(page,'Account actions').click();
  await page.getByRole('menuitem',{name:'Sign out',exact:true}).click();
  await page.waitForFunction(()=>!localStorage.getItem('trycord.token.'+location.origin));
  phase='Peer sign-in and Garage isolation';
  await signIn(page,peerName,'/home/scrapline'); // Same browser+origin, different authenticated account.
  garage=await openGarage(page);
  assert.equal(await garage.getByRole('radio').count(),1);
  assert.equal(await garage.getByRole('radio',{name:/Original draft.*Blank/}).isChecked(),true);
  phase='Legacy Velocity preview alias';
  await page.goto(url+'/app/home/velocity');
  await scrapline.waitFor();
  phase='Touch Scrapline platform gate';
  const phone=await tab(true);
  await signIn(phone,ownerName,'/home/scrapline');
  await phone.getByRole('heading',{name:'Scrapline needs desktop controls',exact:true}).waitFor();
  assert.equal(await phone.locator('.sc-title-scene canvas').count(),0);
  await phone.goto(url+'/app/home/velocity');
  await phone.getByRole('heading',{name:'Scrapline needs desktop controls',exact:true}).waitFor();
  phase='Touch Andromeda campaign';
  await phone.goto(url+'/app/home/andromeda');
  await button(phone,'Start campaign').tap();
  await viewWebgl(phone,'.tc-andromeda-chart','06-activity-andromeda-touch');
  await button(phone,'Orbit right').tap();
  console.log('Completed every functional activity checkpoint; checking browser errors.');
  assert.deepEqual(errors,[]);
  console.log('PASS authenticated Activity integration: Garage persistence and account isolation, preview Velocity alias, Scrapline desktop guard, WebGL disposal on SPA exit, Andromeda desktop/touch and Relay Practice WebGL. No production changes.');
 }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
