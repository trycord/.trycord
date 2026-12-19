const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_foundry',
    VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_foundry');
    assert.equal((await owner.put('/api/admin/settings',{'activities.relayPractice':true})).status,200);
    const community=await owner.post('/api/servers',{name:'Foundry QA'});
    assert.ok(community.data.serverId);
    const voice=await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'Foundry QA',type:'voice'});
    assert.ok(voice.data.id);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(each=>each.origin!==local,r=>r.abort());
    await page.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local);
      localStorage.setItem('trycord.token.'+local,token);
      localStorage.setItem('trycord.relay.pointer','off');
      const proto=WebGL2RenderingContext.prototype,lookup=proto.getUniformLocation,set=proto.uniform3f;
      const eye=new WeakSet();
      proto.getUniformLocation=function(program,name){
        const location=lookup.call(this,program,name);
        if(location&&name==='eye')eye.add(location);
        return location;
      };
      proto.uniform3f=function(location,x,y,z){
        if(location&&eye.has(location)&&x>0){
          window.foundryCamera={x,y,z};
          if(window.foundryFrames)window.foundryFrames.push(performance.now());
        }
        return set.call(this,location,x,y,z);
      };
    },{local,token:owner.token});
    await page.goto(local+'/app/server/'+community.data.serverId+'/channel/'+voice.data.id+'/relay/practice');
    const game=page.getByRole('region',{name:'Relay',exact:true});
    if(process.env.RELAY_DRILLS==='1'){
      await game.getByRole('button',{name:'Practice setup',exact:true}).click();
      await game.getByRole('combobox',{name:'Drill'}).selectOption('explore');
      await game.getByLabel('Map',{exact:true}).selectOption('foundry-local');
      await game.getByRole('button',{name:'Start session'}).click();
      await game.getByText('No timer',{exact:true}).waitFor();
      const field=game.getByLabel('Practice field');
      await field.focus();
      await page.keyboard.down('w');
      try{await page.waitForFunction(()=>window.foundryCamera?.x>=7);}
      finally{await page.keyboard.up('w');}
      await game.getByRole('button',{name:'Menu',exact:true}).click();
      await game.getByRole('button',{name:'Return to Main Menu',exact:true}).click();
      await game.getByRole('button',{name:'Practice setup',exact:true}).click();
      await game.getByRole('combobox',{name:'Drill'}).selectOption('range');
      await game.getByRole('button',{name:'Start session'}).click();
      await game.getByText('0 targets · 0% accuracy',{exact:true}).waitFor();
      for(let i=0;i<3;i++){
        await field.press('f');
        await game.getByText('Recharging',{exact:true}).waitFor();
        await game.getByText('Ready',{exact:true}).waitFor();
      }
      await game.getByText('1 target · 100% accuracy',{exact:true}).waitFor();
      if(process.argv[2])await page.screenshot({path:process.argv[2],timeout:20000,animations:'disabled'});
      assert.deepEqual(errors,[]);
      console.log('PASS mounted free exploration movement and untimed shooting range accuracy at Foundry.');
      return;
    }
    await game.getByRole('button',{name:'Loadout',exact:true}).click();
    await game.getByLabel('Map',{exact:true}).selectOption('foundry-local');
    await game.getByText(/60 × 40 m casting plant/).waitFor();
    await game.getByRole('button',{name:'Back',exact:true}).click();
    await game.getByRole('button',{name:'Play Practice',exact:true}).click();
    await game.getByText(/^0\/8 targets/).waitFor();
    const field=game.getByLabel('Practice field');
    await page.waitForFunction(()=>window.foundryCamera?.z===20);
    for(let i=0;i<3;i++){
      await field.press('f');
      await game.getByText('Recharging',{exact:true}).waitFor();
      await game.getByText('Ready',{exact:true}).waitFor();
    }
    await game.getByText(/^1\/8 targets/).waitFor();
    if(process.argv[3])await page.screenshot({path:process.argv[3]});
    await field.focus();
    await page.evaluate(()=>{window.foundryFrames=[];});
    await page.keyboard.down('w');
    try{await page.waitForFunction(()=>window.foundryCamera?.x>=29.75&&window.foundryCamera?.y>=2.4,null,{timeout:42000});}
    finally{await page.keyboard.up('w');}
    const {camera,render}=await page.evaluate(()=>{
      const camera=window.foundryCamera;
      const frames=window.foundryFrames??[];
      window.foundryFrames=null;
      const frameMs=frames.slice(1).map((current,i)=>current-frames[i]).sort((a,b)=>a-b);
      return {camera,render:{frames:frames.length,p50Ms:frameMs[Math.floor(frameMs.length*.5)],p95Ms:frameMs[Math.floor(frameMs.length*.95)]}};
    });
    if(process.argv[2])await page.screenshot({path:process.argv[2]});
    await game.getByRole('button',{name:'Menu',exact:true}).click();
    await game.getByRole('heading',{name:'Paused'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS mounted 60 × 40 m Foundry Practice: tagged 1/8, traversed onto the elevated deck via keyboard, paused; camera:',camera,'raw software-WebGL frame intervals:',render);
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
