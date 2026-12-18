const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.join(__dirname,'../../..'),port=Number(process.env.QA_PORT||5518),base='http://127.0.0.1:'+port;
const shots=process.env.QA_SCREENSHOTS||'/tmp/trycord-emberframe-qa';
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
 const server=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),TRYCORD_PUBLIC_URL:base,TRYCORD_API_URL:base,
   ADMIN_USERNAMES:'fixture_emberframe',COMMUNITY_DISCOVERY_ENABLED:'on',VOICE_VIDEO_ENABLED:'true',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_HOST:'127.0.0.1',TRYCORD_TURN_PORT:String(port+4000)}});
 let browser;
 try {
  await fs.mkdir(shots,{recursive:true});
  const owner=await registerUser(server,'fixture_emberframe'),peer=await registerUser(server,'fixture_orbit');
  assert.equal((await owner.put('/api/admin/settings',{'features.personalSpaces':true,'content.discovery':true,'activities.bridgeSolo':true,'activities.velocitySolo':true,'activities.andromedaSolo':true})).status,200);
  assert.equal((await peer.patch('/api/users/me',{displayName:'Cinder Vale',bio:'Designing quiet spaces for good conversations.',decoration:'ember'})).status,200);
  assert.equal((await peer.put('/api/users/me/personal-space',{version:1,layout:'grid',palette:'obsidian',widgets:[
    {id:'public',kind:'text',title:'Night shift',content:'We play Bridge on Fridays.',audience:'public'},
    {id:'private',kind:'text',title:'Private note',content:'Do not show this to visitors.',audience:'private'},
  ]})).status,200);
  const place=(await owner.post('/api/servers',{name:'Emberframe Lab'})).data;
  const community=place.serverId;
  assert.ok(community);
  if(process.env.QA_SOCIAL==='1'){
    assert.equal((await peer.post('/api/servers/join/'+place.joinCode,{})).status,200);
    assert.equal((await owner.patch('/api/users/me',{displayName:'Mira Chen'})).status,200);
  }
  const voice=(await owner.post('/api/servers/'+community+'/channels',{name:'Listening room',type:'voice'})).data.id;
  const text=(await owner.post('/api/servers/'+community+'/channels',{name:'workshop',type:'text'})).data.id;
  assert.ok(voice&&text);
  const communityApi='/api/servers/'+community;
  assert.equal((await owner.patch(communityApi,{isPublic:true,isDiscoverable:true,description:'A test community for shared projects and game nights.'})).status,200);
  const template=(await owner.get(communityApi+'/template')).data;
  assert.equal((await owner.put(communityApi+'/template',{title:'Small community starter',summary:'A starting layout for a team or friend group.',fingerprint:template.fingerprint})).status,200);
  const dm=(await owner.post('/api/dms',{userId:peer.user.id})).data;
  for(let i=0;i<46;i++){
    const result=await (i % 2===0 ? owner : peer).post('/api/dms/'+dm.id+'/messages',{content:'Workspace sample '+i});
    assert.ok(result.status<300,JSON.stringify(result.data));
  }
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-dev-shm-usage','--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const modes=[['desktop',{width:1440,height:940}],['mobile',{width:390,height:844}],['compact',{width:1000,height:750}],['ultrawide',{width:2560,height:1080}]];
  for(const [name,viewport] of modes){
   if(process.env.QA_ONLY&&!process.env.QA_ONLY.split(',').includes(name))continue;
   const mobile=name==='mobile', screenshots=name==='desktop'||mobile;
   const context=await browser.newContext(mobile?{...devices['iPhone 13'],viewport,deviceScaleFactor:1}:{viewport});
   try{
    await context.route(url=>url.origin!==base,r=>r.abort());
    await context.addInitScript(({base,token})=>{
      localStorage.setItem('trycord.backendUrl',base);localStorage.setItem('trycord.token.'+base,token);
    },{base,token:owner.token});
    const p=await context.newPage();p.setDefaultTimeout(12500);
    p.on('pageerror',err=>console.warn('Browser error:',err.message));
    p.on('console',msg=>{if(msg.type()==='error')console.warn('Console:',msg.text().slice(0,800));});
    const goto=async(url)=>{const response=await p.goto(base+url);assert.equal(response?.status(),200,url)};
    const active=async kind=>{try {await p.locator('[data-workspace="'+kind+'"]').first().waitFor();} catch(err){console.error(p.url(),(await p.locator('body').innerText()).slice(0,2000));throw err;}};
    const snap=async label=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),name+' '+label+' page overflow');
      if(screenshots)await p.screenshot({path:path.join(shots,name+'-'+label+'.png'),animations:'disabled'});};
    const dmPath='/app/dms/'+dm.id,voicePath='/app/server/'+community+'/channel/'+voice;
    await goto(dmPath);
    await active('messaging');
    assert.equal(await p.locator('.eg-glow-window').count(),0,'no decorative glow in messages');
    const composer=p.locator('.tb-composer-input'); await composer.fill('Draft survives the workspace');
    const timeline=p.locator('.tb-convo-scroll');
    await p.getByText('Workspace sample 45',{exact:true}).waitFor();
    await timeline.evaluate(node=>{node.scrollTop=70;});
    await p.getByRole('button',{name:/Back to latest/}).waitFor();
    const original=await timeline.evaluate(node=>node.scrollTop);
    if(mobile)await composer.blur();
    await snap('messaging');
    const avatar=p.getByRole('link',{name:/View .* profile/}).first(); await avatar.click();
    const popup=p.getByRole('dialog',{name:'Member profile',exact:true});
    await popup.getByRole('heading',{name:'Cinder Vale'}).waitFor();
    assert.equal(p.url(),base+dmPath);
    await snap('profile-popup');
    await popup.getByRole('link',{name:'Open full profile'}).click();
    await active('profile');
    await p.getByText('We play Bridge on Fridays.').waitFor();
    assert.equal(await p.getByText('Private note').count(),0);
    assert.equal(await p.locator('.tb-column').count(),0);
    await p.locator('.p9-profile-banner .eg-glow-gradient').waitFor();
    await snap('personal-space');
    await p.goBack();
    await p.waitForURL(base+dmPath);
    assert.equal(await composer.inputValue(),'Draft survives the workspace');
    await p.getByRole('button',{name:/Back to latest/}).waitFor();
    assert.ok(Math.abs((await timeline.evaluate(node=>node.scrollTop))-original)<8,'message position restored');
    await p.goForward();await active('profile');
    await goto('/app/discover');await active('discovery');await p.getByRole('heading',{name:'Discover',exact:true}).waitFor();
    assert.equal(await p.locator('.tb-column').count(),0);await p.getByText('Emberframe Lab',{exact:true}).first().waitFor();await snap('discover');
    await p.getByRole('link',{name:'Free templates'}).click();await active('marketplace');
    await p.getByRole('heading',{name:'Template marketplace',exact:true}).waitFor();
    await p.getByRole('heading',{name:'Small community starter'}).waitFor();await snap('marketplace');
    await goto('/app/settings/profile');await active('settings');
    await p.getByRole('heading',{name:'Profile',exact:true}).waitFor();
    assert.equal(await p.locator('.tb-rail').count(),0);
    await snap('settings');
    await p.getByRole('link',{name:'Open Profile Studio'}).click();await active('studio');
    await p.getByRole('heading',{name:'Profile Studio'}).waitFor();
    if(mobile)await p.getByRole('button',{name:'Components',exact:true}).first().click();
    await p.getByRole('button',{name:'Add text'}).first().waitFor();
    await snap('studio');
    if(screenshots){
      await goto('/app/settings/appearance');await active('settings');
      const light=p.getByLabel('Workspace illumination');
      const current=()=>p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--eg-ambient-strength').trim());
      await light.selectOption('off');assert.equal(await current(),'0%');
      await light.selectOption('high');assert.equal(await current(),'17%');
      await light.selectOption('auto');
      const halo=await p.locator('.tc-workspace-seam').boundingBox();
      assert.equal(halo.height,14,'workspace light is restricted to the upper edge');
      await p.getByRole('group',{name:'Emberglass material previews'}).scrollIntoViewIfNeeded();
      if(process.env.QA_FROST==='1'){
        await p.locator('input[name="appearance-preset"][value="frost"]').check();
        await p.reload();await active('settings');
        assert.equal(await p.locator('html').getAttribute('data-appearance-preset'),'frost');
        assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
      }
      await snap('materials');
    }
    await goto('/app/admin');await active('administration');
    await p.locator('.ta-console').waitFor();await snap('administration');
    await goto('/developers/console/applications');
    await p.getByRole('heading',{name:'Applications',exact:true}).waitFor();await snap('developer');
    await goto(voicePath);await active('voice');
    const titleBar=p.getByRole('region',{name:'Call stage'}).getByRole('heading',{name:'In the room',exact:true});
    await titleBar.waitFor();
    assert.ok(await titleBar.evaluate(node=>{const r=node.getBoundingClientRect();return !document.elementsFromPoint(r.x+3,r.y+3).some(el=>el.matches('.eg-glow-window'));}),'backdrop does not catch input');
    await p.getByRole('button',{name:'Join Listening room'}).click();
    await p.getByRole('button',{name:'Leave',exact:true}).waitFor();
    assert.equal(await p.getByRole('button',{name:/Back to latest/}).count(),0);
    const glow=p.locator('.tc-call-room > .eg-glow-window[data-placement=stage]');
    await glow.waitFor();
    const backdrop=await glow.boundingBox();
    assert.deepEqual(backdrop,{x:0,y:0,width:viewport.width,height:viewport.height},'visualizer covers the full viewport');
    assert.equal(await glow.evaluate(node=>getComputedStyle(node).pointerEvents),'none');
    const waitEnergy=quiet=>p.waitForFunction(quiet=>{
      const level=Number(document.querySelector('.tc-call-room > .eg-glow-window')?.style.getPropertyValue('--eg-call-energy'));
      return quiet ? level===0 : level>0;
    },quiet);
    assert.equal(await glow.getAttribute('aria-hidden'),'true');
    const gradient=glow.locator('.eg-glow-gradient');
    assert.equal(await glow.locator('svg,canvas').count(),0,'no drawn flame shape');
    assert.equal(await glow.locator('.eg-glow-spark').count(),0,'ambient stage has no visible particles');
    assert.match(await gradient.evaluate(node=>getComputedStyle(node).backgroundImage),/radial-gradient/);
    const glowFilter=()=>gradient.evaluate(node=>getComputedStyle(node).filter);
    const flameColor=await glow.evaluate(node=>getComputedStyle(node).getPropertyValue('--eg-flame-base').trim());
    assert.equal(flameColor.toLowerCase(),process.env.QA_FROST==='1'?'#50bde9':'#ff4d24');
    assert.equal(await glowFilter(),'none','no full-screen blur');
    assert.equal(await gradient.evaluate(node=>getComputedStyle(node,'::after').content),'none','no CSS spotlight');
    await waitEnergy(false);
    const speaking=p.locator('.tb-call-person-tile[data-audible-speaker="true"]');
    await speaking.first().waitFor();
    assert.match(await speaking.first().locator('.tc-call-portrait').evaluate(node=>getComputedStyle(node,'::before').backgroundImage),/radial-gradient/);
    await p.waitForFunction(()=>getComputedStyle(document.querySelector('.tc-call-room .eg-glow-gradient')).transform!=='none');
    const animatedOpacity=await gradient.evaluate(node=>Number(getComputedStyle(node).opacity));
    assert.ok(animatedOpacity>.70,'room sound lifts the ambient glow');
    await p.emulateMedia({reducedMotion:'reduce'});
    assert.ok(await gradient.isVisible(),'reduced motion retains the static glow');
    assert.equal(await gradient.evaluate(node=>getComputedStyle(node).transform),'none');
    await p.emulateMedia({reducedMotion:'no-preference'});
    const deck=p.getByRole('region',{name:'Call controls'});
    const sizes=await deck.locator('.tc-call-controls > button').evaluateAll(nodes=>nodes.map(node=>{
      const rect=node.getBoundingClientRect();return [Math.round(rect.width),Math.round(rect.height),getComputedStyle(node).borderRadius];
    }));
    assert.ok(sizes.length>=3&&sizes.every(size=>size[1]>=44&&size.reduce((ok,n,i)=>ok&&(typeof n==='number'?Math.abs(n-sizes[0][i])<=1:n===sizes[0][i]),true)),'call controls use uniform sizing');
    const mic=deck.getByRole('button',{name:'Mute microphone'});
    const muted=await mic.getAttribute('aria-pressed');
    await mic.click();
    assert.notEqual(await mic.getAttribute('aria-pressed'),muted,'mute control changes actual session state');
    await waitEnergy(true);
    await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.tc-call-room .eg-glow-gradient')).opacity)<=.701);
    await mic.click();
    await waitEnergy(false);
    const devices=deck.locator('details');
    assert.equal(await devices.getAttribute('open'),null,'device configuration stays out of the call stage by default');
    await devices.locator('summary').click();
    await p.waitForFunction(()=>document.querySelector('.tc-call-devices')?.open === true);
    await deck.getByRole('combobox',{name:'Microphone',exact:true}).waitFor();
    await devices.locator('summary').click();
    if(process.env.QA_SOCIAL==='1'){
      const second=await browser.newContext({viewport});
      try{
        await second.route(url=>url.origin!==base,r=>r.abort());
        await second.addInitScript(({base,token})=>{
          localStorage.setItem('trycord.backendUrl',base);localStorage.setItem('trycord.token.'+base,token);
        },{base,token:peer.token});
        const peerPage=await second.newPage();peerPage.setDefaultTimeout(12500);
        await peerPage.goto(base+voicePath);
        await peerPage.getByRole('button',{name:'Join Listening room'}).click();
        await peerPage.getByRole('button',{name:'Leave',exact:true}).waitFor();
        await p.getByRole('list',{name:'Voice participants'}).getByText('Cinder Vale',{exact:true}).waitFor({timeout:15000});
        if(process.env.QA_REMOTE==='1'){
          await p.bringToFront();
          await mic.click();
          await p.waitForFunction(()=>Array.from(document.querySelectorAll('audio')).some(el=>el.srcObject && !el.paused),null,{timeout:20000});
          await waitEnergy(false);
          const deafen=deck.getByRole('button',{name:'Turn off room audio'});
          await deafen.click();
          await waitEnergy(true);
          await deafen.click();
          await waitEnergy(false);
          await mic.click();
          console.log('PASS remote playback drives the visualizer; deafen removes it');
        }

        await snap('voice');
        await peerPage.getByRole('button',{name:'Leave',exact:true}).click();
      }finally{await second.close();}
    }else await snap('voice');
    if(process.env.QA_EMBER_CLIP === '1' && mobile){
      const frames=path.join(shots,'glow-frames');await fs.mkdir(frames,{recursive:true});
      for(let frame=0;frame<40;frame++){
        if(frame===8 || frame===22) await mic.click();
        await p.screenshot({path:path.join(frames,String(frame).padStart(3,'0')+'.png')});
        await p.waitForTimeout(68);
      }
    }
    await (mobile ? p.getByRole('navigation',{name:'Mobile shortcuts'}) : p.getByRole('banner',{name:'Command bar'})).getByRole('link',{name:'Search',exact:true}).click();
    await p.getByRole('heading',{name:'Search',exact:true}).waitFor();
    assert.equal(await glow.count(),0,'visualizer unmounts while call continues');
    await p.getByRole('link',{name:'Return to active voice call'}).click();await active('voice');
    await p.getByRole('button',{name:'Leave',exact:true}).waitFor();
    await p.getByRole('button',{name:'Leave',exact:true}).click();
    await goto('/app/server/'+community+'/channel/'+text);await active('messaging');
    if(name==='desktop'||name==='ultrawide'){
      const channel=p.getByRole('separator',{name:'Channel navigation width'});
      await channel.press('ArrowRight');assert.equal(await channel.getAttribute('aria-valuenow'),'260');
      const inspector=p.getByRole('separator',{name:'Inspector width'});
      await inspector.press('ArrowLeft');assert.equal(await inspector.getAttribute('aria-valuenow'),'276');
      await p.getByRole('button',{name:'Hide members'}).click();
      assert.equal(await p.getByRole('complementary',{name:'Details',exact:true}).count(),0);
    }
    await goto('/app/home/activities');await active('activities');await p.getByRole('heading',{name:'Activities',exact:true}).waitFor();
    await p.getByRole('link',{name:/Open Andromeda|Play Andromeda/}).first().waitFor();
    await p.waitForFunction(()=>{const img=document.querySelector('.ef-activity-feature img');return img?.complete&&img.naturalWidth===624;});
    await snap('activities');
    await p.getByRole('link',{name:/Open Andromeda|Play Andromeda/}).first().click();
    const game=p.getByRole('dialog',{name:'Andromeda game viewport'});await game.waitFor();
    assert.equal(await p.getByRole('banner',{name:'Command bar'}).count(),0);
    const rect=await game.boundingBox(); assert.ok(rect&&rect.width===viewport.width&&rect.height===viewport.height);
    await game.getByRole('button',{name:'Start campaign',exact:true}).click();
    await game.getByLabel('Campaign date').waitFor();
    await game.locator('canvas').first().waitFor();
    await snap('game');
    await p.keyboard.press('Escape');
    await game.getByRole('button',{name:'Return to Trycord',exact:true}).click();
    await game.getByRole('button',{name:'Exit game',exact:true}).click();await active('activities');
    console.log('PASS',name,'workspaces, popover and full profile, draft and position, voice return, game viewport and exit');
   }finally{await context.close();}
  }
 }finally{await browser?.close();await server.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
