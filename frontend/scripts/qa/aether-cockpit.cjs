const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const path=require('node:path');
const fallback=process.argv.includes('--software');
const loseContext=process.argv.includes('--lose-context');
const mobile=process.argv.includes('--mobile');
const narrow=process.argv.includes('--narrow-desktop');
assert.ok(!(fallback&&loseContext),'Choose either --software or --lose-context');
const repo=path.resolve(__dirname,'../../..'), port=Number(process.env.QA_PORT||10227), local='http://127.0.0.1:'+port;
assert.ok(process.env.CHROME_BIN,'Set CHROME_BIN to a Chromium executable');
const {startInstance,registerUser}=require(path.join(repo,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(repo,'frontend/dist'),TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_aether',TRYCORD_TURN_PORT:String(port+4000)}});
  let b;
  try {
    const staff=await registerUser(instance,'fixture_aether');
    const config=await staff.put('/api/admin/settings', {'activities.bridgeSolo':true,'activities.blackoutSolo':true,'activities.velocitySolo':true});
    assert.equal(config.status,200,JSON.stringify(config.data));
    b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox',...(fallback?['--disable-webgl']:['--enable-unsafe-swiftshader','--use-angle=swiftshader'])]});
    const c=await b.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:narrow?390:1180,height:840}});
    await c.route(u=>u.origin!==local,r=>r.abort());
    await c.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local); localStorage.setItem('trycord.token.'+local,token);
      const getContext=HTMLCanvasElement.prototype.getContext;
      let worldContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args) {
        const value=getContext.call(this,type,...args);
        if(type==='webgl2'&&value)worldContext=value;
        return value;
      };
      window.__loseWorldContext=()=>{
        const ext=worldContext?.getExtension('WEBGL_lose_context');
        if(!ext)return false;
        ext.loseContext();
        return true;
      };
      const fill=CanvasRenderingContext2D.prototype.fillRect;
      window.__sceneDraw=0; window.__forceHidden=false;
      const hidden=Object.getOwnPropertyDescriptor(Document.prototype,'hidden').get;
      Object.defineProperty(document,'hidden',{get:()=>window.__forceHidden||hidden.call(document)});
      CanvasRenderingContext2D.prototype.fillRect=function(...args){
        if(this.canvas.matches('.tc-bridge-forward canvas,.tc-nightglass-field canvas,.tc-velocity canvas')&&args[0]===0&&args[1]===0&&args[2]===this.canvas.width&&args[3]===this.canvas.height)window.__sceneDraw++;
        return fill.apply(this,args);
      };
    },{local,token:staff.token});
    for(const [route,title,launch] of [['bridge','Three-dimensional Bridge cockpit','Launch rescue'],['blackout','First-person Nightglass observatory','Enter the observatory'],['velocity','Three-dimensional race circuit','Start race']]){
      const p=await c.newPage(); p.setDefaultTimeout(7500);
      await p.goto(local+'/app/home/'+route);
      const button=p.getByRole('button',{name:launch}), canvas=p.getByLabel(title,{exact:true});
      // The Chameleon has its own Aether Three canvas. This harness exercises
      // the shared world renderer and must not read an obscured fallback canvas.
      if(route==='velocity') await p.getByRole('combobox',{name:'Car',exact:true}).selectOption('finch');

      if(mobile) await button.tap(); else await button.click();
      await canvas.waitFor();
      await p.waitForFunction(()=>window.__sceneDraw>0);
      assert.equal(await canvas.getAttribute('data-renderer'), fallback?'canvas2d':'webgl2');
      if(loseContext){
        assert.ok(await p.evaluate(()=>window.__loseWorldContext()),route+' did not get a context-loss extension');
        await p.waitForFunction(title=>document.querySelector('canvas[aria-label="'+title+'"]').dataset.renderer==='canvas2d',title);
        console.log('PASS',route,'real WebGL context loss repainted via Canvas without navigation');
      }
      const data=()=>canvas.evaluate(e=>e.toDataURL());
      const old=await data();
      const thumb=p.getByRole('button',{name:route==='velocity'?'Throttle':'Walk forward',exact:true});
      if(mobile){
        await thumb.scrollIntoViewIfNeeded();
        const rect=await thumb.boundingBox();
        assert.ok(rect&&rect.width>=44&&rect.height>=44,route+' does not expose a usable touch control');
        const touch=await c.newCDPSession(p);
        await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+rect.width/2,y:rect.y+rect.height/2}]});
        await p.waitForTimeout(420);
        await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }else{
        assert.equal(await thumb.count(),0,route+' should not show touch controls on a desktop');
        await canvas.focus(); await p.keyboard.press(route==='velocity'?'ArrowUp':'ArrowRight',{delay:route==='velocity'?240:0});
      }
      await p.waitForFunction(({title,old})=>document.querySelector('canvas[aria-label="'+title+'"]').toDataURL()!==old,{title,old});
      {
        await p.evaluate(()=>{window.__forceHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
        const before=await p.evaluate(()=>window.__sceneDraw);
        await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(500);
        assert.equal(await p.evaluate(()=>window.__sceneDraw),before,route+' should not paint when hidden');
        await p.evaluate(()=>{window.__forceHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
        await p.waitForFunction(before=>window.__sceneDraw>before,before);
      }
      const width=await canvas.evaluate(e=>e.width);
      await p.setViewportSize(mobile?{width:428,height:830}:{width:850,height:800});
      await p.waitForFunction(({title,width})=>document.querySelector('canvas[aria-label="'+title+'"]').width!==width,{title,width});
      console.log('PASS',route,fallback||loseContext?'Canvas 2D':'WebGL 2','input, visibility, resize');
      await p.close();
    }
  } finally {await b?.close(); await instance.stop();}
})().catch(err=>{console.error(err);process.exit(1)});
