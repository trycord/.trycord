const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const password = 'Stability-Test-Only-27';
const out = process.env.BASELINE_OUT;
const widths = [320,390,768,1440,2560];
async function req(method, route, body, token) {
  const res = await fetch(root + route, { method, headers: {
    'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token })
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.ok(res.ok, method + ' ' + route + ': ' + res.status);
  return res.json();
}
async function register(username) {
  return req('POST','/api/auth/register',{username,displayName:username,password,termsVersion:'1.0',privacyVersion:'1.0'});
}
(async () => {
  await fs.mkdir(out,{recursive:true});
  const me = await register('stabilityoperator');
  const a = await register('baselinealpha');
  const b = await register('baselinebravo');
  const first = await req('POST','/api/dms',{userId:a.user.id},me.token);
  const second = await req('POST','/api/dms',{userId:b.user.id},me.token);
  for (let i=0;i<160;i++) await req('POST','/api/dms/'+first.id+'/messages',{
    content:'Alpha fixture '+String(i).padStart(3,'0')+'. '+('A synthetic paragraph to measure chat layout. '.repeat(5 + (i % 5))),
  },(i % 5 ? a : me).token);
  await req('POST','/api/dms/'+second.id+'/messages',{content:'Bravo fixture'},b.token);
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-dev-shm-usage']});
  const samples = [];
  try {
    for (const width of widths) {
      const browserOptions = width <= 390 ? devices['iPhone 13'] : {};
      for (let iteration=0;iteration<3;iteration++) {
        const ctx = await browser.newContext({...browserOptions,viewport:{width,height:width < 400 ? 780 : 900},reducedMotion:'reduce'});
        try {
          await ctx.addInitScript(({root,token}) => {
            localStorage.setItem('trycord.backendUrl',root);
            localStorage.setItem('trycord.token.'+root,token);
            window.layoutShifts = [];
            try { new PerformanceObserver(list => {
              for(const e of list.getEntries()) if(!e.hadRecentInput) window.layoutShifts.push([e.startTime,e.value]);
            }).observe({type:'layout-shift',buffered:true}); } catch {}
          }, {root,token:me.token});
          const page = await ctx.newPage();
          page.setDefaultTimeout(11000);
          const errors=[];
          page.on('pageerror',e=>errors.push(e.message));
          await page.goto(root+'/app/dms/'+first.id);
          const last = page.getByText(/^Alpha fixture 159\./);
          await last.waitFor({state:'attached'});
          const coldMs = await page.evaluate(()=>performance.now());
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
          await page.locator('.tb-composer-input').waitFor();
          if ([390,1440].includes(width) && iteration===0) await page.screenshot({path:out+'/dm-'+width+'.png'});
          const initial = await page.evaluate(() => ({
            nodes:document.querySelectorAll('*').length,
            renderedMessages:document.querySelectorAll('[data-chat-message]').length,
            layoutShiftTotal:window.layoutShifts.reduce((sum,e)=>sum+e[1],0),
            scriptDecodedBytes:performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.js')).reduce((n,e)=>n+e.decodedBodySize,0)
          }));
          // Use the real inbox links on small screens and never time a full reload as a SPA switch.
          async function openInbox() {
            const back=page.getByRole('button',{name:'Back to messages'});
            if(await back.isVisible()) await back.click();
            else await page.locator('a[href="/app/dms"],a[href="/app/dms/"]').filter({visible:true}).first().click();
          }
          await openInbox();
          const link=page.locator('a[href="/app/dms/'+second.id+'"]').filter({visible:true}).first();
          await link.waitFor();
          const start=await page.evaluate(()=>performance.now());
          await link.click();
          await page.getByText('Bravo fixture',{exact:true}).waitFor({state:'attached'});
          const switchMs=await page.evaluate(t=>performance.now()-t,start);
          await openInbox();
          await page.locator('a[href="/app/dms/'+first.id+'"]').filter({visible:true}).first().click();
          await last.waitFor({state:'attached'});
          for (let i=0;i<2;i++) {
            const count=await page.locator('[data-chat-message]').count();
            await page.getByRole('button',{name:'Load earlier messages'}).click();
            await page.waitForFunction(count=>document.querySelectorAll('[data-chat-message]').length>count,count);
          }
          const cdp=await ctx.newCDPSession(page);
          const {usedSize}=await cdp.send('Runtime.getHeapUsage');
          const scroll=await page.locator('.tb-convo-scroll').evaluate(box=>new Promise(resolve=>{
            const frames=[]; let last=0;
            function tick(t){
              if(last)frames.push(t-last);
              last=t;
              box.scrollTop=Math.max(150,box.scrollTop-80);
              if(frames.length<45) requestAnimationFrame(tick);
              else resolve({p95Ms:frames.sort((a,b)=>a-b)[42],over32ms:frames.filter(x=>x>32).length});
            }
            requestAnimationFrame(tick);
          }));
          const renderedAfterPagination=await page.locator('[data-chat-message]').count();
          assert.deepEqual(errors,[]);
          samples.push({width,iteration,coldMs,switchMs,initial,heapAfterPaginationBytes:usedSize,renderedAfterPagination,scroll});
        } finally { await ctx.close(); }
      }
    }
    await fs.writeFile(out+'/measurements.json',JSON.stringify({browser:browser.version(),fixtureMessages:160,samples},null,2)+'\n');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
