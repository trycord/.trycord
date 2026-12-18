const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.join(__dirname,'../../..'), port=Number(process.env.QA_PORT||5515);
const base='http://127.0.0.1:'+port, shots=process.env.QA_SCREENSHOTS||'/tmp/trycord-focus-qa';
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const server=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:base,TRYCORD_API_URL:base,ADMIN_USERNAMES:'fixture_focus',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    await fs.mkdir(shots,{recursive:true});
    const owner=await registerUser(server,'fixture_focus'), peer=await registerUser(server,'fixture_starlight');
    assert.equal((await owner.put('/api/admin/settings',{'features.personalSpaces':true,'content.discovery':true})).status,200);
    assert.equal((await peer.patch('/api/users/me',{displayName:'Cinder Vale',bio:'A fixture profile for local layout tests.',decoration:'ember'})).status,200);
    assert.equal((await peer.put('/api/users/me/personal-space',{version:1,layout:'stack',palette:'obsidian',widgets:[
      {id:'public',kind:'text',title:'Night shift',content:'We play Bridge on Fridays.',audience:'public'},
      {id:'private',kind:'text',title:'Private note',content:'Do not render this to visitors.',audience:'private'},
    ]})).status,200);
    const dm=(await owner.post('/api/dms',{userId:peer.user.id})).data;
    assert.ok(dm.id);
    for(let i=0;i<30;i++)assert.ok((await owner.post('/api/dms/'+dm.id+'/messages',{content:'Layout fixture '+i})).status<300);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-dev-shm-usage']});
    for(const [name,viewport] of [['desktop',{width:1440,height:900}],['phone',{width:390,height:844}],['ultrawide',{width:2560,height:1080}]]){
      const ctx=await browser.newContext(name==='phone'?{...devices['iPhone 13'],viewport,deviceScaleFactor:1}:{viewport});
      try{
        await ctx.route(u=>u.origin!==base,r=>r.abort());
        await ctx.addInitScript(({base,token})=>{
          localStorage.setItem('trycord.backendUrl',base);
          localStorage.setItem('trycord.token.'+base,token);
        },{base,token:owner.token});
        const p=await ctx.newPage();p.setDefaultTimeout(18000);
        const dmUrl=base+'/app/dms/'+dm.id;
        await p.goto(dmUrl);
        const avatar=p.getByRole('link',{name:/View .* profile/}).first();
        const composer=p.locator('.tb-composer-input');
        await composer.fill('Draft stays in chat');
        const timeline=p.locator('.tb-convo-scroll');
        await timeline.evaluate(node=>{node.scrollTop=Math.min(80,node.scrollTop);});
        const before=await timeline.evaluate(node=>node.scrollTop);
        await avatar.focus();
        if(name==='phone')await avatar.tap();else await avatar.press('Enter');
        const dialog=p.getByRole('dialog',{name:'Member profile',exact:true});
        await dialog.getByRole('heading',{name:'Cinder Vale'}).waitFor();
        assert.equal(await dialog.getByText('We play Bridge on Fridays.').count(),0);
        const compact=await dialog.boundingBox();
        await p.screenshot({path:path.join(shots,name+'-profile-compact.png')});
        const expand=dialog.getByRole('button',{name:'Expand profile'});
        if(name==='phone')await expand.tap();else await expand.press('Enter');
        await dialog.getByText('We play Bridge on Fridays.').waitFor();
        await p.waitForFunction(()=>document.activeElement?.textContent==='Cinder Vale');
        assert.equal(await dialog.getByText('Private note').count(),0);
        assert.equal(p.url(),dmUrl);
        assert.equal(await composer.inputValue(),'Draft stays in chat');
        assert.equal(ctx.pages().length,1);
        const box=await dialog.boundingBox(); assert.ok(box);
        if(name==='phone'){
          assert.ok(Math.abs((box.y+box.height)-viewport.height)<=1&&box.width===viewport.width,'mobile profile uses the bottom sheet');
        }else{
          assert.ok(Math.abs(box.x+box.width/2-viewport.width/2)<3&&box.width<=840&&box.width>compact.width,'desktop profile centered on window');
          assert.ok(box.y>20&&box.height<viewport.height);
        }
        await p.screenshot({path:path.join(shots,name+'-profile-popup.png')});
        if(name==='phone')await dialog.getByRole('button',{name:'Close',exact:true}).tap();else await p.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        await p.waitForFunction(()=>document.activeElement?.classList.contains('tb-dm-chat-person'));
        assert.equal(await composer.inputValue(),'Draft stays in chat');
        assert.ok(Math.abs((await timeline.evaluate(node=>node.scrollTop))-before)<=2);
        if(name==='desktop'){
          const sender=p.locator('a.tb-msg-profile-link').first();
          await sender.focus();
          await sender.press('Enter');
          await dialog.getByRole('heading',{name:'fixture_focus',exact:true}).waitFor();
          await p.keyboard.press('Escape');
          await dialog.waitFor({state:'hidden'});
          assert.equal(p.url(),dmUrl);
        }
        // Direct deep links still work, while normal in-app profile clicks are modal.
        await p.goto(base+'/app/users/'+peer.user.id);
        await p.getByRole('heading',{name:'Cinder Vale'}).waitFor();
        assert.equal(await p.getByRole('dialog',{name:'Member profile',exact:true}).count(),0);

        await p.goto(base+'/app/settings/themes');
        const seam=p.getByRole('switch',{name:'Ambient seam lighting'});
        await seam.waitFor();
        const seamStyle=p.locator('.tc-workspace-seam');
        assert.equal(await seamStyle.evaluate(node=>getComputedStyle(node).display),'block');
        await seam.uncheck();
        assert.equal(await seamStyle.evaluate(node=>getComputedStyle(node).display),'none');
        await p.goto(dmUrl);
        assert.equal(await seamStyle.evaluate(node=>getComputedStyle(node).display),'none');
        await p.goto(base+'/app/settings/themes');
        assert.ok(!(await seam.isChecked()));
        await seam.check();
        await p.goto(dmUrl);
        assert.equal(await seamStyle.evaluate(node=>getComputedStyle(node).display),'block');
        assert.equal(await p.locator('.tb-msg-line').count(),30,'messages remain separately addressable');
        await p.screenshot({path:path.join(shots,name+'-workspace-seam.png')});
        await p.goto(base+'/app/search');
        const shell=p.locator('.tb-workspace');
        const stage=shell.locator('main#stage');
        const routeMode=()=>shell.getAttribute('data-workspace-layout');
        await stage.waitFor();
        assert.equal(await routeMode(),'open');
        assert.equal(await p.locator('.tb-column').count(),0);
        if(name!=='phone'){
          const desktopNav=p.getByRole('navigation',{name:'Workspace destinations'});
          await desktopNav.getByRole('link',{name:'Discover',exact:true}).click();
          await p.waitForURL(/\/discover$/);
          assert.equal(await routeMode(),'open');
          assert.ok((await stage.boundingBox()).width>viewport.width-28);
          await p.screenshot({path:path.join(shots,name+'-open-discover.png')});
          await desktopNav.getByRole('link',{name:'Messages',exact:true}).click();
          await p.waitForURL(/\/dms$/);
          assert.equal(await routeMode(),'contextual');
          assert.equal(await p.getByRole('complementary',{name:'This place',exact:true}).count(),1);
          await p.goto(base+'/app/settings/profile');
          await p.getByRole('complementary',{name:'Settings sections',exact:true}).waitFor();
          assert.equal(await routeMode(),'settings');
        }
        assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),viewport.width);
        console.log('PASS',name,'in-place popup, preserved draft and scroll, back/focus, private widget hidden, route layout');
      }finally{await ctx.close();}
    }
  }finally{await browser?.close();await server.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
