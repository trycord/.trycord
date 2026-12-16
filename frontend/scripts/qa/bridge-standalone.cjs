const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, devices } = require('playwright-core');

async function run(){
  const root=path.join(__dirname,'../../..'), port=Number(process.env.QA_PORT||5491);
  const local='http://127.0.0.1:'+port, shots=process.env.QA_SCREENSHOTS||'/tmp/bridge-standalone';
  const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
  const server=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_wayfarer',VOICE_VIDEO_ENABLED:'true',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    await fs.mkdir(shots,{recursive:true});
    const host=await registerUser(server,'fixture_wayfarer');
    assert.equal((await host.put('/api/admin/settings',{'activities.bridgeEnabled':true,'activities.bridgeSolo':true,'activities.bridgeMultiplayer':true})).status,200);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    async function context(person,viewport,mobile=false){
      const ctx=await browser.newContext(mobile?{...devices['iPhone 13'],viewport,deviceScaleFactor:1,serviceWorkers:'block'}:{viewport,serviceWorkers:'block'});
      await ctx.route(u=>u.origin!==local,r=>r.abort());
      await ctx.addInitScript(({local,token})=>{
        localStorage.setItem('trycord.backendUrl',local);
        localStorage.setItem('trycord.token.'+local,token);
      },{local,token:person.token});
      const page=await ctx.newPage();page.setDefaultTimeout(20000);
      return {ctx,page};
    }
    const canvas=page=>page.locator('canvas[aria-label="Three-dimensional Bridge cockpit"]');
    async function checkBounds(page,viewport){
      await canvas(page).waitFor();
      await page.waitForFunction(()=>document.querySelector('.tc-bridge-forward canvas')?.dataset.renderer);
      assert.equal(await canvas(page).getAttribute('data-renderer'),'webgl2');
      const screen=await canvas(page).evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        const stage=el.closest('.tc-aether-stage');
        const host=el.closest('.tc-activity-viewport');
        const content=host.querySelector('.tc-activity-viewport-content');
        return {x,y,width,height,leaks:[...host.querySelectorAll('button,input,select')].filter(n=>!stage.contains(n)).length,
          scrolls:content.scrollHeight>content.clientHeight+1||content.scrollWidth>content.clientWidth+1};
      });
      assert.deepEqual(screen,{x:0,y:0,...viewport,leaks:0,scrolls:false});
    }
    const profiles=[['desktop',{width:1280,height:800}],['portrait',{width:390,height:844}],['landscape',{width:844,height:390}]];
    for(const [name,viewport] of profiles){
      if(process.env.QA_CREW_ONLY)continue;
      if(process.env.QA_PROFILE&&process.env.QA_PROFILE!==name)continue;
      const {ctx,page}=await context(host,viewport,name!=='desktop');
      try{
        await page.goto(local+'/app/home/activities');
        await page.getByRole('link',{name:'Open Bridge',exact:true}).click();
        const game=page.getByRole('region',{name:'Bridge activity',exact:true});
        const button=name=>game.getByRole('button',{name,exact:true});
        await button('Launch rescue').waitFor();
        await checkBounds(page,viewport);
        await page.screenshot({path:path.join(shots,name+'-briefing.png')});
        await button('Launch rescue').click();
        await checkBounds(page,viewport);
        const first=await canvas(page).evaluate(c=>c.toDataURL());
        if(await button('Stations').getAttribute('aria-expanded')==='false')await button('Stations').click();
        await button('engineering Crew').click();
        await game.getByRole('region',{name:'engineering station'}).getByText(/Reactor capacity/).waitFor();
        await page.screenshot({path:path.join(shots,name+'-engineering.png')});
        await button('Close stations').click();
        if(name==='desktop'){
          await canvas(page).focus();
          await page.keyboard.press('ArrowRight');
        }else{
          const walk=button('Walk forward');
          const box=await walk.boundingBox();assert.ok(box&&box.width>=44&&box.height>=44);
          const input=await ctx.newCDPSession(page);
          await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
          await page.waitForTimeout(380);
          await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        }
        await page.waitForFunction(first=>document.querySelector('.tc-bridge-forward canvas').toDataURL()!==first,first);
        const remaining=()=>game.locator('time[aria-label="Seconds remaining"]').innerText();
        const before=Number.parseInt(await remaining());
        await button('Pause').click();
        await game.getByText('Flight paused').waitFor();
        await page.screenshot({path:path.join(shots,name+'-pause.png')});
        await page.waitForTimeout(1600);
        await button('Resume').click();
        const after=Number.parseInt(await remaining());
        assert.ok(before-after<=1,'Solo mission clock must pause');
        await button('Pause').click();
        await button('Leave activity').click();
        await button('Stay aboard').click();
        await button('Leave activity').click();
        await button('End mission and leave').click();
        await page.waitForURL(/\/app\/home\/activities$/);
        assert.equal(await page.locator('.tc-activity-viewport').count(),0);
        console.log('PASS Bridge solo',name,'full-window cockpit, station controls, input, pause/resume and exit');
      }finally{await ctx.close();}
    }
    if(process.env.QA_CREW||process.env.QA_CREW_ONLY){
      const mate=await registerUser(server,'fixture_navigation');
      const place=(await host.post('/api/servers',{name:'Fixture Wayfarer'})).data;
      assert.ok(place.serverId);
      assert.ok((await mate.post('/api/servers/join/'+place.joinCode,{})).status<300);
      const channel=(await host.post('/api/servers/'+place.serverId+'/channels',{name:'Wayfarer',type:'voice'})).data;
      const api='/api/voice/channels/'+channel.id+'/bridge';
      const created=await host.post(api,{action:'create'});
      assert.equal(created.status,200,JSON.stringify(created.data));
      const flight=created.data.session;
      assert.ok(flight?.id);
      const hr=await context(host,{width:1280,height:800});
      const mr=await context(mate,{width:844,height:390},true);
      try{
        const route=local+'/app/home/bridge/crew/'+flight.id;
        await hr.page.goto(route);
        await mr.page.goto(route);
        await mr.page.getByRole('button',{name:'Join crew',exact:true}).click();
        const row='/api/voice/bridge/sessions/'+flight.id;
        const joined=await mate.get(row);
        assert.equal(joined.status,200);
        assert.equal((await host.post(row,{action:'assign',station:'navigation',userId:joined.data.session.viewerId})).status,200);
        await hr.page.getByRole('button',{name:'Start rescue',exact:true}).click();
        await mr.page.getByText('Rescue in progress').waitFor();
        await checkBounds(hr.page,{width:1280,height:800});await checkBounds(mr.page,{width:844,height:390});
        await mr.page.getByRole('button',{name:'Leave crew',exact:true}).click();
        await mr.page.getByRole('button',{name:'Confirm leave',exact:true}).waitFor();
        const before=(await host.get(row)).data.session.ship.time;
        await mr.page.waitForTimeout(1300);
        const after=(await host.get(row)).data.session.ship.time;
        assert.ok(after>before+.5,'Crew display and exit dialogs must not stop the server mission');
        await mr.page.getByRole('button',{name:'Stay aboard',exact:true}).click();
        await mr.page.screenshot({path:path.join(shots,'crew-authoritative.png')});
        await mr.page.getByRole('button',{name:'Leave crew',exact:true}).click();
        await mr.page.getByRole('button',{name:'Confirm leave',exact:true}).click();
        await mr.page.waitForURL(/\/app\/home\/activities$/);
        assert.equal((await host.get(row)).data.session.seats.navigation,null);
        console.log('PASS Bridge shared crew: two cockpit viewports, authoritative ticking during exit dialog, and leave');
      }finally{await hr.ctx.close();await mr.ctx.close();}
    }
  }finally{await browser?.close();await server.stop();}
}
run().catch(error=>{console.error(error);process.exit(1);});
