'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.resolve(__dirname,'../../dist');
const origin='http://127.0.0.1:41487';
const token='only-a-local-fixture-session-token';
const user={id:'fixture-reader',username:'reader',displayName:'Fixture Reader',isAdmin:false,createdAt:'2026-01-01'};
const friend={id:'fixture-friend',username:'marin',displayName:'Marin',avatarUrl:null};
const convo={id:'fixture-dm',peer:friend,unreadCount:2,lastMessage:{
  id:'fixture-message',content:'See you in the harbor.',authorName:'Marin',createdAt:'2026-12-20T21:40:00Z',
}};
const assetType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};

(async()=>{
  const executablePath=process.env.CHROME_BIN || await require('@sparticuz/chromium').default.executablePath();
  const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    async function open(device,opts) {
      const context=await browser.newContext(device);
      const authenticated=[];
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url()), pathname=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(pathname.startsWith('/api/')) {
          const auth=route.request().headers().authorization;
          if(pathname==='/api/users/me'||pathname==='/api/dms'){
            assert.equal(auth,'Bearer '+token);
            authenticated.push(pathname);
          }
          const results={
            '/api/health':{ok:true,db:'ok'},'/api/auth/ws/ticket':{ticket:null},
            '/api/users/me':user,'/api/dms':[convo],'/api/dms/invites':[],
            '/api/dms/fixture-dm':{...convo,members:[user,friend],messages:[],isGroup:false},
            '/api/notifications':{notifications:[],unread:0},
            '/api/servers':[{id:'fixture-guild',name:'Harbor Workshop',ownerId:user.id}],
            '/api/servers/fixture-guild':{id:'fixture-guild',name:'Harbor Workshop',ownerId:user.id},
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
      await page.goto(origin+'/app/dms');
      await page.locator('.tb-workspace').waitFor();
      await page.getByText('See you in the harbor.',{exact:false}).first().waitFor();
      const shell=page.locator('.tb-workspace');
      const mode=await shell.getAttribute('data-shell-mode');
      const dock=page.getByRole('navigation',{name:'Mobile shortcuts'});
      assert.equal(mode, opts.expected?'iphone-web-app':null);
      if(await dock.count()){
        assert.equal(await dock.evaluate(el=>getComputedStyle(el).borderTopLeftRadius),opts.expected?'26px':'0px');
        assert.equal(await dock.getByRole('link').count(),4,'installed shell must preserve destinations');
      }
      assert.ok(authenticated.includes('/api/users/me')&&authenticated.includes('/api/dms'));
      return {context,page,shell,dock};
    }
    const phone=devices['iPhone 13'];
    const safari=await open(phone,{standard:false,apple:false,expected:false});
    if(process.env.QA_BROWSER_CAPTURE)await safari.page.screenshot({path:process.env.QA_BROWSER_CAPTURE});
    await safari.page.evaluate(()=>window.setFixtureInstallMode(true));
    await safari.page.waitForFunction(()=>document.querySelector('.tb-workspace')?.dataset.shellMode==='iphone-web-app');
    await safari.page.evaluate(()=>window.setFixtureInstallMode(false));
    await safari.page.waitForFunction(()=>!document.querySelector('.tb-workspace')?.dataset.shellMode);
    await safari.context.close();

    const installed=await open(phone,{standard:true,apple:false,expected:true});
    if(process.env.QA_IPHONE_CAPTURE)await installed.page.screenshot({path:process.env.QA_IPHONE_CAPTURE});
    const background=locator=>locator.evaluate(el=>getComputedStyle(el).backgroundColor);
    const messages=installed.dock.getByRole('link',{name:'Messages'});
    const atlas=installed.dock.getByRole('button',{name:'Open Atlas'});
    const idle='rgba(0, 0, 0, 0)';
    assert.notEqual(await background(messages),idle,'the current destination needs a visible marker');
    assert.equal(await background(atlas),idle,'closed Atlas must not look selected');
    assert.equal(await atlas.evaluate(el=>getComputedStyle(el).borderTopColor),idle,
      'closed Atlas must not inherit the accent rim');
    await atlas.click();
    const sheet=installed.page.getByRole('dialog',{name:'Atlas'});
    await sheet.waitFor();
    assert.equal(await installed.dock.getAttribute('data-atlas-open'),'true');
    assert.equal(await background(messages),idle,'Atlas and the underlying route must not be highlighted together');
    assert.notEqual(await background(atlas),idle,'open Atlas should own the visible marker');
    const harbor=sheet.getByRole('button',{name:'Harbor Workshop'});
    await harbor.focus();
    await harbor.press('Enter');
    const back=sheet.getByRole('button',{name:'Back · Atlas'});
    await back.waitFor();
    assert.equal(await back.evaluate(el=>document.activeElement===el),true);
    if(process.env.QA_ATLAS_CAPTURE)await installed.page.screenshot({path:process.env.QA_ATLAS_CAPTURE});
    await back.click();
    await back.waitFor({state:'hidden'});
    assert.equal(await harbor.evaluate(el=>el===document.activeElement),true);
    await installed.page.getByRole('button',{name:'Close Atlas',exact:true}).first().click();
    assert.notEqual(await background(messages),idle,'closing Atlas must restore the route marker');
    await installed.page.getByRole('dialog',{name:'Atlas'}).waitFor({state:'hidden'});
    await installed.page.getByText('See you in the harbor.',{exact:false}).first().click();
    await installed.page.waitForURL('**/dms/fixture-dm');
    assert.equal(await installed.shell.getAttribute('data-shell-mode'),'iphone-web-app');
    await installed.context.close();

    const landscape=await open({...phone,viewport:{width:956,height:440},screen:{width:956,height:440}},
      {standard:true,apple:false,expected:true});
    const navBounds=await landscape.dock.boundingBox(),stageBounds=await landscape.page.locator('#stage').boundingBox();
    assert.ok(navBounds.x>=10&&navBounds.x+navBounds.width<=946&&navBounds.y+navBounds.height<=440,
      'wide iPhone dock should remain reachable without horizontal or vertical clipping');
    assert.ok(stageBounds.y+stageBounds.height<=navBounds.y,'stage and dock cannot overlap in wide landscape');
    assert.equal(await landscape.dock.getByRole('link',{name:'Messages'}).evaluate(el=>getComputedStyle(el).flexDirection),'row');
    if(process.env.QA_LANDSCAPE_CAPTURE)await landscape.page.screenshot({path:process.env.QA_LANDSCAPE_CAPTURE});
    await landscape.context.close();
    const legacy=await open(phone,{standard:false,apple:true,expected:true});await legacy.context.close();
    const iPad=await open(devices['iPad Mini'],{standard:true,apple:true,expected:false});await iPad.context.close();
    const desktop=await open({viewport:{width:1280,height:854}},{standard:true,apple:false,expected:false});await desktop.context.close();
    const android=await open(devices['Pixel 7'],{standard:true,apple:false,expected:false});await android.context.close();
    console.log('PASS built Trycord: iPhone Home Screen select/deselect (both signals), Safari/iPad/desktop/Android controls, same authenticated API, single active marker, Atlas push/pop/focus, 956px-wide landscape and DM route');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
