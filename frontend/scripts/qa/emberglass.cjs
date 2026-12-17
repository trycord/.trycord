const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.join(__dirname,'../../..'), port=Number(process.env.QA_PORT||5514);
const base='http://127.0.0.1:'+port, shots=process.env.QA_SCREENSHOTS||'/tmp/emberglass-qa';
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const server=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:base,TRYCORD_API_URL:base,ADMIN_USERNAMES:'fixture_emberglass',TRYCORD_TURN_PORT:String(port+4000)}});
  let browser;
  try {
    await fs.mkdir(shots,{recursive:true});
    const owner=await registerUser(server,'fixture_emberglass'), friend=await registerUser(server,'fixture_glow');
    assert.equal((await friend.patch('/api/users/me',{decoration:'ember'})).status,200);
    const dm=(await owner.post('/api/dms',{userId:friend.user.id})).data;
    assert.ok(dm.id);
    for(let i=0;i<35;i++) {
      const sender=i%3===0?owner:friend;
      assert.ok((await sender.post('/api/dms/'+dm.id+'/messages',{content:'Layout fixture '+i+'. '+(i%4?'':'A longer note for scroll and wrapping checks. '.repeat(5))})).status<300);
    }
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-dev-shm-usage']});
    const records=[];
    for(const [name,viewport,extra] of [
      ['desktop',{width:1440,height:900},{}],
      ['mobile',{width:390,height:844},devices['iPhone 13']],
      ['reduced-motion',{width:1440,height:900},{reducedMotion:'reduce'}],
    ]){
      const ctx=await browser.newContext({...extra,viewport,deviceScaleFactor:1,serviceWorkers:'block'});
      try {
        await ctx.route(u=>u.origin!==base,r=>r.abort());
        await ctx.addInitScript(({base,token})=>{
          localStorage.setItem('trycord.backendUrl',base);
          localStorage.setItem('trycord.token.'+base,token);
        },{base,token:owner.token});
        const p=await ctx.newPage();p.setDefaultTimeout(16000);
        const errors=[];p.on('pageerror',err=>errors.push(err.message));
        await p.goto(base+'/app/settings/appearance');
        const quality=p.getByRole('combobox',{name:'Visual effects quality',exact:true});
        await quality.waitFor();
        await quality.selectOption('ultra');
        assert.equal(await p.locator('html').getAttribute('data-visual-effects'),'ultra');
        await quality.selectOption('custom');
        const slider=p.getByRole('slider',{name:'Floating panel blur',exact:true});
        await slider.focus();await p.keyboard.press('End');
        assert.equal(await slider.getAttribute('aria-valuetext'),'16 pixels');
        await p.screenshot({path:path.join(shots,name+'-appearance.png')});
        await p.goto(base+'/app/dms/'+dm.id);
        await p.getByText('Layout fixture 34.',{exact:true}).waitFor();
        const activeStyles=await p.evaluate(()=>{
          const html=document.documentElement;
          const style=getComputedStyle(html);
          const paint=getComputedStyle(document.querySelector('.tb-stage'));
          const sheet=document.querySelector('.tb-convo-scroll');
          return {
            width:html.scrollWidth, paneBackground:paint.backgroundColor,paneBlur:paint.backdropFilter,paneImage:paint.backgroundImage,
            dialogFilter:style.getPropertyValue('--eg-frost-filter').trim(),
            primaryBlur:sheet&&getComputedStyle(sheet).backdropFilter,theme:html.dataset.theme
          };
        });
        assert.equal(activeStyles.width,viewport.width);
        assert.equal(activeStyles.paneBlur,'none');
        assert.equal(activeStyles.paneImage,'none');
        assert.ok(!activeStyles.paneBackground.includes('/ 0.'),'reading plane must be opaque');
        assert.equal(activeStyles.primaryBlur,'none');
        assert.equal(activeStyles.theme,'dark');
        assert.ok(name==='desktop'?activeStyles.dialogFilter.includes('16px'):activeStyles.dialogFilter==='none');
        await p.screenshot({path:path.join(shots,name+'-dm.png')});
        if(name!=='mobile'){
          await p.getByText('Layout fixture 34.',{exact:true}).click({button:'right'});
          const menu=p.getByRole('menu',{name:'Message actions',exact:true});
          await menu.waitFor();
          const style=await menu.evaluate(node=>({blur:getComputedStyle(node).backdropFilter,animation:getComputedStyle(node).animationName}));
          assert.ok(name==='desktop'?style.blur.includes('16px'):style.blur==='none', JSON.stringify({name,...style,...activeStyles}));
          assert.equal(style.animation,name==='desktop'?'eg-enter':'none');
          if(name==='desktop')await p.screenshot({path:path.join(shots,'desktop-context.png')});
          await p.keyboard.press('Escape');
          await menu.waitFor({state:'hidden'});
        }
        const timing=await p.locator('.tb-convo-scroll').evaluate(box=>new Promise(resolve=>{
          const frames=[];let prior=0;
          function tick(now){
            if(prior)frames.push(now-prior);
            prior=now;
            box.scrollTop=frames.length%2===0?Math.max(0,box.scrollHeight-box.clientHeight-74):box.scrollHeight;
            if(frames.length<35)requestAnimationFrame(tick);
            else resolve({sampleCount:frames.length,p95Ms:frames.sort((a,b)=>a-b)[33]});
          }
          requestAnimationFrame(tick);
        }));
        assert.deepEqual(errors,[]);
        await p.goto(base+'/app/settings/appearance');
        assert.equal(await quality.inputValue(),'custom');
        await quality.selectOption('minimal');
        assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--eg-frost-filter').trim()),'none');
        if(name==='desktop'){
          await p.goto(base+'/app/users/'+friend.user.id);
          const accent=p.locator('.p9-profile-banner .tc-profile-ambience');
          await accent.waitFor({state:'visible'});
          await p.goto(base+'/app/settings/appearance');
          await p.getByText('Accent and accessibility',{exact:true}).click();
          await p.getByRole('combobox',{name:'Profile ambience',exact:true}).selectOption('hide');
          await p.goto(base+'/app/users/'+friend.user.id);
          await accent.waitFor({state:'attached'});
          assert.equal(await accent.isVisible(),false);
        }
        await p.goto(base+'/app/settings/appearance');
        const colour=p.getByRole('combobox',{name:'Choose colour mode',exact:true});
        await colour.selectOption('light');
        assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
        records.push({name,viewport,...activeStyles,...timing});
        console.log('PASS',name,'quality persisted, reading surface unblurred, theme preserved');
      }finally{await ctx.close();}
    }
    await fs.writeFile(path.join(shots,'measurements.json'),JSON.stringify(records,null,2));
  }finally{await browser?.close();await server.stop();}
})().catch(err=>{console.error(err);process.exit(1);});
