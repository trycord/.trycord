const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_frostline',
    VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_frostline');
    assert.equal((await owner.put('/api/admin/settings',{'activities.relayPractice':true})).status,200);
    const community=await owner.post('/api/servers',{name:'Frostline QA'});
    assert.ok(community.data.serverId);
    const voice=await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'Frostline QA',type:'voice'});
    assert.ok(voice.data.id);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(18000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(each=>each.origin!==local,r=>r.abort());
    await page.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local);
      localStorage.setItem('trycord.token.'+local,token);
      localStorage.setItem('trycord.relay.pointer','off');
      const proto=WebGL2RenderingContext.prototype,lookup=proto.getUniformLocation,set=proto.uniform3f;
      const eye=new WeakSet(),angles=new WeakSet(),setAngle=proto.uniform4f;
      proto.getUniformLocation=function(program,name){
        const location=lookup.call(this,program,name);
        if(location&&name==='eye')eye.add(location);
        if(location&&name==='heading')angles.add(location);
        return location;
      };
      proto.uniform4f=function(location,c,s,cp,sp){
        if(location&&angles.has(location)&&s>.12)window.frostlineHeading=c;
        return setAngle.call(this,location,c,s,cp,sp);
      };
      proto.uniform3f=function(location,x,y,z){
        if(location&&eye.has(location)&&x>0)window.frostlineCamera={x,y,z};
        return set.call(this,location,x,y,z);
      };
    },{local,token:owner.token});
    const dir=process.argv[2];
    if(dir)await fs.mkdir(dir,{recursive:true});
    const capture=async (name)=>{if(dir)await page.screenshot({path:path.join(dir,name+'.png'),timeout:22000,animations:'disabled'});};
    await page.goto(local+'/app/server/'+community.data.serverId+'/channel/'+voice.data.id+'/relay/practice');
    const game=page.getByRole('region',{name:'Relay',exact:true});
    await game.getByRole('button',{name:'Practice setup',exact:true}).click();
    await game.getByLabel('Map',{exact:true}).selectOption('frostline-local');
    await game.getByText(/150 × 150 m polar research plant/).waitFor();
    await game.getByRole('button',{name:'Start session',exact:true}).click();
    await game.getByText(/^0\/14 targets/).waitFor();
    const field=game.getByLabel('Practice field');
    await page.waitForFunction(()=>window.frostlineCamera?.x===27&&window.frostlineCamera?.z===102.5);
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
    await capture('frostline-quarantine');
    await field.focus();
    await page.keyboard.down('w');
    try{await page.waitForFunction(()=>window.frostlineCamera?.x>=55.5&&window.frostlineCamera?.y>=2.59,null,{timeout:55000});}
    finally{await page.keyboard.up('w');}
    const deck=await page.evaluate(()=>window.frostlineCamera);
    await capture('frostline-maintenance-walk');
    await page.keyboard.down('d');
    try{await page.waitForFunction(()=>window.frostlineCamera?.z<=96.5&&window.frostlineCamera?.y<=1.56,null,{timeout:35000});}
    finally{await page.keyboard.up('d');}
    const exterior=await page.evaluate(()=>window.frostlineCamera);
    await page.keyboard.down('ArrowRight');
    try{await page.waitForFunction(()=>window.frostlineHeading<-.83,null,{timeout:16000});}
    finally{await page.keyboard.up('ArrowRight');}
    await capture('frostline-coolant-court');
    await game.getByRole('button',{name:'Menu',exact:true}).click();
    await game.getByRole('heading',{name:'Paused'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({deck,exterior,targets:'1/14',renderer:'Software WebGL2'},null,2));
    console.log('PASS mounted Frostline: 150 × 150 m layout, target tagged, traversed exterior and raised platform, paused.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
