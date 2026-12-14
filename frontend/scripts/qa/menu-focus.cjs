const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const password = 'Stability-Test-Only-27';
async function req(method, route, body, token) {
  const res = await fetch(root + route, { redirect: 'error', method, headers: {
    'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token })
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.ok(res.ok, method + ' ' + route + ': ' + res.status);
  return res.json();
}
async function register(username) {
  return req('POST','/api/auth/register',{username,displayName:username,password,termsVersion:'1.0',privacyVersion:'1.0'});
}
(async () => {
  const me=await register('stabilityoperator'), person=await register('menurecipient');
  const dm=await req('POST','/api/dms',{userId:person.user.id},me.token);
  await req('POST','/api/dms/'+dm.id+'/messages',{content:'Keyboard menu anchor'},me.token);
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:260},reducedMotion:'reduce',serviceWorkers:'block'});
    await page.route(url => url.origin !== root, route => route.abort('blockedbyclient'));
    await page.routeWebSocket(url => url.origin !== root.replace('http:', 'ws:'), socket => socket.close());
    await page.addInitScript(({root,token})=>{
      localStorage.setItem('trycord.backendUrl',root);
      localStorage.setItem('trycord.token.'+root,token);
    },{root,token:me.token});
    await page.goto(root+'/app/dms/'+dm.id);
    await page.getByText('Keyboard menu anchor',{exact:true}).waitFor();
    const opener=page.getByRole('button',{name:'More actions for this message'});
    await opener.focus();
    await page.keyboard.press('Enter');
    const menu=page.getByRole('menu',{name:'Message actions'});
    await menu.waitFor();
    const measure=()=>menu.evaluate(el=>{
      const menu=el.getBoundingClientRect();
      const item=document.activeElement.getBoundingClientRect();
      return {y:el.scrollTop, top:item.top, bottom:item.bottom, menuTop:menu.top, menuBottom:menu.bottom,
        timeline:document.querySelector('.tb-convo-scroll').scrollTop, label:document.activeElement.textContent};
    });
    const first=await measure();
    await page.keyboard.press('End');
    const last=await measure();
    if(process.env.MENU_CAPTURE) await page.screenshot({path:process.env.MENU_CAPTURE});
    assert.notEqual(last.label,first.label,'focus moved to another action');
    assert.equal(last.timeline,first.timeline,'message history did not move');
    assert.ok(last.top>=last.menuTop && last.bottom<=last.menuBottom+1,
      'focused action must be fully visible inside the menu: '+JSON.stringify(last));
    await page.keyboard.press('Home');
    assert.equal((await measure()).label,first.label);
    await page.keyboard.press('Escape');
    assert.equal(await opener.evaluate(el=>document.activeElement===el),true);
    for (const key of ['Tab', 'Shift+Tab']) {
      await opener.focus();
      await page.keyboard.press(key);
      const expected = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
      assert.ok(expected && expected !== 'More actions for this message');
      await opener.focus();
      await page.keyboard.press('Enter');
      await menu.waitFor();
      await page.keyboard.press(key);
      await menu.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), expected,
        key + ' must dismiss and continue from the opener in one press');
    }
    console.log('PASS short-window real DM menu: End/Home reveal the focused action, timeline does not scroll, Escape restores the opener, and Tab continues navigation.');
    const mobile = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true,
      hasTouch:true, reducedMotion:'reduce', serviceWorkers:'block' });
    await mobile.route(url => url.origin !== root, route => route.abort('blockedbyclient'));
    await mobile.routeWebSocket(url => url.origin !== root.replace('http:', 'ws:'), socket => socket.close());
    await mobile.addInitScript(({root,token})=>{
      localStorage.setItem('trycord.backendUrl',root);
      localStorage.setItem('trycord.token.'+root,token);
    },{root,token:me.token});
    await mobile.goto(root+'/app/dms/'+dm.id);
    mobile.setDefaultTimeout(7500);
    const message = mobile.getByText('Keyboard menu anchor',{exact:true});
    await message.waitFor();
    const box = await message.boundingBox();
    assert.ok(box);
    const cdp = await mobile.context().newCDPSession(mobile);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:box.x+5,y:box.y+5}]});
    await mobile.getByRole('menu',{name:'Message actions'}).waitFor();
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    await mobile.getByRole('menuitem',{name:'Reply in thread'}).tap();
    await mobile.getByRole('textbox',{name:'Reply in thread'}).waitFor();
    console.log('PASS mobile DM: touch hold opens message actions and Reply opens the actual composer.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
