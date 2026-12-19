const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_terminal',
    VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_terminal');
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
    const validateFinishes=process.env.RELAY_TACTILE_CHECK==='1';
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
    await game.getByLabel('Map',{exact:true}).selectOption('terminal-local');
    await game.getByText(/150 × 150 m intermodal station/).waitFor();
    await game.getByRole('button',{name:'Start session',exact:true}).click();
    await game.getByText(/^0\/14 targets/).waitFor();
    const field=game.getByLabel('Practice field');
    await page.waitForFunction(()=>window.terminalCamera?.x===43&&window.terminalCamera?.z===75);
    for(let i=0;i<3;i++){
      await field.press('f');
      await game.getByText('Recharging',{exact:true}).waitFor();
      await game.getByText('Ready',{exact:true}).waitFor();
    }
    await game.getByText(/^1\/14 targets/).waitFor();
    assert.equal(await game.locator('.tc-relay-score.is-solo').evaluate(score=>{
      const bounds=score.getBoundingClientRect();
      return [...score.querySelectorAll('.tc-relay-targets span, time')].every(element=>{
        const item=element.getBoundingClientRect();
        return item.left>=bounds.left && item.right<=bounds.right;
      });
    }),true,'All 14 target pips and clock stay inside the Practice HUD');
    await capture('terminal-arrivals');
    if(validateFinishes){
      const mode=()=>field.getAttribute('data-surface-lighting');
      assert.equal(await mode(),'detailed');
      const toggle=async check=>{
        await game.getByRole('button',{name:'Menu',exact:true}).click();
        await game.getByRole('button',{name:'Settings',exact:true}).click();
        const option=game.getByRole('checkbox',{name:'Detailed surface lighting (High / Ultra)'});
        await option.setChecked(check);
        await game.getByRole('button',{name:'Back',exact:true}).click();
        await game.getByRole('button',{name:'Resume',exact:true}).click();
        await page.waitForFunction(mode=>document.querySelector('[aria-label="Practice field"]').dataset.surfaceLighting===mode,
          check?'detailed':'basic');
      };
      await toggle(false);
      await capture('terminal-arrivals-basic');
      await toggle(true);
      assert.notEqual(await field.getAttribute('data-renderer'),'canvas2d');
    }
    await field.focus();
    await page.keyboard.down('w');
    try{await page.waitForFunction(()=>window.terminalCamera?.x>=63.5&&window.terminalCamera?.y>=2.4,null,{timeout:55000});}
    finally{await page.keyboard.up('w');}
    const deck=await page.evaluate(()=>window.terminalCamera);
    await capture('terminal-platform');
    await page.keyboard.down('d');
    try{await page.waitForFunction(()=>window.terminalCamera?.z<=65.5&&window.terminalCamera?.y<=1.56,null,{timeout:35000});}
    finally{await page.keyboard.up('d');}
    const exterior=await page.evaluate(()=>window.terminalCamera);
    await capture('terminal-court');
    await game.getByRole('button',{name:'Menu',exact:true}).click();
    await game.getByRole('heading',{name:'Paused'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({deck,exterior,targets:'1/14',renderer:'Software WebGL2'},null,2));
    console.log('PASS mounted Terminal: 150 × 150 m layout, target tagged, traversed exterior and raised platform, paused.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
