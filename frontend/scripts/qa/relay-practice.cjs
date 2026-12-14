const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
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
    const [ctx,channelPage]=await context({viewport:{width:1440,height:900}});
    const modules=[];
    const gameTraffic=[];
    const errors=[];
    let active=false;
    ctx.on('weberror',e=>errors.push(e.error().message));
    ctx.on('request',req=>{
      if (/RelayPractice-.*\.js/.test(req.url())) modules.push(req.url());
      if(active && /\/api\//.test(req.url()) && req.method()!=='GET') gameTraffic.push(req.url());
    });
    const flags=channelPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/voice/activities');
    await channelPage.goto(url);
    assert.deepEqual(await (await flags).json(),{sketch:false,relayPractice:false,relayVersus:false});
    assert.equal(await channelPage.getByRole('button',{name:'Activities',exact:true}).count(),0);
    assert.equal(modules.length,0);
    assert.equal((await staff.put('/api/admin/settings',{'activities.relayPractice':true})).status,200);
    await channelPage.reload();
    await channelPage.getByRole('button',{name:'Activities',exact:true}).click();
    assert.equal(modules.length,0);
    const opened=ctx.waitForEvent('page');
    await channelPage.getByRole('button',{name:'Relay Practice',exact:true}).click();
    const page=await opened;
    const dialog=page.getByRole('region',{name:'Relay Practice'});
    await dialog.getByRole('button',{name:'Start practice'}).waitFor();
    assert.equal(channelPage.url(),url);
    assert.equal(await channelPage.locator('canvas').count(),0);
    assert.equal(await page.evaluate(()=>window.opener===null),true);
    console.log('PASS actual separate window; original voice channel stays open.');
    const canvas=dialog.locator('canvas');
    const graphics=dialog.getByRole('combobox',{name:'Graphics'});
    assert.equal(await canvas.getAttribute('width'),'640');
    await graphics.selectOption('performance');
    assert.equal(await canvas.getAttribute('width'),'480');
    assert.equal(await page.evaluate(()=>localStorage.getItem('trycord.relay.graphics')),'performance');
    await page.reload();
    await dialog.getByRole('combobox',{name:'Graphics'}).waitFor();
    assert.equal(await canvas.getAttribute('width'),'480');
    await dialog.getByRole('combobox',{name:'Graphics'}).selectOption('balanced');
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
    if(process.env.RELAY_FRAMES){
      await dialog.getByRole('button',{name:'Restart',exact:true}).click();
      await canvas.focus();
      const f=process.env.RELAY_FRAMES;fs.mkdirSync(f,{recursive:true});
      for(let i=0;i<78;i++){
        if(i===6)await page.keyboard.press('Space');
        if(i===11)await page.keyboard.down('w');
        if(i===25)await page.keyboard.press('j');
        if(i===31){await page.keyboard.up('w');await page.keyboard.down('ArrowLeft');}
        if(i===42){await page.keyboard.up('ArrowLeft');await page.keyboard.down('w');}
        if(i===64){await page.keyboard.up('w');await page.keyboard.press('Space');}
        const data=await canvas.evaluate(node=>node.toDataURL('image/png').split(',')[1]);
        fs.writeFileSync(path.join(f,String(i).padStart(3,'0')+'.png'),Buffer.from(data,'base64'));
        await page.waitForTimeout(76);
      }
    }
    const closed=page.waitForEvent('close');
    try { await dialog.getByRole('button',{name:'Close',exact:true}).click(); }
    catch (error) { if(!page.isClosed())throw error; }
    await closed;
    assert.equal(channelPage.url(),url);

    await ctx.close();
    const [mobile,phone]=await context(devices['iPhone 13']);
    await phone.goto(url);
    await phone.getByRole('button',{name:'Activities',exact:true}).click();
    const mobilePopup=mobile.waitForEvent('page');
    await phone.getByRole('button',{name:'Relay Practice',exact:true}).tap();
    const handheld=await mobilePopup;
    await handheld.setViewportSize({width:390,height:844});
    await handheld.getByText('Rotate your phone to landscape to play.').waitFor();
    assert.ok(await handheld.getByRole('button',{name:'Start practice'}).isDisabled());
    await handheld.setViewportSize({width:844,height:390});
    await handheld.getByRole('button',{name:'Start practice'}).tap();
    assert.equal(await handheld.getByLabel('Practice field').getAttribute('width'),'480');
    const field=handheld.getByLabel('Practice field');
    await handheld.getByRole('button',{name:'Tag',exact:true}).tap();
    await handheld.getByText(/^1\/5 targets/).waitFor();
    await handheld.waitForTimeout(300);
    const beforeTouch=await field.evaluate(node=>node.toDataURL());
    const touch=await mobile.newCDPSession(handheld);
    const go=await handheld.getByRole('button',{name:'Move forward'}).boundingBox();
    assert.ok(go);
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:go.x+go.width/2,y:go.y+go.height/2}]});
    await handheld.waitForTimeout(350);
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const moved=await field.evaluate(node=>node.toDataURL());
    assert.notEqual(moved,beforeTouch,'touch movement changes the camera independently of firing');
    const area=await field.boundingBox(); assert.ok(area);
    const x=area.x+area.width*.55,y=area.y+area.height*.38;
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+52,y}]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await handheld.waitForTimeout(140);
    assert.notEqual(await field.evaluate(node=>node.toDataURL()),moved,'touch swipe pans the camera');

    if(process.env.RELAY_MOBILE)await handheld.screenshot({path:process.env.RELAY_MOBILE});

    await mobile.close();
    console.log('PASS desktop: off by default, persisted enable, lazy launch, real target hit and movement, filter toggle, no game writes. Phone emulation: rotate gate, touch tag and movement.');
  } finally {if(browser) await browser.close(); await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
