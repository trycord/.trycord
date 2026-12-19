const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({env:{
    TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),
    TRYCORD_BRIDGE_SOLO_ENABLED:'1',ALLOW_TEST_HOOKS:'false',
  }});
  let browser;
  try {
    const user=await registerUser(instance,'fixture_bridge_cooling');
    const origin=instance.baseUrl;
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
      args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const context=await browser.newContext({viewport:{width:1440,height:840}});
    await context.route(url=>url.origin!==origin,r=>r.abort());
    await context.addInitScript(({origin,token})=>{
      localStorage.setItem('trycord.backendUrl',origin);localStorage.setItem('trycord.token.'+origin,token);
    },{origin,token:user.token});
    const page=await context.newPage();page.setDefaultTimeout(15500);
    await page.goto(origin+'/app/home/bridge');
    await page.getByRole('combobox',{name:'engineering',exact:true}).selectOption('player');
    await page.getByRole('button',{name:'Launch rescue',exact:true}).click();
    await page.getByRole('button',{name:/^engineering (Crew|You)$/i}).click();
    const engineering=page.getByRole('region',{name:'engineering station'});
    const take=engineering.getByRole('button',{name:'Take station'});
    if(await take.isVisible())await take.click();
    await engineering.getByText('Coolant circulation: Active').waitFor();
    const canvas=page.getByLabel('Three-dimensional Bridge cockpit',{exact:true});
    await page.waitForFunction(()=>document.querySelector('.tc-bridge-forward canvas').dataset.renderer==='webgl2');
    const pixels=()=>canvas.evaluate(c=>c.toDataURL());
    await page.waitForTimeout(360);
    const a=await pixels();
    await page.waitForTimeout(125);
    assert.notEqual(await pixels(),a,'Powered engineering cooling changes actual cockpit pixels');
    if(process.env.QA_SCREENSHOTS){
      await fs.mkdir(process.env.QA_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS,'bridge-cooling-active.png')});
    }

    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForTimeout(165);
    const held=await pixels();await page.waitForTimeout(230);
    assert.equal(await pixels(),held,'Reduced motion preserves steady viewport pixels');

    await page.emulateMedia({reducedMotion:'no-preference'});
    const reduce=engineering.getByRole('button',{name:'Reduce cooling power'});
    await reduce.click();await engineering.getByText('Coolant circulation: Low').waitFor();
    await reduce.click();await engineering.getByText('Coolant circulation: Offline').waitFor();
    await page.waitForTimeout(1700);
    const offline=await pixels();await page.waitForTimeout(225);
    assert.equal(await pixels(),offline,'Unpowered shutters finish closing and blades stop');
    assert.notEqual(offline,held);
    if(process.env.QA_SCREENSHOTS)await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS,'bridge-cooling-offline.png')});

    await engineering.getByRole('button',{name:'Increase cooling power'}).click();
    await engineering.getByText('Coolant circulation: Low').waitFor();
    await page.waitForTimeout(250);const reopened=await pixels();
    await page.waitForTimeout(130);
    assert.notEqual(await pixels(),reopened,'Restoring real cooling allocation restarts motion');
    await page.keyboard.press('Escape');
    await page.getByRole('heading',{name:'Flight paused'}).waitFor();
    await page.waitForTimeout(180);const paused=await pixels();await page.waitForTimeout(210);
    assert.equal(await pixels(),paused,'Pausing the real mission stops motion');
    console.log('PASS: authenticated Bridge Engineering, power on/off/resume, real WebGL2 pixel changes, reduced motion and pause.');
  }finally{try{await browser?.close();}finally{await instance.stop();}}
})().catch(err=>{console.error(err);process.exitCode=1;});
