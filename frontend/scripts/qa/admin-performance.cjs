'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.join(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({jobs:true,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),ADMIN_USERNAMES:'performance_test_admin',TRYCORD_RESOURCE_PROFILE:'core',JOBS_WORKERS:'4',TRYCORD_METRICS_INTERVAL_MS:'1000'}});
  let browser;
  try {
    const owner=await registerUser(instance,'performance_test_admin');
    const member=await registerUser(instance,'performance_test_member');
    assert.equal((await member.get('/api/admin/diagnostics/resources')).status,403);
    const chrome=process.env.QA_CHROMIUM? (await import(process.env.QA_CHROMIUM)).default:null;
    browser=await chromium.launch({executablePath:chrome?await chrome.executablePath():process.env.CHROME_BIN||undefined,args:chrome?chrome.args:['--no-sandbox']});
    async function open(spec) {
      const session=await browser.newContext(spec);
      await session.route(url=>url.origin!==instance.baseUrl,route=>route.abort());
      await session.addInitScript(({token,url})=>{localStorage.setItem('trycord.backendUrl',url);localStorage.setItem('trycord.token.'+url,token);},{token:owner.token,url:instance.baseUrl});
      const page=await session.newPage();await page.goto(instance.baseUrl+'/app/admin/settings?area=limits');
      await page.getByRole('region',{name:'Runtime performance snapshot'}).waitFor();
      return page;
    }
    const desktop=await open({viewport:{width:1440,height:1000}});
    const mobile=await open(devices['iPhone 13']);
    for(const page of [desktop,mobile]){
      const budget=page.getByRole('spinbutton',{name:'CPU worker count',exact:true});assert.equal(await budget.getAttribute('max'),'256');
      assert.equal(await page.getByRole('spinbutton',{name:'CPU thread ceiling',exact:true}).getAttribute('max'),'128');
      assert.equal(await page.getByRole('switch',{name:'Multithread CPU work'}).isChecked(),false);
      await page.getByText('Active profile',{exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Restart backend',exact:true}).isEnabled(),false); // imported boot is safely unavailable
      const panel=page.getByRole('region',{name:'Runtime performance snapshot'});
      const box=await panel.boundingBox(); console.log('viewport proof', page.viewportSize(),box, await page.evaluate(()=>({body:document.body.scrollWidth,inner:innerWidth,doc:document.documentElement.scrollWidth}))); assert.ok(box && box.x>=0 && box.x+box.width<=page.viewportSize().width+1); assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=screen.width+1 || innerWidth>900));
    }
    const toggle=desktop.getByRole('switch',{name:'Multithread CPU work'});
    await toggle.click();
    await desktop.getByRole('button',{name:'Save multithread cpu work',exact:true}).click();
    await desktop.getByText(/Multithread CPU work saved.*Restart required/).waitFor();
    await mobile.reload();
    await mobile.getByRole('switch',{name:'Multithread CPU work'}).waitFor();
    assert.equal(await mobile.getByRole('switch',{name:'Multithread CPU work'}).isChecked(),true);
    if(process.env.PERFORMANCE_CAPTURE){
      await desktop.getByRole('region',{name:'Runtime performance snapshot'}).screenshot({path:path.join(process.env.PERFORMANCE_CAPTURE,'Trycord-Performance-Runtime-Desktop.png')});
      const panel=desktop.getByRole('region',{name:'Limits and performance',exact:true});
      await panel.screenshot({path:path.join(process.env.PERFORMANCE_CAPTURE,'Trycord-Performance-Settings-Desktop.png')});
      await mobile.getByText('Active profile',{exact:true}).waitFor();
      await mobile.getByRole('region',{name:'Runtime performance snapshot'}).screenshot({path:path.join(process.env.PERFORMANCE_CAPTURE,'Trycord-Performance-Runtime-Mobile.png')});
      await mobile.getByRole('region',{name:'Limits and performance',exact:true}).screenshot({path:path.join(process.env.PERFORMANCE_CAPTURE,'Trycord-Performance-Settings-Mobile.png')});
    }
    console.log('PASS actual built dashboard in desktop and iPhone-sized Chromium; admin-only metrics, worker cap 256, CPU thread cap 128, multithread save persisted with restart pending, restart safely unavailable in imported boot.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
