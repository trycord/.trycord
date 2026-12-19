const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_profiler',
    VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_profiler');
    assert.equal((await owner.put('/api/admin/settings',{'activities.relayPractice':true})).status,200);
    const community=await owner.post('/api/servers',{name:'Graphics Lab'});
    const voice=await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'Profiling',type:'voice'});
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(20000);
    const errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',req=>{
      const endpoint=new URL(req.url()).pathname;
      // The app shell opens its ordinary gateway connection, independent of Practice.
      if(req.method()!=='GET'&&endpoint.startsWith('/api/')&&endpoint!=='/api/auth/ws/ticket')writes.push(endpoint);
    });
    await page.route(each=>each.origin!==local,r=>r.abort());
    await page.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local);
      localStorage.setItem('trycord.token.'+local,token);
      localStorage.setItem('trycord.relay.pointer','off');
    },{local,token:owner.token});
    await page.goto(local+'/app/server/'+community.data.serverId+'/channel/'+voice.data.id+'/relay/practice');
    const game=page.getByRole('region',{name:'Relay',exact:true});
    const setup=()=>game.getByRole('button',{name:'Settings',exact:true}).click();
    const back=()=>game.getByRole('button',{name:'Back',exact:true}).click();
    const play=()=>game.getByRole('button',{name:'Play Practice',exact:true}).click();
    const field=game.getByLabel('Practice field');
    const diagnostics=game.locator('aside[aria-label="Local graphics profiler"]');
    const canvasPixels=()=>field.evaluate(canvas=>canvas.width*canvas.height);
    await setup();
    const quality=game.getByRole('combobox',{name:'Graphics',exact:true});
    const adaptive=game.getByRole('checkbox',{name:'Adaptive resolution (Practice)',exact:true});
    const profiler=game.getByRole('checkbox',{name:'Local graphics profiler',exact:true});
    assert.equal(await adaptive.isChecked(),false);
    assert.equal(await profiler.isChecked(),false);
    await quality.selectOption('high');
    await profiler.check();
    await back();
    await play();
    await diagnostics.getByText(/100% scale/).waitFor();
    await diagnostics.getByText(/WebGL2/).waitFor();
    await diagnostics.getByText(/submitted triangles/).waitFor();
    await diagnostics.getByText(/GPU time not sampled/).waitFor();
    const fixed=await canvasPixels();
    const fixedReport=await diagnostics.innerText();
    if(process.argv[2])await page.screenshot({path:process.argv[2],timeout:20000,animations:'disabled'});
    await game.getByRole('button',{name:'Menu',exact:true}).click();
    await setup();
    await adaptive.check();
    await back();
    const cdp=await page.context().newCDPSession(page);
    const throttle=Number(process.env.RELAY_QA_CPU_THROTTLE||3);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle});
    await game.getByRole('button',{name:'Resume',exact:true}).click();
    await diagnostics.getByText(/(?:90|80|70)% scale/).waitFor({timeout:30000});
    const dynamic=await canvasPixels();
    const dynamicReport=await diagnostics.innerText();
    assert.ok(dynamic<fixed && dynamic>=fixed*.45,{fixed,dynamic});
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
    if(process.argv[3])await page.screenshot({path:process.argv[3],timeout:20000,animations:'disabled'});
    await game.getByRole('button',{name:'Menu',exact:true}).click();
    await setup();
    assert.equal(await quality.inputValue(),'high');
    await adaptive.uncheck();
    await back();
    await game.getByRole('button',{name:'Resume',exact:true}).click();
    await diagnostics.getByText(/100% scale/).waitFor();
    assert.ok(Math.abs((await canvasPixels())-fixed)<500);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    console.log(JSON.stringify({fixed,fixedReport,dynamic,dynamicReport,throttle,renderer:'Chromium software WebGL2'},null,2));
    console.log('PASS mounted Practice profiler, opt-in adaptation, High preserved, restores 100%, no Practice API writes.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
