'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.resolve(__dirname,'../../dist');
const origin='http://127.0.0.1:41487';
const token='only-a-local-fixture-session-token';
const user={id:'fixture-reader',username:'reader',displayName:'Fixture Reader',isAdmin:false,createdAt:'2026-01-01'};
const assetType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};

(async()=>{
  const executablePath=process.env.CHROME_BIN || await require('@sparticuz/chromium').default.executablePath();
  const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    async function open(device,opts) {
      const context=await browser.newContext(device);
      const writes=[];
      let wellbeing={dndEnabled:false,quietHoursOn:false,quietStart:0,quietEnd:0};
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url()), pathname=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(pathname.startsWith('/api/')) {
          const method=route.request().method();
          if(pathname==='/api/me/wellbeing'&&method==='PATCH'){
            const body=route.request().postDataJSON();writes.push(body);wellbeing={...wellbeing,...body};
          }
          const results={
            '/api/health':{ok:true,db:'ok'},'/api/auth/ws/ticket':{ticket:null},
            '/api/users/me':user,'/api/dms':[],'/api/dms/invites':[],
            '/api/notifications':{notifications:[],unread:0},
            '/api/me/wellbeing':wellbeing,'/api/mutes':[],
            '/api/servers':[{id:'harbor',name:'Harbor'}],
            '/api/me/notification-prefs':{server:{dm:true},categories:['dm','mention']},
          };
          return route.fulfill({json:results[pathname]??[]});
        }
        let rel=pathname.replace(/^\/app\//,'').replace(/^\//,'');
        if(!path.extname(rel))rel='index.html';
        let body;
        try{body=await fs.readFile(path.join(root,rel));}catch{return route.fulfill({status:404});}
        if(rel==='index.html')body=body.toString().replace('<base href="/">','<base href="/app/">');
        return route.fulfill({body,contentType:assetType[path.extname(rel)]??'application/octet-stream'});
      });
      await context.addInitScript(({token,opts})=>{
        localStorage.setItem('trycord.backendUrl',location.origin);
        localStorage.setItem('trycord.token.'+location.origin,token);
        Object.defineProperty(navigator,'standalone',{get:()=>opts.apple});
        const query='(display-mode: standalone)';
        const nativeMedia=window.matchMedia.bind(window);
        const installed=new EventTarget();
        let value=opts.standard===true;
        Object.defineProperty(installed,'matches',{get:()=>value});
        installed.media=query;
        window.matchMedia=(search)=>search===query?installed:nativeMedia(search);
        window.setFixtureInstallMode=(mode)=>{
          value=mode;
          installed.dispatchEvent(new Event('change'));
        };
      },{token,opts});
      const page=await context.newPage();
      await page.goto(origin+'/app/settings');
      await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();
      const shell=page.locator('.tb-workspace');
      const mode=await shell.getAttribute('data-shell-mode');
      const account=page.locator('.ts-iphone-settings-account');
      assert.equal(mode, opts.expected?'iphone-web-app':null);
      assert.equal(await account.isVisible(),opts.expected);
      const profile=page.locator('[data-setting-row="/settings/profile"]');
      const minHeight=await profile.evaluate(el=>getComputedStyle(el).minHeight);
      assert.equal(minHeight,opts.expected?'54px':'48px');
      return {context,page,account,writes};
    }
    const phone=devices['iPhone 13'];
    const safari=await open(phone,{standard:false,apple:false,expected:false});
    if(process.env.QA_BROWSER_CAPTURE)await safari.page.screenshot({path:process.env.QA_BROWSER_CAPTURE});
    await safari.context.close();

    const {page,context,account,writes}=await open(phone,{standard:true,apple:false,expected:true});
    const screenshot=async suffix=>{
      if(process.env.QA_CAPTURE_DIR)await page.screenshot({path:path.join(process.env.QA_CAPTURE_DIR,`Trycord-iPhone-Settings-${suffix}.png`)});
    };
    await screenshot('Directory');
    await account.click();
    await page.getByRole('heading',{name:'Profile',exact:true}).waitFor();
    const back=page.getByRole('link',{name:'Back to settings'});
    const ornaments=page.locator('.tc-app-winter');
    if(await ornaments.isVisible()){
      const [linkRect,decorRect]=await Promise.all([back.boundingBox(),ornaments.boundingBox()]);
      assert.ok(linkRect&&decorRect&&linkRect.y>=decorRect.y+decorRect.height,'seasonal decor must not cover the Back target');
    }
    await screenshot('Profile');
    const portraitHeader=page.locator('.ts-settings-route');
    if(await ornaments.isVisible()){
      assert.equal(await portraitHeader.evaluate(el=>parseFloat(getComputedStyle(el).paddingTop)),26);
      for(const [attribute,value] of [['data-visual-effects','minimal'],['data-visual-contrast','high']]){
        const original=await page.evaluate(([attribute,value])=>{
          const root=document.documentElement;
          const original=root.getAttribute(attribute);root.setAttribute(attribute,value);
          return original;
        },[attribute,value]);
        assert.equal(await portraitHeader.evaluate(el=>parseFloat(getComputedStyle(el).paddingTop)),4);
        await page.evaluate(([attribute,original])=>original===null?document.documentElement.removeAttribute(attribute):
          document.documentElement.setAttribute(attribute,original),[attribute,original]);
      }
    }
    await page.getByRole('link',{name:'Back to settings'}).click();
    await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();
    await page.locator('[data-setting-row="/settings/notifications"]').click();
    const dnd=page.getByRole('switch',{name:'Do not disturb'});
    await dnd.waitFor();
    assert.equal(await dnd.getAttribute('aria-checked'),'false');
    await dnd.focus();await page.keyboard.press('Space');
    await page.waitForFunction(()=>document.querySelector('[aria-label="Do not disturb"]')?.getAttribute('aria-checked')==='true');
    assert.deepEqual(writes,[{dndEnabled:true}]);
    await page.getByLabel('When quiet hours begin').selectOption('22');
    await page.getByLabel('When quiet hours end').selectOption('7');
    await page.getByRole('button',{name:'Save quiet hours'}).click();
    await page.getByText('The quiet hours are set.',{exact:true}).waitFor();
    assert.deepEqual(writes[1],{quietHoursOn:true,quietStart:1320,quietEnd:420});
    assert.equal(await page.locator('.ts-settings-page').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    await screenshot('Notifications');
    await page.getByText('Community notifications and muted channels',{exact:true}).click();
    await page.getByRole('switch',{name:'Direct messages in this community'}).waitFor();
    await page.getByText('Nothing muted.',{exact:false}).waitFor();
    await context.close();

    const landscape=await open({...phone,viewport:{width:844,height:390}},{standard:true,apple:false,expected:true});
    await landscape.account.click();
    await landscape.page.getByRole('heading',{name:'Profile',exact:true}).waitFor();
    const landscapeHeading=await landscape.page.locator('.ts-settings-route').boundingBox();
    assert.ok(landscapeHeading&&landscapeHeading.y>=30,'landscape route sits below the widest seasonal decoration');
    await landscape.context.close();
    for(const device of [devices['iPad Mini'],devices['Pixel 7'],{viewport:{width:1280,height:854}}]){
      const control=await open(device,{standard:true,apple:false,expected:false});
      await control.context.close();
    }
    console.log('PASS installed iPhone: directory/profile/back, notification keyboard switch and quiet-hours API, community/mute disclosure, no overflow; Safari/iPad/Android/desktop presentation unchanged');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
