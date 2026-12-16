// Compare the cockpit scheduler on already-built checkouts. Counts are not timings.
const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const path=require('node:path');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'../../..')), port=Number(process.env.QA_PORT||10229), local='http://127.0.0.1:'+port;
const {startInstance,registerUser}=require(path.join(repo,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(repo,'frontend/dist'),TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_aether',TRYCORD_TURN_PORT:String(port+4000)}});
  let b;
  try {
    const staff=await registerUser(instance,'fixture_aether');
    const config=await staff.put('/api/admin/settings', {'activities.bridgeSolo':true});
    assert.equal(config.status,200,JSON.stringify(config.data));
    b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-webgl']});
    const c=await b.newContext({viewport:{width:1180,height:840}});
    await c.route(u=>u.origin!==local,r=>r.abort());
    await c.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local); localStorage.setItem('trycord.token.'+local,token);
      const counts=window.counts={raf:0,timer:0,draw:0};
      const nativeRaf=window.requestAnimationFrame,nativeTimeout=window.setTimeout;
      const isCockpit=()=>/\/assets\/(?:BridgeActivity|clientSceneLoop)-[^/:]+\.js/.test(new Error().stack.split('\n')[3]);
      window.requestAnimationFrame=function(fn) {
       return nativeRaf.call(this,isCockpit()?function(...args){counts.raf++;return fn.apply(this,args);}:fn);
      };
      window.setTimeout=function(fn,delay,...args) {
       const wrapped=delay===90&&typeof fn==='function'&&isCockpit()?function(...a){counts.timer++;return fn.apply(this,a);}:fn;
       return nativeTimeout.call(this,wrapped,delay,...args);
      };
      const fill=CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect=function(...a){
       if(this.canvas.matches('.tc-bridge-forward canvas')&&a[0]===0&&a[1]===0&&a[2]===this.canvas.width&&a[3]===this.canvas.height)counts.draw++;
       return fill.apply(this,a);
      };
      window.forceHidden=false;
      for(const field of ['hidden','visibilityState']){
       const get=Object.getOwnPropertyDescriptor(Document.prototype,field).get;
       Object.defineProperty(document,field,{get:()=>window.forceHidden?(field==='hidden'?true:'hidden'):get.call(document)});
      }
    },{local,token:staff.token});
    const p=await c.newPage(); p.setDefaultTimeout(7500);
    await p.goto(local+'/app/home/bridge');
    const canvas=p.getByLabel('Three-dimensional Bridge cockpit',{exact:true});
    await p.getByRole('button',{name:'Launch rescue'}).click();await canvas.waitFor();
    await p.waitForFunction(()=>window.counts.raf>0 && window.counts.draw>0);
    const sample=label=>p.evaluate(async(label)=>{
      const start=performance.now(), before={...window.counts};
      await new Promise(resolve=>window.setTimeout(resolve,3000));
      return {label,ms:performance.now()-start,...Object.fromEntries(Object.keys(before).map(k=>[k,window.counts[k]-before[k]]))};
    },label);
    const hide=hidden=>p.evaluate(hidden=>{window.forceHidden=hidden;document.dispatchEvent(new Event('visibilitychange'));},hidden);
    await p.waitForTimeout(500);
    console.log('COCKPIT_BASELINE',JSON.stringify(await sample('stationary-visible')));
    await hide(true); await p.waitForTimeout(300);
    console.log('COCKPIT_BASELINE',JSON.stringify(await sample('stationary-hidden')));
    const old=await canvas.evaluate(e=>e.toDataURL());await hide(false);await canvas.focus();await p.keyboard.press('ArrowRight');
    await p.waitForFunction(old=>document.querySelector('.tc-bridge-forward canvas').toDataURL()!==old,old);
    console.log('COCKPIT_BASELINE',JSON.stringify(await sample('restored-visible')));
  } finally {await b?.close(); await instance.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
