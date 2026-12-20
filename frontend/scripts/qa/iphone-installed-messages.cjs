'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium,devices}=require('playwright-core');
const root=path.resolve(__dirname,'../../dist');
const origin='http://127.0.0.1:41488';
const token='only-a-local-fixture-session-token';
const user={id:'fixture-reader',username:'reader',displayName:'Fixture Reader',isAdmin:false,createdAt:'2026-01-01'};
const friend={id:'fixture-friend',username:'marin',displayName:'Marin',avatarUrl:null};
const convo={id:'fixture-dm',peer:friend,unreadCount:2,lastMessage:{
  id:'fixture-message',authorId:'fixture-friend',conversationId:'fixture-dm',content:'See you in the harbor.',authorName:'Marin',createdAt:'2026-12-20T21:40:00Z',
}};
const assetType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};

(async()=>{
  const executablePath=process.env.CHROME_BIN || await require('@sparticuz/chromium').default.executablePath();
  const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    async function open(device,opts) {
      const context=await browser.newContext(device);
      const authenticated=[];
      const outbound=[];
      const key='/api/dms/fixture-dm/messages';
      const history=[...Array.from({length:9},(_,i)=>({...convo.lastMessage,id:'initial-'+i,
        authorId:i%2?user.id:friend.id,authorName:i%2?'Fixture Reader':'Marin',
        content:'Test history, message '+(i+1),createdAt:new Date('2026-12-20T20:00:00Z').toISOString()})),convo.lastMessage];
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url()), pathname=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(pathname.startsWith('/api/')) {
          const auth=route.request().headers().authorization;
          if(pathname==='/api/users/me'||pathname==='/api/dms'){
            assert.equal(auth,'Bearer '+token);
            authenticated.push(pathname);
          }
          if(pathname===key && route.request().method()==='POST'){
            assert.equal(auth,'Bearer '+token);
            const body=route.request().postDataJSON();outbound.push(body);
            const row={...convo.lastMessage,id:'fixture-confirmed',content:body.content,
              authorId:user.id,authorName:'Fixture Reader',createdAt:'2026-12-20T21:41:00Z'};
            history.push(row);
            return route.fulfill({json:row});
          }
          if(pathname.endsWith('/encryption'))return route.fulfill({json:{enabled:false}});
          const results={
            '/api/health':{ok:true,db:'ok'},'/api/auth/ws/ticket':{ticket:null},
            '/api/users/me':user,'/api/dms':[convo],'/api/dms/invites':[],
            '/api/dms/fixture-dm':{...convo,members:[user,friend],messages:history,isGroup:false},
            '/api/notifications':{notifications:[],unread:0},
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
      assert.equal(mode, opts.expected?'iphone-web-app':null);
      assert.ok(authenticated.includes('/api/users/me')&&authenticated.includes('/api/dms'));
      return {context,page,shell,outbound};
    }
    const phone=devices['iPhone 13'];
    const safari=await open(phone,{standard:false,apple:false,expected:false});
    assert.equal(await safari.page.locator('.tb-iphone-messages-eyebrow').isVisible(),false);
    assert.equal(await safari.page.locator('.tb-dm-inbox-filter').evaluate(el=>getComputedStyle(el).position),'static');
    await safari.context.close();

    const {context,page,shell,outbound}=await open(phone,{standard:true,apple:false,expected:true});
    const search=page.getByRole('searchbox',{name:'Search conversations'});
    assert.equal(await page.locator('.tb-iphone-messages-eyebrow').isVisible(),true);
    assert.equal(await page.locator('.tb-dm-inbox-filter').evaluate(el=>getComputedStyle(el).position),'sticky');
    assert.ok(await page.locator('.tb-dm-mobile-bar h1').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>29));
    await search.fill('no matching conversation');
    await page.getByText('No conversations match your search.').waitFor();
    await search.fill('marin');
    const card=page.getByRole('link',{name:/Marin/});
    await card.waitFor();
    await search.fill('');
    await search.blur();
    if(process.env.QA_INBOX_CAPTURE)await page.screenshot({path:process.env.QA_INBOX_CAPTURE});
    await card.click();
    await page.waitForURL('**/dms/fixture-dm');
    assert.equal(await shell.getAttribute('data-shell-mode'),'iphone-web-app');
    await page.getByText('See you in the harbor.',{exact:true}).waitFor();
    const composer=page.getByRole('textbox',{name:'Message Marin'});
    await composer.waitFor();
    const title=page.getByRole('heading',{name:'Marin',exact:true});
    const trim=page.locator('.tc-app-winter');
    if(await trim.isVisible()){
      const [a,b]=await Promise.all([title.boundingBox(),trim.boundingBox()]);
      assert.ok(a.y>=b.y+b.height,'seasonal trim must not overlap chat title');
    }
    if(process.env.QA_CHAT_CAPTURE)await page.screenshot({path:process.env.QA_CHAT_CAPTURE});
    if(await trim.isVisible()){
      await page.setViewportSize({width:844,height:390});
      await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.tb-dm-chat > .tb-convo-head')).paddingTop)>=30);
      const [a,b]=await Promise.all([title.boundingBox(),trim.boundingBox()]);
      assert.ok(a.y>=b.y+b.height,'landscape trim must not overlap chat title');
    }
    await page.setViewportSize({width:320,height:410});
    await composer.fill('Sent from the shortened viewport.');
    assert.equal(await composer.evaluate(el=>document.activeElement===el),true);
    const submit=page.getByRole('button',{name:'Send',exact:true});
    const area=await page.evaluate(()=>{
      const view=document.querySelector('.tb-convo-scroll');
      const input=document.querySelector('.tb-composer-input');
      const box=input.getBoundingClientRect();
      return {history:Math.round(view.clientHeight),scrollHeight:view.scrollHeight,
        right:box.right,bottom:box.bottom,width:innerWidth,height:innerHeight,
        composerMax:getComputedStyle(input).maxBlockSize,overflow:document.documentElement.scrollWidth>innerWidth,
        layout:['.tb-workspace','.tb-stage','.tb-dm-chat','.tb-convo-head','.tb-convo-scroll','.tb-message-composer'].map(selector=>{
          const el=document.querySelector(selector);const rect=el.getBoundingClientRect();const style=getComputedStyle(el);
          return [selector,rect.y,rect.height,style.display,style.gridTemplateRows,style.overflowY];
        })};
    });
    assert.ok(area.history>100&&area.scrollHeight>area.history,'conversation history must scroll independently: '+JSON.stringify(area));
    assert.ok(area.right<=area.width&&area.bottom<=area.height&&!area.overflow,'composer must fit short viewport');
    assert.equal(area.composerMax,'80px');
    if(process.env.QA_SHORT_CAPTURE)await page.screenshot({path:process.env.QA_SHORT_CAPTURE});
    const sent=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/dms/fixture-dm/messages'
      && response.request().method()==='POST' && response.ok());
    await submit.click();
    await sent;
    await page.getByText('Sent from the shortened viewport.',{exact:true}).waitFor();
    assert.equal(outbound.length,1);
    assert.equal(outbound[0].content,'Sent from the shortened viewport.');
    await page.waitForFunction(()=>document.querySelector('.tb-composer-input')?.value==='');
    await page.getByRole('button',{name:'Back to messages'}).click();
    await page.waitForURL('**/dms');
    await card.waitFor();
    await context.close();
    console.log('PASS installed inbox/search and DM history/composer/send/back; regular mobile control unchanged;',JSON.stringify(area));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
