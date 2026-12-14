const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const version = require('../../../backend/package.json').version;
const { name } = require('../../release-names.json').find(release => release.version === version);
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    for (const viewport of [devices['iPhone 13'].viewport,{width:1440,height:900}]) {
      const ctx = await browser.newContext({...(viewport.width < 500 ? devices['iPhone 13'] : {}),viewport,serviceWorkers:'block'});
      try {
        await ctx.route(u=>u.origin!==root,r=>r.abort('blockedbyclient'));
        await ctx.routeWebSocket(u=>u.origin!==root.replace('http:','ws:'),s=>s.close());
        await ctx.addInitScript(root=>localStorage.setItem('trycord.backendUrl',root),root);
        let offline=false;
        await ctx.route(u=>u.origin===root && /\/api\/health\/?$/.test(u.pathname),r=>offline
          ? r.fulfill({status:503,json:{error:{message:'Offline test'}}})
          : r.fulfill({status:200,json:{ok:true,db:'ok',version:'legacy-backend-test'}}));
        const page=await ctx.newPage();
        await page.goto(root+'/app/home/status');
        const build=page.getByLabel('Web app build',{exact:true});
        await build.getByText(name,{exact:true}).waitFor();
        await build.getByText(version,{exact:true}).waitFor();
        await page.getByText('Connected server version',{exact:true}).waitFor();
        await page.getByText('legacy-backend-test',{exact:true}).waitFor();
        assert.equal(await build.getByText('legacy-backend-test',{exact:true}).count(),0);
        const horizontal=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
        assert.equal(horizontal,false,'status screen must not overflow');
        offline=true;
        await page.getByRole('button',{name:'Check again'}).click();
        await page.getByText(/The health check did not succeed/).waitFor();
        await build.getByText(version,{exact:true}).waitFor();
        console.log('PASS '+viewport.width+': distinct web/server versions; web build remains visible when health fails');
      } finally {await ctx.close();}
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
