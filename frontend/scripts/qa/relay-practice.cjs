const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium, devices } = require('playwright-core');
const project = path.resolve(__dirname, '../../..');
const { startInstance, registerUser } = require(path.resolve(process.env.RELAY_LEGACY_CHECKOUT||project,'backend/tests/helpers/instance'));

(async () => {
  const port = Number(process.env.QA_PORT || 10072);
  const local = 'http://127.0.0.1:' + port;
  const instance = await startInstance({ port, env:{
    TRYCORD_APP_MOUNT:'/app', TRYCORD_CLIENT_DIR:path.join(project,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local, TRYCORD_API_URL:local, ADMIN_USERNAMES:'fixture_relay',
    VOICE_VIDEO_ENABLED:'on', VOICE_VIDEO_PROVIDER:'mesh', TRYCORD_TURN_PORT:String(process.env.QA_TURN_PORT || 14031),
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
      '--no-sandbox',...(process.env.RELAY_RENDERER==='webgl2'?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:process.env.RELAY_RENDERER==='canvas2d'?['--disable-webgl']:[]),'--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ]});
    async function context(options) {
      const ctx=await browser.newContext({...options,serviceWorkers:'block'});
      await ctx.route(u=>u.origin!==local,r=>r.abort('blockedbyclient'));
      await ctx.routeWebSocket(u=>u.origin!==local.replace('http:','ws:'),s=>s.close());
      await ctx.addInitScript(({local,token})=>{
        if(location.origin!==local)return;
        localStorage.setItem('trycord.backendUrl',local);
        localStorage.setItem('trycord.token.'+local,token);
      },{local,token:staff.token});
      await ctx.addInitScript(()=>{
        window.__relayOscillators=0;
        window.__relaySamples=0;
        const sourceStart=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(...args){
          if(this.buffer?.duration<.4)window.__relaySamples++;
          return sourceStart.apply(this,args);
        };
        const make=AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator=function(...args){
          window.__relayOscillators++;
          return make.apply(this,args);
        };
      });
      if(process.env.RELAY_CONTEXT_LOSS==='1')await ctx.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext;
        let webgl;
        HTMLCanvasElement.prototype.getContext=function(kind,...args){
          const ctx=original.call(this,kind,...args);
          if(kind==='webgl2'&&ctx)webgl=ctx;
          return ctx;
        };
        window.__relayLoseContext=()=>webgl?.getExtension('WEBGL_lose_context')?.loseContext();
      });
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
    if(process.env.RELAY_LOOK==='1'){
      await ctx.addInitScript(()=>{
        localStorage.setItem('trycord.relay.pointer','on');
        const rotate=CanvasRenderingContext2D.prototype.rotate;
        CanvasRenderingContext2D.prototype.rotate=function(angle){
          if(this.canvas.getAttribute('aria-label')==='Practice field')window.__relayMapHeading=angle;
          return rotate.call(this,angle);
        };
      });
      const save=await staff.put('/api/admin/settings', {'activities.relayPractice':true});
      assert.equal(save.status,200,JSON.stringify(save.data));
      await channelPage.goto(url);
      await channelPage.getByRole('button',{name:'Activities',exact:true}).click();
      await channelPage.getByRole('button',{name:'Open Relay',exact:true}).click();
      const game=channelPage.getByRole('region',{name:'Relay',exact:true});
      await game.getByRole('button',{name:'Play Practice',exact:true}).click();
      const field=game.getByLabel('Practice field');
      await channelPage.waitForFunction(()=>document.pointerLockElement?.getAttribute('aria-label')==='Practice field'&&Number.isFinite(window.__relayMapHeading));
      // The Canvas minimap rotates by the negative of the actual camera yaw.
      const before=await channelPage.evaluate(()=>window.__relayMapHeading);
      const move=dx=>field.evaluate((node,x)=>node.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:x})),dx);
      await move(30);
      await channelPage.waitForFunction(old=>window.__relayMapHeading<old-.12,before);
      await move(-30);
      await channelPage.waitForFunction(old=>Math.abs(window.__relayMapHeading-old)<.02,before);
      if(process.env.RELAY_SCENE_VISIBILITY==='1'){
        const time=game.locator('time');
        await channelPage.keyboard.down('ArrowRight');
        await channelPage.evaluate(()=>{
          for(const [key,value] of [['hidden',true],['visibilityState','hidden']]){
            Object.defineProperty(document,key,{configurable:true,get:()=>window.__relaySceneHidden?value:
              (key==='hidden'?false:'visible')});
          }
          window.__relaySceneHidden=true;
          document.dispatchEvent(new Event('visibilitychange'));
        });
        const seconds=Number((await time.getAttribute('datetime')).slice(2,-1));
        const heading=await channelPage.evaluate(()=>window.__relayMapHeading);
        await channelPage.waitForTimeout(2100);
        assert.equal(await channelPage.evaluate(()=>window.__relayMapHeading),heading);
        assert.equal(Number((await time.getAttribute('datetime')).slice(2,-1)),seconds);
        await channelPage.evaluate(()=>{window.__relaySceneHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
        await channelPage.waitForTimeout(230);
        assert.equal(await channelPage.evaluate(()=>window.__relayMapHeading),heading);
        assert.ok(Number((await time.getAttribute('datetime')).slice(2,-1))>=seconds-1);
        await channelPage.keyboard.up('ArrowRight');
        console.log('PASS hidden practice does not advance local time or resume the held turn.');
      }
      assert.deepEqual(errors,[]);
      console.log('PASS mouse right and left rotate the actual Practice camera in the expected directions.');
      return;
    }
    if(process.env.RELAY_EQUIPMENT_KEYS==='1'){
      const save=await staff.put('/api/admin/settings', {'activities.relayPractice':true});
      assert.equal(save.status,200,JSON.stringify(save.data));
      const page=channelPage;
      await page.addInitScript(quality=>{
        localStorage.setItem('trycord.relay.pointer','off');
        if(quality)localStorage.setItem('trycord.relay.graphics',quality);
      },process.env.RELAY_ART_QUALITY||null);
      await page.goto(url+'/relay/practice',{waitUntil:'domcontentloaded'});
      const game=page.getByRole('region',{name:'Relay',exact:true});
      await game.getByRole('button',{name:'Play Practice',exact:true}).click();
      const field=game.getByLabel('Practice field');
      const equipment=game.getByRole('region',{name:'Player and equipment status'});
      await page.keyboard.press('1');
      await equipment.getByText('Flint puck',{exact:true}).waitFor();
      await field.hover();
      await page.mouse.wheel(0,120);
      await equipment.getByText('Drift loop',{exact:true}).waitFor();
      await page.mouse.wheel(0,-120);
      await equipment.getByText('Flint puck',{exact:true}).waitFor();
      await page.keyboard.press('5');
      await equipment.getByText('Beacon prism',{exact:true}).waitFor();
      if(process.env.RELAY_FOUNDRY_CAPTURE){
        await page.keyboard.press('3');
        await equipment.getByText('Cinder relay',{exact:true}).waitFor();
        if(process.env.RELAY_RENDERER)await page.waitForFunction(mode=>document.querySelector('canvas[aria-label="Practice field"]')?.dataset.renderer===mode,process.env.RELAY_RENDERER);
        assert.equal(await game.getAttribute('data-retro'),'off');
        assert.equal(await field.evaluate(canvas=>getComputedStyle(canvas).imageRendering),'auto');
        await page.keyboard.down('ArrowLeft');
        await page.waitForTimeout(425);
        await page.keyboard.up('ArrowLeft');
        await game.screenshot({path:process.env.RELAY_FOUNDRY_CAPTURE});
      }
      assert.deepEqual(errors,[]);
      console.log('PASS actual Practice canvas cycles equipment with the wheel and slots 1–5.');
      return;
    }
    if(process.env.RELAY_RESULTS==='1'){
      const save=await staff.put('/api/admin/settings', {'activities.relayPractice':true});
      assert.equal(save.status,200,JSON.stringify(save.data));
      const page=channelPage;
      await page.addInitScript(()=>localStorage.setItem('trycord.relay.pointer','off'));
      await page.goto(url+'/relay/practice',{waitUntil:'domcontentloaded',timeout:15000});
      const game=page.getByRole('region',{name:'Relay',exact:true});
      await game.getByRole('button',{name:'Play Practice',exact:true}).click();
      if(process.env.RELAY_RENDERER)await page.waitForFunction(mode=>document.querySelector('canvas[aria-label="Practice field"]')?.dataset.renderer===mode,process.env.RELAY_RENDERER);
      await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Practice field');
      console.log('Practice started; waiting for the actual round timer.');
      const result=game.getByRole('heading',{name:'Practice complete'});
      await result.waitFor({timeout:68000});
      await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-relay-results-heading')&&!document.pointerLockElement);
      assert.equal(await result.getAttribute('tabindex'),'-1');
      assert.equal(await result.evaluate(node=>document.getElementById(node.getAttribute('aria-describedby'))?.textContent),'0 of 5 targets tagged.');
      if(process.env.RELAY_RESULTS_SCREENSHOT)await game.screenshot({path:process.env.RELAY_RESULTS_SCREENSHOT});
      await page.keyboard.press('Tab');
      assert.equal(await game.getByRole('button',{name:'Practice again'}).evaluate(node=>node===document.activeElement),true);
      if(process.env.RELAY_RESULTS_ESCAPE==='1'){
        await page.keyboard.press('Escape');
        await game.getByRole('button',{name:'Play Practice',exact:true}).waitFor();
        console.log('PASS natural Practice finish focuses score summary; Tab reaches replay; Escape returns to the Relay menu.');
      }else{
        await page.keyboard.press('Enter');
        await game.getByText(/^0\/5 targets/).waitFor();
        console.log('PASS natural Practice finish focuses score summary; keyboard replay resets the round.');
      }
      assert.deepEqual(errors,[]);
      return;
    }
    const flags=channelPage.waitForResponse(r=>new URL(r.url()).pathname==='/api/voice/activities');
    await channelPage.goto(url);
    assert.deepEqual(await (await flags).json(),{sketch:false,relayPractice:false,relayVersus:false});
    assert.equal(await channelPage.getByRole('button',{name:'Activities',exact:true}).count(),0);
    assert.equal(modules.length,0);
    const settingsPage=await ctx.newPage();
    await settingsPage.goto(local+'/app/admin/settings?area=features');
    const featureSection=settingsPage.getByRole('region',{name:'Features and availability'});
    const practiceToggle=featureSection.getByRole('switch',{name:'Relay Practice',exact:true});
    await practiceToggle.waitFor();
    assert.equal(await practiceToggle.isChecked(),false);
    for(const mode of ['Relay Versus','Relay Quick Play']){
      const toggle=featureSection.getByRole('switch',{name:mode,exact:true});
      const save=featureSection.getByRole('button',{name:'Save '+mode.toLowerCase(),exact:true});
      const label=mode+' saved.';
      assert.equal(await toggle.isChecked(),false);
      await toggle.check();
      await save.click();
      await featureSection.getByText(label,{exact:true}).waitFor();
      await settingsPage.reload();
      assert.equal(await toggle.isChecked(),true);
      await toggle.uncheck();
      await save.click();
      await featureSection.getByText(label,{exact:true}).waitFor();
    }
    await practiceToggle.check();
    await featureSection.getByRole('button',{name:'Save relay practice',exact:true}).click();
    await featureSection.getByText('Relay Practice saved.',{exact:true}).waitFor();
    await settingsPage.reload();
    assert.equal(await settingsPage.getByRole('switch',{name:'Relay Practice',exact:true}).isChecked(),true);
    console.log('PASS all three admin Relay switches persist; Versus and Quick Play can be turned off independently.');
    await settingsPage.close();
    await channelPage.reload({waitUntil:'domcontentloaded',timeout:20000});
    await channelPage.getByRole('button',{name:'Activities',exact:true}).click();
    assert.equal(modules.length,0);
    await channelPage.getByRole('button',{name:'Open Relay',exact:true}).click();
    const page=channelPage, game=page.getByRole('region',{name:'Relay',exact:true});
    await game.getByRole('button',{name:'Play Practice',exact:true}).waitFor();
    assert.equal(page.url(),url);
    assert.equal(ctx.pages().length,1);
    await game.getByRole('button',{name:'Fullscreen',exact:true}).click();
    await page.waitForFunction(()=>['native','expanded'].includes(document.querySelector('[data-game-viewport]')?.getAttribute('data-display')));
    const realFullscreen=await page.evaluate(()=>document.fullscreenElement?.hasAttribute('data-game-viewport')===true);
    await game.getByRole('button',{name:'Exit fullscreen',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-game-viewport]')?.getAttribute('data-display')==='embedded');
    console.log(realFullscreen?'PASS native fullscreen enters and exits on the game viewport.':'PASS in-app expanded mode enters and exits without closing Relay.');
    const canvas=game.getByLabel('Practice field');
    if(process.env.RELAY_RENDERER)await page.waitForFunction(mode=>document.querySelector('canvas[aria-label="Practice field"]')?.dataset.renderer===mode,process.env.RELAY_RENDERER);
    const before=await canvas.evaluate(node=>node.toDataURL());
    await game.getByRole('button',{name:'Settings',exact:true}).click();
    const graphics=game.getByRole('combobox',{name:'Graphics'});
    assert.ok(await canvas.evaluate(node=>node.width*node.height>220000));
    await graphics.selectOption('performance');
    assert.ok(await canvas.evaluate(node=>node.width*node.height<140000));
    assert.equal(await page.evaluate(()=>localStorage.getItem('trycord.relay.graphics')),'performance');
    await graphics.selectOption('balanced');
    assert.equal(await page.evaluate(()=>window.__relayOscillators),0,'loading the game is silent');
    await game.getByRole('button',{name:'Audio',exact:true}).click();
    const gameSound=game.getByRole('checkbox',{name:'Game sounds'});
    await game.getByRole('button',{name:'Test sound',exact:true}).click();
    await page.waitForFunction(()=>window.__relayOscillators>0);
    await gameSound.uncheck();
    assert.ok(await game.getByRole('button',{name:'Test sound',exact:true}).isDisabled());
    await gameSound.check();
    await game.getByRole('button',{name:'Interface',exact:true}).click();
    const minimap=game.getByRole('checkbox',{name:'Show minimap'});
    await minimap.uncheck();
    assert.equal(await page.evaluate(()=>localStorage.getItem('trycord.relay.minimap')),'off');
    await minimap.check();
    await game.getByRole('button',{name:'Back',exact:true}).click();
    await game.getByRole('button',{name:'Loadout',exact:true}).click();
    const maps=new Set();
    for(const id of ['signal-ring','switchback','meridian-array','ember-yard']){
      await game.getByRole('combobox',{name:'Map',exact:true}).selectOption(id);
      const image=await canvas.evaluate(node=>node.toDataURL());
      maps.add(image);
      if(process.env.RELAY_ART)fs.writeFileSync(process.env.RELAY_ART.replace('.png','-'+id+'.png'),Buffer.from(image.split(',')[1],'base64'));
    }
    assert.equal(maps.size,4);
    const models=new Set();
    const preview=game.getByRole('img',{name:/interactive 3D preview/});
    const frame=()=>preview.evaluate(async node=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return node.toDataURL();
    });
    for(const id of ['sidearm','compact','bullpup','scout','carbine']){
      await game.getByRole('combobox',{name:'Weapon'}).selectOption(id);
      models.add(await frame());
    }
    assert.equal(models.size,5);
    const straight=await frame();
    await preview.press('ArrowRight');
    assert.notEqual(await frame(),straight,'orbiting changes the actual rendered perspectives');
    await game.getByRole('button',{name:'Reset view',exact:true}).click();
    assert.equal(await frame(),straight);
    const rect=await preview.boundingBox();
    assert.ok(rect&&rect.width>160);
    await page.mouse.move(rect.x+rect.width*.40,rect.y+rect.height*.5);
    await page.mouse.down();
    await page.mouse.move(rect.x+rect.width*.62,rect.y+rect.height*.62,{steps:6});
    await page.mouse.up();
    assert.notEqual(await frame(),straight,'drag rotates the model');
    if(process.env.RELAY_ART)await game.screenshot({path:process.env.RELAY_ART.replace('.png','-3d-loadout.png')});
    console.log('PASS the same 3D weapon can be rotated with drag and keyboard, then reset.');

    await game.getByRole('button',{name:'Back',exact:true}).click();
    if(process.env.RELAY_ART) await game.screenshot({path:process.env.RELAY_ART.replace('.png','-menu.png')});
    await game.getByRole('button',{name:'Play Practice',exact:true}).click();
    assert.equal(await game.getByRole('combobox').count(),0);
    assert.equal(await game.getByRole('button',{name:'Settings'}).count(),0);
    active=true;
    const soundsBefore=await page.evaluate(()=>window.__relaySamples);
    await canvas.press('f');
    await game.getByText(/^1\/5 targets/).waitFor();
    await page.waitForFunction(before=>window.__relaySamples>before,soundsBefore);
    console.log('PASS explicit settings test and real tag playback use local Web Audio.');
    await page.keyboard.down('w');await page.waitForTimeout(380);await page.keyboard.up('w');
    assert.notEqual(await canvas.evaluate(node=>node.toDataURL()),before);
    if(process.env.RELAY_ART) await game.screenshot({path:process.env.RELAY_ART.replace('.png','-playing.png')});
    if(process.env.RELAY_CONTEXT_LOSS==='1'){
      assert.equal(await canvas.getAttribute('data-renderer'),'webgl2');
      await page.evaluate(()=>window.__relayLoseContext());
      await page.waitForFunction(()=>document.querySelector('canvas[aria-label="Practice field"]')?.dataset.renderer==='canvas2d');
      await game.getByText(/^1\/5 targets/).waitFor();
      console.log('PASS graphics context loss switches to Canvas without resetting the round.');
    }
    await canvas.press('Escape');
    await game.getByRole('heading',{name:'Paused'}).waitFor();
    assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false);
    await game.getByRole('button',{name:'Controls',exact:true}).click();
    await game.getByText('Escape or tap Menu').waitFor();
    await game.getByRole('button',{name:'Back',exact:true}).click();
    await game.getByRole('button',{name:'Resume'}).click();
    assert.equal(await game.getByRole('heading',{name:'Paused'}).count(),0);
    await canvas.press('Escape');
    await game.getByRole('button',{name:'Settings',exact:true}).click();
    await game.getByRole('button',{name:'Controls',exact:true}).click();
    await game.getByRole('checkbox',{name:'Capture mouse on Play or Resume'}).check();
    await game.getByRole('button',{name:'Back',exact:true}).click();
    await game.getByRole('button',{name:'Resume'}).click();
    await page.waitForFunction(()=>document.pointerLockElement?.tagName==='CANVAS'||
      document.body.textContent.includes('Mouse capture unavailable.'));
    if(await page.evaluate(()=>document.pointerLockElement?.tagName==='CANVAS')){
      await page.evaluate(()=>document.exitPointerLock());
      await game.getByRole('heading',{name:'Paused'}).waitFor();
    }else await canvas.press('Escape');
    await game.getByRole('button',{name:'Settings',exact:true}).click();
    await game.getByRole('button',{name:'Controls',exact:true}).click();
    await game.getByRole('checkbox',{name:'Capture mouse on Play or Resume'}).uncheck();
    await game.getByRole('button',{name:'Back',exact:true}).click();
    await game.getByRole('button',{name:'Resume'}).click();
    assert.equal(gameTraffic.length,0);
    assert.ok(modules.length>0);
    assert.deepEqual(errors,[]);
    if(process.env.RELAY_CAPTURE) await page.screenshot({path:process.env.RELAY_CAPTURE});
    if(process.env.RELAY_FRAMES){
      await canvas.focus();
      const f=process.env.RELAY_FRAMES;fs.mkdirSync(f,{recursive:true});
      for(let i=0;i<60;i++){
        if(i===4)await page.keyboard.down('a');
        if(i===12){await page.keyboard.up('a');await page.keyboard.down('w');}
        if(i===28)await page.keyboard.up('w');
        if(i===33)await page.keyboard.press('f');
        const data=await canvas.evaluate(node=>node.toDataURL('image/png').split(',')[1]);
        fs.writeFileSync(path.join(f,String(i).padStart(3,'0')+'.png'),Buffer.from(data,'base64'));
        await page.waitForTimeout(76);
      }
    }
    await canvas.press('Escape');
    await game.getByRole('button',{name:'Return to Main Menu',exact:true}).click();
    await game.getByRole('button',{name:'Return to Activity Lobby',exact:true}).click();
    const lobby=page.getByRole('dialog',{name:'Activities',exact:true});
    await lobby.waitFor();
    assert.equal(ctx.pages().length,1);
    await lobby.getByText('Open in a separate window').click();
    const opened=ctx.waitForEvent('page');
    await lobby.getByRole('button',{name:'Pop out Relay'}).click();
    const popup=await opened;
    const external=popup.getByRole('region',{name:'Relay',exact:true});
    await external.getByRole('button',{name:'Play Practice',exact:true}).waitFor();
    assert.equal(await popup.evaluate(()=>window.opener===null),true);
    const dismissed=popup.waitForEvent('close');
    try{await external.getByRole('button',{name:'Return to Activity Lobby'}).click();}
    catch(error){if(!popup.isClosed())throw error;}
    await dismissed;
    assert.equal(page.url(),url);
    await ctx.close();

    const [mobile,phone]=await context(devices['iPhone 13']);
    await phone.addInitScript(()=>{Object.defineProperty(Element.prototype,'requestFullscreen',{value:undefined,configurable:true});});
    await phone.goto(url);
    await phone.getByRole('button',{name:'Activities',exact:true}).tap();
    await phone.getByRole('button',{name:'Open Relay',exact:true}).tap();
    const handheld=phone.getByRole('region',{name:'Relay',exact:true});
    await handheld.getByText('Rotate your phone to landscape to play.').waitFor();
    assert.ok(await handheld.getByRole('button',{name:'Play Practice',exact:true}).isDisabled());
    await phone.setViewportSize({width:844,height:390});
    await handheld.getByRole('button',{name:'Fullscreen',exact:true}).tap();
    await phone.waitForFunction(()=>document.querySelector('[data-game-viewport]')?.getAttribute('data-display')==='expanded');
    assert.ok(await handheld.evaluate(node=>node.getBoundingClientRect().width>=innerWidth-1&&node.getBoundingClientRect().height>=innerHeight-1));
    await handheld.getByRole('button',{name:'Settings',exact:true}).tap();
    await handheld.getByRole('button',{name:'Controls',exact:true}).tap();
    const mirror=handheld.getByRole('checkbox',{name:'Left-handed touch controls'});
    assert.equal(await mirror.isChecked(),false);
    await mirror.check();
    await phone.reload();
    await phone.getByRole('button',{name:'Activities',exact:true}).tap();
    await phone.getByRole('button',{name:'Open Relay',exact:true}).tap();
    await handheld.getByRole('button',{name:'Settings',exact:true}).tap();
    await handheld.getByRole('button',{name:'Controls',exact:true}).tap();
    assert.equal(await mirror.isChecked(),true);
    await handheld.getByRole('button',{name:'Back',exact:true}).tap();
    await handheld.getByRole('button',{name:'Fullscreen',exact:true}).tap();
    await phone.waitForFunction(()=>document.querySelector('[data-game-viewport]')?.getAttribute('data-display')==='expanded');
    await handheld.getByRole('button',{name:'Loadout',exact:true}).tap();
    const mobilePreview=handheld.getByRole('img',{name:/interactive 3D preview/});
    await mobilePreview.waitFor();
    assert.ok(await mobilePreview.evaluate(node=>node.getBoundingClientRect().width<=innerWidth));
    const mobileView=()=>mobilePreview.evaluate(async node=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return node.toDataURL();
    });
    const still=await mobileView();
    await handheld.getByRole('button',{name:'Rotate right',exact:true}).tap();
    assert.notEqual(await mobileView(),still);
    await handheld.getByRole('button',{name:'Back',exact:true}).tap();
    await handheld.getByRole('button',{name:'Play Practice',exact:true}).tap();
    const fire=await handheld.getByRole('button',{name:'Fire',exact:true}).boundingBox();
    const move=await handheld.getByRole('button',{name:'Move forward',exact:true}).boundingBox();
    assert.ok(fire&&move&&fire.x+fire.width<move.x,'actions are on the left and movement is on the right');
    assert.ok(move.height>=44&&fire.height>=44,'touch targets remain reachable');
    console.log('PASS left-handed controls persist after reload, swap sides, and retain 44px touch targets.');
    const field=handheld.getByLabel('Practice field');
    assert.ok(await field.evaluate(node=>node.width*node.height<140000));
    assert.equal(await phone.getByRole('button',{name:'Back to latest',exact:false}).count(),0);
    assert.equal(await field.evaluate(node=>getComputedStyle(node).userSelect),'none');
    assert.equal(await field.evaluate(node=>!node.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))),true);
    await field.evaluate(node=>{
      const options={bubbles:true,cancelable:true,pointerType:'touch',pointerId:45,clientY:120};
      node.dispatchEvent(new PointerEvent('pointerdown',{...options,clientX:120}));
      node.dispatchEvent(new PointerEvent('pointermove',{...options,clientX:131}));
      node.dispatchEvent(new PointerEvent('pointerup',{...options,clientX:131}));
    });
    await handheld.getByText(/^0\/5 targets/).waitFor();
    await field.tap();
    await handheld.getByText(/^1\/5 targets/).waitFor();
    await handheld.getByRole('button',{name:'Menu',exact:true}).tap();
    await handheld.getByRole('heading',{name:'Paused'}).waitFor();
    await handheld.getByRole('button',{name:'Exit fullscreen',exact:true}).tap();
    await phone.waitForFunction(()=>document.querySelector('[data-game-viewport]')?.getAttribute('data-display')==='embedded');
    await handheld.getByRole('button',{name:'Resume'}).tap();
    await phone.setViewportSize({width:390,height:844});
    await handheld.getByText('Rotate your phone to landscape to play.').waitFor();
    await phone.setViewportSize({width:844,height:390});
    await handheld.getByRole('heading',{name:'Paused'}).waitFor();
    await handheld.getByRole('button',{name:'Resume'}).tap();
    if(process.env.RELAY_MOBILE)await handheld.screenshot({path:process.env.RELAY_MOBILE});
    await mobile.close();
    const [standalone,direct]=await context({viewport:{width:1440,height:900}});
    await direct.goto(url+'/relay/practice');
    await direct.getByRole('region',{name:'Relay',exact:true}).getByRole('button',{name:'Play Practice',exact:true}).waitFor();
    await standalone.close();
    console.log('PASS the direct channel-scoped Practice route loads.');
    console.log('PASS embedded menus, graphics and loadout, pause/resume with no solo game writes, optional popout, iOS-style expanded fallback, no selection, touch drag, tap to fire and rotate.');
  } finally {if(browser) await browser.close(); await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
