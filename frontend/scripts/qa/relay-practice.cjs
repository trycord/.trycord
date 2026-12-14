const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium, devices } = require('playwright-core');
const project = path.resolve(__dirname, '../../..');
const { startInstance, registerUser } = require(path.join(project,'backend/tests/helpers/instance'));

(async () => {
  const port = Number(process.env.QA_PORT || 10072);
  const local = 'http://127.0.0.1:' + port;
  const instance = await startInstance({ port, env:{
    TRYCORD_APP_MOUNT:'/app', TRYCORD_CLIENT_DIR:path.join(project,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local, TRYCORD_API_URL:local, ADMIN_USERNAMES:'fixture_relay',
    VOICE_VIDEO_ENABLED:'on', VOICE_VIDEO_PROVIDER:'mesh', TRYCORD_TURN_PORT:'14031',
  }});
  let browser;
  try {
    const staff=await registerUser(instance,'fixture_relay');
    const community=await staff.post('/api/servers',{name:'Relay QA'});
    assert.ok(community.data.serverId);
    const id=community.data.serverId;
    const voice=await staff.post('/api/servers/'+id+'/channels',{name:'Snow Relay',type:'voice'});
    assert.ok(voice.data.id,JSON.stringify(voice.data));
    const url=local+'/app/server/'+id+'/channel/'+voice.data.id;
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:[
      '--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ]});
    async function context(options) {
      const ctx=await browser.newContext({...options,serviceWorkers:'block'});
      await ctx.route(u=>u.origin!==local,r=>r.abort('blockedbyclient'));
      await ctx.routeWebSocket(u=>u.origin!==local.replace('http:','ws:'),s=>s.close());
      await ctx.addInitScript(({local,token})=>{
        localStorage.setItem('trycord.backendUrl',local);
        localStorage.setItem('trycord.token.'+local,token);
      },{local,token:staff.token});
      const page=await ctx.newPage();page.setDefaultTimeout(7500);
      return [ctx,page];
    }
    const [ctx,page]=await context({viewport:{width:1440,height:900}});
    const modules=[];
    const gameTraffic=[];
    const errors=[];
    let active=false;
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{
      if (/RelayPractice-.*\.js/.test(req.url())) modules.push(req.url());
      if(active && /\/api\//.test(req.url()) && req.method()!=='GET') gameTraffic.push(req.url());
    });
    let flags=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/voice/activities');
    await page.goto(url);
    assert.deepEqual(await (await flags).json(),{sketch:false,relayPractice:false,relayVersus:false});
    assert.equal(await page.getByRole('button',{name:'Activities',exact:true}).count(),0);
    assert.equal(modules.length,0);
    const updated=await staff.put('/api/admin/settings',{'activities.relayPractice':true});
    assert.equal(updated.status,200,JSON.stringify(updated.data));
    await page.reload();
    await page.getByRole('button',{name:'Activities',exact:true}).click();
    assert.equal(modules.length,0);
    await page.getByRole('button',{name:'Relay Practice',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Relay Practice'});
    const canvas=dialog.locator('canvas');
    const tagger=dialog.getByRole('combobox',{name:'Tagger'});
    const models=new Set();
    for(const id of ['sidearm','compact','bullpup','scout','carbine']){
      await tagger.selectOption(id);
      const data=await canvas.evaluate(node=>node.toDataURL());
      models.add(data);
      if(process.env.RELAY_ART) await dialog.screenshot({path:process.env.RELAY_ART.replace('.png','-'+id+'.png')});
    }
    assert.equal(models.size,5,'cosmetic choices render distinct first-person silhouettes');
    const picker=dialog.getByRole('combobox',{name:'Map',exact:true});
    const motion=dialog.getByRole('button',{name:'Enhanced physics'});
    assert.equal(await motion.getAttribute('aria-pressed'),'true');
    await motion.click();
    assert.equal(await motion.getAttribute('aria-pressed'),'false');
    await motion.click();
    const views=new Set();
    for(const map of ['switchback','signal-ring','ember-yard']){
      await picker.selectOption(map);
      const image=await canvas.evaluate(node=>node.toDataURL());
      views.add(image);
      if(process.env.RELAY_CAPTURE) await dialog.screenshot({path:process.env.RELAY_CAPTURE.replace('.png','-'+map+'.png')});
    }
    assert.equal(views.size,3,'each map must render different arena geometry');
    await dialog.getByRole('button',{name:'Start practice'}).click();
    assert.equal(await picker.isDisabled(),true);

    assert.equal(await motion.isDisabled(),true);
    const before=await canvas.evaluate(node=>node.toDataURL());
    active=true;
    await canvas.press('Space');
    await dialog.getByText(/^1\/5 targets/).waitFor();
    await page.keyboard.down('w');
    await page.waitForTimeout(380);
    await page.keyboard.up('w');
    assert.notEqual(await canvas.evaluate(node=>node.toDataURL()),before);
    await dialog.getByRole('button',{name:'Retro filter'}).click();
    assert.equal(await dialog.getByRole('button',{name:'Retro filter'}).getAttribute('aria-pressed'),'false');
    const aim=dialog.getByRole('button',{name:'Mouse aim'});
    await aim.click();
    await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS' ||
      document.body.textContent.includes('Mouse capture is unavailable'));
    if(await page.evaluate(()=>document.pointerLockElement?.tagName==='CANVAS')){
      await page.evaluate(()=>document.exitPointerLock());
      await page.waitForFunction(()=>!document.pointerLockElement);
      console.log('PASS explicit mouse capture and release.');
    } else console.log('PASS mouse capture failure provides the keyboard alternative.');
    assert.equal(gameTraffic.length,0,'practice movement and scoring must require no API writes');
    assert.ok(modules.length>0,'practice engine must be lazy-loaded');
    assert.deepEqual(errors,[]);
    if(process.env.RELAY_CAPTURE) await page.screenshot({path:process.env.RELAY_CAPTURE});
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await ctx.close();
    const [mobile,phone]=await context(devices['iPhone 13']);
    await phone.goto(url);
    await phone.getByRole('button',{name:'Activities',exact:true}).click();
    await phone.getByText('Relay Practice currently requires a desktop and keyboard.').waitFor();
    assert.equal(await phone.getByRole('button',{name:'Relay Practice',exact:true}).count(),0);
    await mobile.close();
    console.log('PASS desktop: off by default, persisted enable, lazy launch, real target hit and movement, filter toggle, no game writes. Phone: desktop requirement disclosed.');
  } finally {if(browser) await browser.close(); await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
