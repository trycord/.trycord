const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright-core');

async function run() {
  const root = path.join(__dirname, '../../..');
  const port = Number(process.env.QA_PORT || 5466);
  const local = 'http://127.0.0.1:' + port;
  const screenshots = process.env.QA_SCREENSHOTS || '/tmp/andromeda-standalone';
  const { startInstance, registerUser } = require(path.join(root, 'backend/tests/helpers/instance'));
  const instance = await startInstance({ port, env: {
    TRYCORD_APP_MOUNT: '/app',
    TRYCORD_CLIENT_DIR: path.join(root, 'frontend/dist'),
    TRYCORD_PUBLIC_URL: local,
    TRYCORD_API_URL: local,
    ADMIN_USERNAMES: 'fixture_stage',
  }});
  let browser;
  try {
    await fs.mkdir(screenshots, { recursive:true });
    const owner = await registerUser(instance, 'fixture_stage');
    const games=[
      ['Relay','Open Relay Missions','.tc-relay-page'],['Velocity','Open Velocity','.tc-velocity'],
      ['Bridge','Open Bridge','.tc-bridge'],['Andromeda','Open Andromeda','.tc-andromeda'],
      ['Containment','Open Containment','.tc-containment'],['Sovereign','Open Sovereign','.tc-sovereign'],
      ['Blackout','Open Blackout','.tc-blackout'],
    ];
    const flags=Object.fromEntries(['andromedaEnabled','andromedaSolo','relayMissions','bridgeSolo','velocitySolo',
      'containmentSolo','sovereignSolo','blackoutSolo'].map(k=>['activities.'+k,true]));
    assert.equal((await owner.put('/api/admin/settings',flags)).status,200);
    browser = await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const profiles = [
      ['desktop', {viewport:{width:1280,height:800}}],
      ['phone', {...devices['iPhone 13'], viewport:{width:390,height:844},deviceScaleFactor:1}],
      ['landscape', {...devices['iPhone 13'], viewport:{width:844,height:390},deviceScaleFactor:1}],
    ];
    for(const [name, profile] of profiles) {
      if(process.env.QA_PROFILE&&process.env.QA_PROFILE!==name)continue;
      const ctx = await browser.newContext({...profile,serviceWorkers:'block'});
      try {
        await ctx.route(u=>u.origin!==local,r=>r.abort());
        await ctx.addInitScript(({local,token,checkRetry})=>{
          localStorage.setItem('trycord.backendUrl',local);
          localStorage.setItem('trycord.token.'+local,token);
          window.__qaBlock3D=checkRetry;
          if(checkRetry)Object.defineProperty(navigator,'gpu',{configurable:true,value:undefined});
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function(type,opts,...args) {
            if(type==='webgl2'&&window.__qaBlock3D)return null;
            return original.call(this,type,type==='webgl2'?{...opts,preserveDrawingBuffer:true}:opts,...args);
          };
        },{local,token:owner.token,checkRetry:!!process.env.QA_RETRY_GPU});
        const page=await ctx.newPage();
        const errors=[];
        page.on('pageerror',error=>errors.push(error.message));
        page.setDefaultTimeout(20000);
        if(process.env.QA_HOST_CATALOG){
          for(const [title,launch,selector] of games){
            await page.goto(local+'/app/home/activities');
            await page.getByRole('link',{name:launch,exact:true}).click();
            const around=page.getByRole('dialog',{name:title+' game viewport'});
            const inside=around.locator(selector).first();
            await inside.waitFor();
            const bounds=await around.boundingBox();
            assert.ok(bounds);
            assert.deepEqual([bounds.x,bounds.y,bounds.width,bounds.height],[0,0,profile.viewport.width,profile.viewport.height]);
            assert.equal(await around.locator('.tc-activity-viewport-bar').count(),0);
            assert.equal(await around.evaluate((node,selector)=>[...node.querySelectorAll('button,input,select')]
              .filter(control=>!control.closest(selector)).length,selector),0);
            console.log('PASS host',name,title,'no outer game controls or launcher bar');
          }
          continue;
        }
        const game=page.getByRole('region',{name:'Andromeda activity'});
        const host=page.getByRole('dialog',{name:'Andromeda game viewport'});
        const button=name=>game.getByRole('button',{name,exact:true});
        const shot=namePart=>page.screenshot({path:path.join(screenshots,name+'-'+namePart+'.png'),timeout:25000});
        const chart=game.locator('.tc-andromeda-chart');
        const canvas=()=>chart.locator('canvas');
        const assertFull=async()=>{
          await canvas().waitFor();
          const result=await canvas().evaluate(el=>{
            const stage=el.closest('[aria-label="Andromeda activity"]');
            const host=el.closest('.tc-activity-viewport');
            const content=host.querySelector('.tc-activity-viewport-content');
            const bounds=el.getBoundingClientRect();
            const match=stage.getBoundingClientRect();
            return {
              nativeBar:!!host.querySelector('.tc-activity-viewport-bar'),
              outerScrolling:content.scrollHeight>content.clientHeight+1||content.scrollWidth>content.clientWidth+1,
              renderer:el.parentElement.dataset.renderer,
              x:bounds.x,y:bounds.y,w:bounds.width,h:bounds.height,
              stageX:match.x,stageY:match.y,stageW:match.width,stageH:match.height,
              centreHitsCanvas:document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)===el,
              leaks:[...host.querySelectorAll('button,input,select')].filter(n=>!stage.contains(n)).length,
            };
          });
          assert.deepEqual([result.x,result.y,result.w,result.h],[0,0,profile.viewport.width,profile.viewport.height]);
          assert.deepEqual([result.x,result.y,result.w,result.h],[result.stageX,result.stageY,result.stageW,result.stageH]);
          assert.equal(result.nativeBar,false);
          assert.equal(result.outerScrolling,false);
          assert.equal(result.centreHitsCanvas,true);
          assert.equal(result.leaks,0);
          assert.match(result.renderer,/^web(gl2|gpu)$/);
        };

        await page.goto(local+'/app/home/activities');
        await page.getByRole('link',{name:/andromeda/i}).first().click();
        await button('Start campaign').waitFor();
        await shot('01-menu');
        if(process.env.QA_VICTORY_BOUNDARY)await game.getByRole('spinbutton',{name:'Victory year'}).fill('2601');

        await button('Settings').click();
        await game.getByRole('combobox',{name:'3D render scale'}).selectOption('0.75');
        await shot('01b-settings');
        await button('Back to menu').click();

        await button('Start campaign').click();
        if(process.env.QA_RETRY_GPU){
          await button('Retry 3D view').waitFor();
          await button('Next month').click();
          await page.evaluate(()=>{window.__qaBlock3D=false;});
          await button('Retry 3D view').click();
          assert.match(await game.locator('.tc-andromeda-bar').innerText(),/2120\.02\.01/,'Retry must retain the current campaign');
          console.log('PASS GPU retry',name,'kept the campaign round');
        }
        await page.waitForFunction(()=>document.querySelector('.tc-andromeda-chart')?.dataset.renderer);
        await assertFull();
        const date=game.locator('time[aria-label="Campaign date"]');
        assert.equal(await date.textContent(),process.env.QA_RETRY_GPU?'2120.02.01':'2120.01.01');
        await button('Next day').click();
        assert.equal(await date.textContent(),process.env.QA_RETRY_GPU?'2120.02.02':'2120.01.02');
        const backingWidth=await canvas().evaluate(el=>el.width);
        assert.equal(backingWidth,Math.floor(profile.viewport.width*.75));
        await shot('02-galaxy');
        if(process.env.QA_COLONY) {
          if(await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();
          await button('Manage colony').click();
          const colony=game.getByRole('complementary',{name:'Colony management'});
          await colony.getByText('Population 8 / 12 housing').waitFor();
          await colony.getByRole('button',{name:/Build Agriculture/}).click();
          await colony.getByText(/Agriculture · System 001/).waitFor();
          await button('Next month').click();
          await button('Next month').click();
          await colony.getByRole('button',{name:/Build Agriculture \(1\)/}).waitFor();
          await colony.getByText(/Food \+6/).waitFor();
          await shot('02b-colony');
          await button('Close panel').click();
          if(name==='phone'&&await button('Outliner').getAttribute('aria-expanded')==='true')await button('Outliner').click();
          console.log('PASS colony',name,'paid build, occupied queue and delivered food');
        }

        const before=await canvas().evaluate(el=>el.toDataURL());
        await button('Orbit right').click();
        await page.waitForFunction(before=>document.querySelector('.tc-andromeda-chart canvas').toDataURL()!==before,before);
        const political=await canvas().evaluate(el=>el.toDataURL());
        await game.getByRole('combobox',{name:'Map mode'}).selectOption('survey');
        await page.waitForFunction(before=>document.querySelector('.tc-andromeda-chart canvas').toDataURL()!==before,political);
        await game.getByRole('combobox',{name:'Map mode'}).selectOption('political');
        await button('Open stellar system').click();
        await game.getByRole('img',{name:'3D stellar system'}).waitFor();
        await assertFull();
        await shot('03-stellar');
        if(await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();
        await game.getByRole('combobox',{name:'Visible system'}).waitFor();
        const round=game.locator('time[aria-label="Campaign date"]');
        const beforeAuto=await round.textContent();
        await game.getByRole('combobox',{name:'Speed'}).selectOption('20');
        await page.waitForFunction(before=>document.querySelector('time[aria-label="Campaign date"]').textContent!==before,beforeAuto);

        await button('Menu').click();
        const paused=await round.textContent();
        await page.waitForTimeout(500);
        assert.equal(await round.textContent(),paused,'Solo turns must stop while paused');
        assert.equal(await canvas().count(),1,'Pause must not discard the renderer');
        await shot('04-paused');
        await button('Settings').click();
        assert.equal(await game.getByRole('combobox',{name:'3D render scale'}).inputValue(),'0.75');
        await game.getByRole('combobox',{name:'3D render scale'}).selectOption('1');
        await button('Back to menu').click();
        await button('Resume').click();
        await page.waitForFunction(width=>document.querySelector('.tc-andromeda-chart canvas').width===width,profile.viewport.width);
        if(name==='phone'&&await button('Outliner').getAttribute('aria-expanded')==='true'){
          // The phone's explicit command sheet intentionally intercepts taps while open.
          await game.getByRole('combobox',{name:'Visible system'}).waitFor();
          await button('Outliner').click();
        }
        await assertFull();
        console.log('SIZE',name,backingWidth+' → '+profile.viewport.width+' backing pixels, CSS viewport unchanged');

        await game.getByRole('img',{name:'3D stellar system'}).waitFor();
        await button('Return to galaxy').click();
        await button('Next month').click();
        assert.match((await date.textContent())||'',/\.01$/);
        await button('Next day').click();
        const savedDate=await date.textContent();
        await button('Save').click();
        await game.getByText('Saved on this device.').waitFor();
        await button('Menu').click();
        await button('Return to Trycord').click();
        await button('Stay in Andromeda').click();
        await button('Return to Trycord').click();
        await shot('05-exit-confirmation');
        await button('Exit game').click();
        await page.waitForURL(/\/app\/home\/activities$/);
        assert.equal(await host.count(),0,'Exit must remove the game viewport');
        await page.getByRole('link',{name:'Open Andromeda',exact:true}).click();
        await button('Load local save').click();
        assert.equal(await date.textContent(),savedDate);
        if(process.env.QA_COLONY) {
          if(await button('Outliner').getAttribute('aria-expanded')==='false')await button('Outliner').click();
          await button('Manage colony').click();
          await game.getByRole('button',{name:/Build Agriculture \(1\)/}).waitFor();
          await button('Close panel').click();
        }
        console.log('PASS calendar',name,'daily steps, automatic speed, monthly boundary and saved day');
        if(process.env.QA_ERA_BOUNDARY){
          await button('Menu').click();
          // Alter only the disposable local fixture; the real loader validates and replays it.
          await page.evaluate(()=>{
            const key=Object.keys(localStorage).find(k=>/^trycord\.andromeda\.save\.1:/.test(k)&&!k.endsWith(':render-scale'));
            if(!key)throw Error('Missing fixture save');
            const fixture=JSON.parse(localStorage.getItem(key));
            localStorage.setItem(key,JSON.stringify({...fixture,round:3359,dayOfMonth:29,options:{...fixture.options,rivals:0},orders:[]}));
          });
          await button('Load local save').click();
          assert.equal(await date.textContent(),'2399.12.30');
          assert.equal(await game.getByLabel('Campaign era').textContent(),'Early game');
          await button('Next day').click();
          assert.equal(await date.textContent(),'2400.01.01');
          assert.equal(await game.getByLabel('Campaign era').textContent(),'Midgame');
          assert.equal(await button('Next month').isEnabled(),true);
          console.log('PASS era boundary',name,'2399.12.30 → 2400.01.01 with continuing play');
        }


        if(process.env.QA_VICTORY_BOUNDARY) {
          await button('Menu').click();
          // Advance a valid disposable save to just before its selected scoring date.
          await page.evaluate(()=>{
            const key=Object.keys(localStorage).find(k=>/^trycord\.andromeda\.save\.1:/.test(k)&&!k.endsWith(':render-scale'));
            const fixture=JSON.parse(localStorage.getItem(key));
            if(fixture.options.victoryYear!==2601)throw Error('Victory setting did not persist');
            localStorage.setItem(key,JSON.stringify({...fixture,round:(2601-2120)*12-1,dayOfMonth:29,
              options:{...fixture.options,rivals:0},orders:[]}));
          });
          await button('Load local save').click();
          assert.equal(await date.textContent(),'2600.12.30');
          assert.equal(await game.getByLabel('Campaign era').textContent(),'Late game');
          await button('Next day').click();
          assert.equal(await date.textContent(),'2601.01.01');
          await game.getByText('You lead the final standings.').waitFor();
          assert.equal(await button('Next day').isEnabled(),false);
          console.log('PASS victory date',name,'configured 2601 standings and completed campaign');
        }
        assert.deepEqual(errors,[]);
        console.log('PASS', name, 'launcher, menu, full-window renderer, HUD, 3D orbit, pause/resume, save and exit');
      } finally { await ctx.close(); }
    }
  } finally { await browser?.close(); await instance.stop(); }
}
run().catch(error=>{console.error(error);process.exit(1);});
