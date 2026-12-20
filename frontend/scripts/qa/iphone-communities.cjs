'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.resolve(__dirname,'../../dist');
const origin='http://127.0.0.1:41488';
const token='only-a-local-fixture-session-token';
const user={id:'fixture-reader',username:'reader',displayName:'Fixture Reader',isAdmin:false,createdAt:'2026-01-01'};
const community={id:'harbor',name:'Signal Harbor',description:'A workshop for people building their own communities.',member_count:29};
const channels=[
  {id:'welcome',type:'text',name:'welcome',topic:'Start here and tell us what you’re building.',category_id:'atrium',position:0},
  {id:'build-log',type:'text',name:'build-log',topic:'Share what you shipped today.',category_id:'atrium',position:1},
  {id:'hangout',type:'voice',name:'hangout',category_id:'atrium',position:2},
];
const categories=[{id:'atrium',name:'Atrium',position:0}];
const assetType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};

(async()=>{
  const executablePath=process.env.CHROME_BIN || await require('@sparticuz/chromium').default.executablePath();
  const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    async function open(installed,canManage=false,device=devices['iPhone 13']){
      const context=await browser.newContext(device);
      const local={...community,permissions:canManage?['MANAGE_CHANNELS','MANAGE_SERVER']:[]};
      const requests=[];
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url()), pathname=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(pathname.startsWith('/api/')) {
          if(pathname.startsWith('/api/servers')){
            assert.equal(route.request().headers().authorization,'Bearer '+token);
            requests.push(pathname);
          }
          const results={
            '/api/health':{ok:true,db:'ok'},'/api/auth/ws/ticket':{ticket:null},
            '/api/users/me':user,'/api/servers':[local],'/api/servers/harbor':local,
            '/api/servers/harbor/channels':{channels,categories},
            '/api/servers/harbor/channels/welcome/overrides':{effective:[]},
            '/api/servers/harbor/channels/build-log/overrides':{effective:[]},
            '/api/channels/welcome/messages':[],'/api/channels/build-log/messages':[],
            '/api/mutes':['hangout'],'/api/notifications':{notifications:[],unread:0},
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
      await context.addInitScript(({token,installed})=>{
        localStorage.setItem('trycord.backendUrl',location.origin);
        localStorage.setItem('trycord.token.'+location.origin,token);
        Object.defineProperty(navigator,'standalone',{get:()=>installed});
      },{token,installed});
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(origin+'/app/communities');
      await page.getByRole('link',{name:'Open Signal Harbor'}).waitFor();
      return {context,page,requests,errors};
    }

    const read=await open(true);
    const {page}=read;
    const directory=page.getByRole('region',{name:'Joined local communities'});
    const filter=directory.getByRole('searchbox',{name:'Filter your communities'});
    assert.equal(await page.locator('.tb-workspace').getAttribute('data-shell-mode'),'iphone-web-app');
    await filter.fill('unmatched');await page.getByText('No joined communities match this filter.').waitFor();
    await filter.fill('signal');
    const door=directory.getByRole('link',{name:'Open Signal Harbor'});
    assert.ok((await door.boundingBox()).height>=44);
    assert.ok(await door.locator('.tb-iphone-community-arrow').isVisible());
    await filter.press('Escape');
    if(process.env.QA_COMMUNITY_DIRECTORY)await page.screenshot({path:process.env.QA_COMMUNITY_DIRECTORY});
    await door.click();await page.waitForURL('**/server/harbor');
    const pages=page.getByRole('navigation',{name:'Community pages'});
    await pages.getByRole('link',{name:'Channels'}).click();await page.waitForURL('**/server/harbor/channels');
    const channelsPage=page.locator('.tb-iphone-channel-directory');
    await channelsPage.getByRole('link',{name:'welcome'}).waitFor();
    assert.equal(await pages.getByRole('link',{name:'Channels'}).getAttribute('aria-current'),'page');
    assert.equal(await channelsPage.getByRole('button',{name:'New channel',exact:true}).count(),0);
    await channelsPage.getByRole('link',{name:'welcome'}).click();await page.waitForURL('**/channel/welcome');
    const dock=page.getByRole('navigation',{name:'Mobile shortcuts'});
    await dock.getByRole('button',{name:'Open Atlas'}).click();
    const atlas=page.getByRole('dialog',{name:'Atlas'});
    const sidebar=atlas.locator('.tb-community-column');
    await sidebar.getByRole('heading',{name:'Channels',exact:true}).waitFor();
    const welcome=sidebar.getByRole('link',{name:'welcome',exact:true});
    await welcome.waitFor();
    assert.equal(await welcome.getAttribute('aria-current'),'page');
    assert.ok((await welcome.boundingBox()).height>=48);
    const actions=sidebar.getByRole('button',{name:'Actions for welcome'});
    assert.ok((await actions.boundingBox()).width>=44 && (await actions.boundingBox()).height>=44);
    await actions.click();
    const menu=page.getByRole('menu');
    await menu.getByRole('menuitem',{name:'Open channel'}).waitFor();
    assert.equal(await menu.getByRole('menuitem',{name:'Edit channel'}).count(),0);
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    const category=sidebar.getByRole('button',{name:'Atrium'});
    await category.click();assert.equal(await category.getAttribute('aria-expanded'),'false');
    await welcome.waitFor({state:'hidden'});
    await category.click();await welcome.waitFor();
    if(process.env.QA_COMMUNITY_ATLAS)await page.screenshot({path:process.env.QA_COMMUNITY_ATLAS});
    await sidebar.getByRole('link',{name:'build-log',exact:true}).click();
    await page.waitForURL('**/channel/build-log');
    await atlas.waitFor({state:'hidden'});
    assert.ok(read.requests.includes('/api/servers/harbor/channels'));
    assert.deepEqual(read.errors,[]);
    await read.context.close();

    const manager=await open(true,true);
    await manager.page.getByRole('link',{name:'Open Signal Harbor'}).click();
    await manager.page.getByRole('navigation',{name:'Community pages'}).getByRole('link',{name:'Channels'}).click();
    await manager.page.getByRole('button',{name:'New channel',exact:true}).waitFor();
    await manager.page.getByRole('navigation',{name:'Mobile shortcuts'}).getByRole('button',{name:'Open Atlas'}).click();
    const create=manager.page.getByRole('button',{name:'Channel list actions'});
    await create.click();
    await manager.page.getByRole('menuitem',{name:'Create category'}).waitFor();
    assert.deepEqual(manager.errors,[]);
    await manager.context.close();

    for(const device of [devices['iPhone 13'],{viewport:{width:1280,height:854}}]){
      const control=await open(false,false,device);
      assert.equal(await control.page.locator('.tb-workspace').getAttribute('data-shell-mode'),null);
      assert.equal(await control.page.locator('.tb-iphone-community-arrow').isVisible(),false);
      await control.page.getByRole('link',{name:'Open Signal Harbor'}).click();
      if(device.isMobile)await control.page.getByRole('navigation',{name:'Mobile shortcuts'}).getByRole('button',{name:'Open Atlas'}).click();
      await control.page.locator('.tb-community-column .tb-channel').first().waitFor();
      assert.equal(await control.page.locator('.tb-iphone-channel-heading').isVisible(),false);
      assert.deepEqual(control.errors,[]);
      await control.context.close();
    }

    console.log('PASS built Trycord: installed iPhone Communities filter→overview→Channels→conversation→Atlas; touch targets, category collapse, reader/manager permission controls and Safari/desktop presentation controls.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
