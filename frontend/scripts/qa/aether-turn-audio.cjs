const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const path=require('node:path');
const repo=path.resolve(__dirname,'../../..'), port=Number(process.env.QA_PORT||10267), local='http://127.0.0.1:'+port;
assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
const {startInstance,registerUser}=require(path.join(repo,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(repo,'frontend/dist'),TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_aether',TRYCORD_TURN_PORT:String(port+4000)}});
  let b;
  try {
    const staff=await registerUser(instance,'fixture_aether');
    const config=await staff.put('/api/admin/settings', {'activities.containmentSolo':true,'activities.sovereignSolo':true});
    assert.equal(config.status,200,JSON.stringify(config.data));
    b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-webgl']});
    const c=await b.newContext({viewport:{width:1180,height:840}});
    await c.route(u=>u.origin!==local,r=>r.abort());
    await c.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local); localStorage.setItem('trycord.token.'+local,token);
      window.__strategyAudio=[];
      const Native=AudioContext;
      window.AudioContext=class extends Native{
        constructor(...args){super(...args); this.record={nodes:[],oscillators:0,closed:false}; window.__strategyAudio.push(this.record);}
        createGain(){const node=super.createGain(); this.record.nodes.push(node); return node;}
        createOscillator(){this.record.oscillators++; return super.createOscillator();}
        close(){this.record.closed=true;return super.close();}
      };
    },{local,token:staff.token});

    for(const [route,launch,turn] of [
      ['containment','Start scenario','Resolve round'],
      ['sovereign','Begin Common Ground','Advance month without an order'],
    ]){
      const p=await c.newPage();p.setDefaultTimeout(7500);
      await p.goto(local+'/app/home/'+route);
      await p.getByRole('button',{name:launch,exact:true}).click();
      const sound=p.getByRole('button',{name:'Game sound',exact:true});
      const before=await p.evaluate(()=>window.__strategyAudio.length);
      await p.getByRole('button',{name:turn,exact:true}).click();
      assert.equal(await p.evaluate(()=>window.__strategyAudio.length),before,'Opt-out audio must not create a context');
      await sound.click();
      await p.waitForFunction(()=>window.__strategyAudio.length>0);
      await p.getByRole('button',{name:'Game sound',pressed:true}).waitFor();
      await p.getByRole('button',{name:turn,exact:true}).click();
      await p.waitForFunction(()=>window.__strategyAudio.at(-1).oscillators>0);
      await p.getByRole('button',{name:'Menu',exact:true}).click();
      await p.waitForFunction(()=>window.__strategyAudio.at(-1).closed);
      await p.getByRole('button',{name:'Resume',exact:true}).click();
      await p.getByRole('button',{name:'Game sound',pressed:false}).waitFor();
      console.log('PASS',route,'real turn, opt-in audio, cue, menu cleanup, no autoplay after resume');
      await p.close();
    }
  } finally {await b?.close(); await instance.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
