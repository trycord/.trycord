'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.join(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
(async()=>{
  const instance=await startInstance({jobs:true,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),ADMIN_USERNAMES:'observatory_admin',TRYCORD_RESOURCE_PROFILE:'core',JOBS_WORKERS:'4',TRYCORD_METRICS_INTERVAL_MS:'1000'}});
  let browser;
  try {
    const owner=await registerUser(instance,'observatory_admin');
    const member=await registerUser(instance,'observatory_member');
    assert.equal((await member.get('/api/admin/diagnostics/resources')).status,403);
    const chrome=process.env.QA_CHROMIUM? (await import(process.env.QA_CHROMIUM)).default:null;
    browser=await chromium.launch({executablePath:chrome?await chrome.executablePath():process.env.CHROME_BIN||undefined,args:chrome?chrome.args:['--no-sandbox']});
    async function open(spec) {
      const session=await browser.newContext(spec);
      await session.route(url=>url.origin!==instance.baseUrl,route=>route.abort());
      await session.addInitScript(({token,url})=>{localStorage.setItem('trycord.backendUrl',url);localStorage.setItem('trycord.token.'+url,token);},{token:owner.token,url:instance.baseUrl});
      const page=await session.newPage();let reads=0;
      page.on('request',req=>{if(new URL(req.url()).pathname.endsWith('/api/admin/diagnostics/resources'))reads++;});
      await page.goto(instance.baseUrl+'/app/admin/settings?area=limits');
      const graph=page.getByRole('region',{name:'Live resource graphs'});
      await graph.waitFor();
      return {page,graph,reads:()=>reads};
    }
    const desktop=await open({viewport:{width:1440,height:1000}});
    await desktop.page.waitForTimeout(4500);
    assert.ok(desktop.reads()>=2);
    assert.equal(await desktop.graph.getByRole('img').count(),6);
    assert.equal(await desktop.page.getByRole('region',{name:'Live utilization charts'}).getByRole('img').count(),4);
    assert.ok(await desktop.graph.locator('svg path[stroke-width="1.8"]').evaluateAll(ps=>ps.some(p=>(p.getAttribute('d')||'').includes('L'))));
    const first=await desktop.page.getByRole('status').allTextContents();
    assert.ok(first.some(s=>s.includes('Live · sampler running')));
    await desktop.page.getByRole('button',{name:'Pause live'}).click();
    const paused=desktop.reads();
    await desktop.page.waitForTimeout(3000);
    assert.equal(desktop.reads(),paused);
    await desktop.page.getByRole('button',{name:'Resume live'}).click();
    await desktop.page.waitForTimeout(2200);
    assert.ok(desktop.reads()>paused);
    await desktop.graph.getByRole('combobox',{name:'Time window'}).selectOption('300000');
    const mobile=await open(devices['iPhone 13']);
    for(const [name,target] of [['Desktop',desktop],['Mobile',mobile]]){
      const {page,graph}=target;
      const panel=await graph.boundingBox();
      assert.ok(panel && panel.x>=0 && panel.x+panel.width<=page.viewportSize().width+1);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
      assert.equal(overflow,false);
      if(process.env.OBSERVATORY_CAPTURE){await graph.screenshot({path:path.join(process.env.OBSERVATORY_CAPTURE,'Trycord-Observatory-'+name+'.png')}); await page.getByRole('region',{name:'Live utilization charts'}).evaluate(el=>el.scrollIntoView({block:'center'})); await page.getByRole('region',{name:'Live utilization charts'}).screenshot({path:path.join(process.env.OBSERVATORY_CAPTURE,'Trycord-Utilization-'+name+'.png')});}
      console.log(name,page.viewportSize(), 'graph grid',panel,'reads',target.reads());
    }
    await mobile.page.getByRole('combobox',{name:'Configuration area'}).selectOption('general');
    const before=mobile.reads();await mobile.page.waitForTimeout(2500);assert.equal(mobile.reads(),before);
    const audit=await instance.db.get("SELECT COUNT(*) AS n FROM audit_logs WHERE action='read_resource_metrics_live'");
    assert.equal(Number(audit.n),1);
    console.log('Live-reads audit entries across both views:',audit.n);
    console.log('PASS real backend history, six SVG graphs, follow-up automatic reads, pause, resume, time window, no reads after navigation, admin-only, desktop/mobile no overflow.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
