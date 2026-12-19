const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_loadout',
    VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_loadout');
    assert.equal((await owner.put('/api/admin/settings',{'activities.relayPractice':true})).status,200);
    const community=await owner.post('/api/servers',{name:'Terminal QA'});
    assert.ok(community.data.serverId);
    const voice=await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'Terminal QA',type:'voice'});
    assert.ok(voice.data.id);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(18000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(each=>each.origin!==local,r=>r.abort());
    const validateFinishes=true;
    await page.addInitScript(({local,token,validateFinishes})=>{
      localStorage.setItem('trycord.backendUrl',local);
      localStorage.setItem('trycord.token.'+local,token);
      localStorage.setItem('trycord.relay.pointer','off');
      if(validateFinishes)localStorage.setItem('trycord.relay.graphics','high');
      const proto=WebGL2RenderingContext.prototype,lookup=proto.getUniformLocation,set=proto.uniform3f;
      const eye=new WeakSet();
      proto.getUniformLocation=function(program,name){
        const location=lookup.call(this,program,name);
        if(location&&name==='eye')eye.add(location);
        return location;
      };
      proto.uniform3f=function(location,x,y,z){
        if(location&&eye.has(location)&&x>0)window.terminalCamera={x,y,z};
        return set.call(this,location,x,y,z);
      };
    },{local,token:owner.token,validateFinishes});
    const dir=process.argv[2];
    if(dir)await fs.mkdir(dir,{recursive:true});
    const capture=async (name)=>{if(dir)await page.screenshot({path:path.join(dir,name+'.png'),timeout:22000,animations:'disabled'});};
    await page.goto(local+'/app/server/'+community.data.serverId+'/channel/'+voice.data.id+'/relay/practice');
    const game=page.getByRole('region',{name:'Relay',exact:true});
    await game.getByRole('button',{name:'Practice setup',exact:true}).click();
    await game.locator('select:has(option[value="range"])').selectOption('range');
    await game.getByLabel('Map',{exact:true}).selectOption('terminal-local');
    await game.getByText(/150 × 150 m intermodal station/).waitFor();
    await game.getByRole('button',{name:'Start session',exact:true}).click();

    const field=game.getByLabel('Practice field');
    const slots=game.getByRole('list',{name:'Equipment slots'});
    const chosen=()=>slots.locator('[aria-current=true]').innerText();
    const ready=async name=>{
      await slots.locator('[aria-current=true]').filter({hasText:name}).waitFor();
      await field.evaluate(e=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(e.dataset.renderer)))));
      await page.waitForTimeout(170); // finish the real 145ms draw motion
      assert.equal(await field.getAttribute('data-renderer'),'webgl2');
    };
    await ready('Cinder relay');await capture('relay-cinder-first-person');
    await field.press('2');await ready('Arc S-9');await capture('relay-arc-first-person');
    await field.press('3');await ready('Rift Cleaver');await capture('relay-rift-first-person');
    await field.press('q');await ready('Arc S-9');
    await field.press('q');await ready('Rift Cleaver');
    await field.hover();await page.mouse.wheel(0,120);await ready('Cinder relay');
    assert.match(await chosen(),/Cinder relay/);
    const loadout=async (id,name)=>{
      await game.getByRole('button',{name:'Menu',exact:true}).click();
      await game.getByRole('button',{name:'Loadout',exact:true}).click();
      await game.locator('select:has(option[value="arc-blade"])').selectOption(id);
      await game.getByRole('button',{name:'Back',exact:true}).click();
      await game.getByRole('button',{name:'Resume',exact:true}).click();
      await ready(name);
    };
    await loadout('ion-pistol','Ion Mk. II');await capture('relay-ion-first-person');
    await loadout('coil-lmg','Coil LM-4');await capture('relay-coil-first-person');
    await loadout('forge-hmg','Forge H-12');await capture('relay-forge-first-person');
    await field.press('2');await ready('Ion Mk. II');
    await field.press('1');await ready('Forge H-12');
    await field.press('f');await game.getByText('Recharging',{exact:true}).waitFor();
    await field.press('3');await ready('Rift Cleaver');
    await game.getByText('Ready',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS mounted WebGL2: six real viewmodels, 1–3, Q twice, wrapping wheel, primary/sidearm memory, rapid swap preserves active recharge.');
  }finally{if(browser)await browser.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
