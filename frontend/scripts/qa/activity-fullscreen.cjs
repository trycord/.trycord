const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/trycord-activity-fullscreen';
const port=Number(process.env.QA_PORT||5510),local='http://127.0.0.1:'+port;
(async()=>{
 const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_fullscreen',VOICE_VIDEO_ENABLED:'true',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_fullscreen');
  const mode=['andromedaSolo','bridgeSolo','bridgeMultiplayer','containmentSolo','velocitySolo','blackoutSolo','sovereignSolo','sketch','relayPractice','relayDefense','relayMissions'];
  const settings=await owner.put('/api/admin/settings',Object.fromEntries(mode.map(key=>['activities.'+key,true])));
  assert.equal(settings.status,200,JSON.stringify(settings.data));
  const place=(await owner.post('/api/servers',{name:'Fullscreen lab'})).data;
  const channel=(await owner.post('/api/servers/'+place.serverId+'/channels',{name:'Viewport Lab',type:'voice'})).data;
  const channelPath='/app/server/'+place.serverId+'/channel/'+channel.id;
  const result=await owner.post('/api/voice/channels/'+channel.id+'/bridge',{action:'create'});
  assert.equal(result.status,200,JSON.stringify(result.data));
  const crew=result.data.session.id;
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const profiles=process.env.QA_DESKTOP_ONLY?[false]:process.env.QA_MOBILE_ONLY?[true]:[false,true];
  for(const mobile of profiles){
   const context=await browser.newContext(mobile?{...devices['iPhone 13'],viewport:{width:844,height:390},deviceScaleFactor:1}:{viewport:{width:1366,height:840}});
   await context.route(url=>url.origin!==local,r=>r.abort());
   await context.addInitScript(({local,token,mobile})=>{
    localStorage.setItem('trycord.backendUrl',local);localStorage.setItem('trycord.token.'+local,token);
    if(mobile)Element.prototype.requestFullscreen=()=>Promise.reject(new Error('Test: native fullscreen unavailable'));
   },{local,token:owner.token,mobile});
   const cases=[
    ['andromeda','/app/home/andromeda','.tc-activity-display','.tc-andromeda-workspace','Start campaign'],
    ['bridge','/app/home/bridge','.tc-activity-display','.tc-bridge-forward canvas','Launch rescue'],
    ['containment','/app/home/containment','.tc-activity-display','.tc-containment-console','Start scenario'],
    ['velocity','/app/home/velocity','.tc-activity-display','.tc-velocity canvas','Start race'],
    ['sovereign','/app/home/sovereign','.tc-activity-display','.tc-sovereign-board','Begin Common Ground'],
    ['blackout','/app/home/blackout','.tc-activity-display','.tc-nightglass-field canvas','Enter the observatory'],
    ['bridge-crew','/app/home/bridge/crew/'+crew,'.tc-activity-display','.tc-bridge-forward canvas','Join crew'],
    ['relay',channelPath+'/relay/practice','.tc-game-viewport','.tc-game-canvas canvas',null],
    ['relay-solo','/app/home/relay/missions','.tc-game-viewport','.tc-game-canvas canvas',null],
    ['relay-coop',channelPath+'/relay/defense','.tc-activity-display','.tc-relay-defense-stage canvas',null],
    ['sketch',channelPath,'.tc-activity-display','.tc-sketch-board',null],
   ];
   for(const [name,url,selector,state,launch] of cases){
    if(process.env.QA_ONLY&&!process.env.QA_ONLY.split(',').includes(name))continue;
    const page=await context.newPage();page.setDefaultTimeout(10500);
    try {
     await page.goto(local+url);
     if(name==='sketch'){
      await page.getByRole('button',{name:/^Join Viewport Lab$/i}).first().click();
      await page.getByRole('button',{name:'Activities',exact:true}).last().click();
      await page.getByRole('button',{name:'Sketch Together',exact:true}).click();
      await page.getByRole('button',{name:'Join sketch',exact:true}).click();
     }
     const frame=page.locator(selector).first(),btn=(text)=>frame.getByRole('button',{name:text,exact:true});
     await btn('Fullscreen').waitFor();
     if(launch) {
       const start=btn(launch);
       if(name!=='bridge-crew')await start.click();
       else if(await start.isVisible())await start.click();
     }
     if(name==='relay-coop'){
       const create=btn('Create lobby');
       await create.waitFor();
       await create.click();
       await btn('Start mission').click();
     }
     const content=frame.locator(state).first();
     await content.waitFor({state:'attached'});
     await content.evaluate(el=>window.qaOriginal=el);
     await btn('Fullscreen').click();
     const expanded=mobile?'expanded':'native';
     const exit=btn(mobile&&selector!=='.tc-game-viewport'?'Exit expanded view':'Exit fullscreen');
     await exit.waitFor();
     assert.equal(await frame.getAttribute('data-display'),expanded,name);
     const dimensions=await frame.evaluate(el=>[Math.round(el.getBoundingClientRect().width),Math.round(el.getBoundingClientRect().height),innerWidth,innerHeight]);
     assert.deepEqual(dimensions.slice(0,2),dimensions.slice(2),name+' fills the browser viewport');
     assert.equal(await content.evaluate(el=>el===window.qaOriginal),true,name+' retains the same active game surface');
     if(name==='sketch'){
       const board=content;
       const b=await board.boundingBox();
       await page.mouse.move(b.x+b.width*.3,b.y+b.height*.36);
       await page.mouse.down();await page.mouse.move(b.x+b.width*.55,b.y+b.height*.53,{steps:5});await page.mouse.up();
       await board.locator('path').first().waitFor();
     }
     await page.screenshot({path:path.join(out,(mobile?'touch-':'desktop-')+name+'.png')});
     if(mobile&&name==='sketch')await page.keyboard.press('Escape');
     else await exit.click();
     await btn('Fullscreen').waitFor();
     assert.equal(await frame.getAttribute('data-display'),'embedded');
     assert.equal(await content.evaluate(el=>el===window.qaOriginal),true,name+' survives exit');
     if(name==='sketch')assert.ok(await content.locator('path').count());
     if(name==='relay-coop'){
       await btn('Leave mission').click();
       await frame.waitFor({state:'hidden'});
     }
     console.log('PASS',name,mobile?'fallback':'native');
    }catch(error){console.error(name,mobile?'touch':'desktop',error.message,(await page.locator('body').innerText()).slice(0,1500));process.exitCode=1;}
    finally{await page.close();}
   }
   await context.close();
  }
 }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
