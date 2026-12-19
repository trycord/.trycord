const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=Number(process.env.QA_PORT||10694),base='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),TRYCORD_PUBLIC_URL:base,TRYCORD_API_URL:base,ADMIN_USERNAMES:'fixture_relay',VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14094'}});
  let browser;
  try {
    const staff=await registerUser(instance,'fixture_relay');
    assert.equal((await staff.put('/api/admin/settings', {'activities.relayPractice':true})).status,200);
    const community=await staff.post('/api/servers',{name:'Relay character QA'});
    const id=community.data.serverId;
    assert.ok(id);
    const voice=await staff.post('/api/servers/'+id+'/channels',{name:'Relay QA',type:'voice'});
    assert.ok(voice.data.id,JSON.stringify(voice.data));
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const context=await browser.newContext({viewport:{width:1440,height:1040},serviceWorkers:'block'});
    const requests=[];
    await context.route(u=>u.origin!==base,r=>r.abort());
    await context.addInitScript(({base,token})=>{
      localStorage.setItem('trycord.backendUrl',base);
      localStorage.setItem('trycord.token.'+base,token);
    },{base,token:staff.token});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',err=>console.error('Page error:',err));
    page.on('response',r=>{if(r.url().includes('.glb'))requests.push({path:new URL(r.url()).pathname,status:r.status()});});
    await page.goto(base+'/app/server/'+id+'/channel/'+voice.data.id+'/relay/practice',{waitUntil:'domcontentloaded'});
    const game=page.getByRole('region',{name:'Relay',exact:true});
    await game.getByRole('button',{name:'Operative Lab'}).click();
    const preview=game.getByRole('region',{name:'Operative preview'});
    const ember=preview.getByRole('img',{name:'Ember humanoid operative'});
    await ember.waitFor();
    assert.ok(await ember.evaluate(el=>el.width*el.height)>10000);
    const front=await ember.screenshot();
    await preview.getByRole('button',{name:'Rear',exact:true}).click();
    assert.notDeepEqual(await ember.screenshot(),front);
    await preview.getByRole('button',{name:'Frost',exact:true}).click();
    const frost=preview.getByRole('img',{name:'Frost humanoid operative'});
    await frost.waitFor();
    const frostRear=await frost.screenshot();
    await preview.getByRole('button',{name:'Visor',exact:true}).click();
    assert.notDeepEqual(await frost.screenshot(),frostRear);
    if(process.env.QA_SCREENSHOT)await page.screenshot({path:process.env.QA_SCREENSHOT});
    assert.equal(requests.length,2);
    assert.ok(requests.every(r=>r.path.includes('/assets/')&&r.status===200),JSON.stringify(requests));
    await page.keyboard.press('Escape');
    await game.getByRole('button',{name:'Play Practice',exact:true}).waitFor();
    assert.equal(await preview.count(),0);
    await game.getByRole('button',{name:'Play Practice',exact:true}).click();
    await game.getByLabel('Practice field').waitFor();
    console.log('PASS mounted Relay: both operator GLBs rendered through WebGL, camera views changed real canvas pixels, Escape closed the lab, and Practice opened.');
  }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
