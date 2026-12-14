const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const root = 'http://127.0.0.1:' + (process.env.QA_PORT || '10021');
const password = 'Stability-Test-Only-27';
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
  const me=await register('stabilityoperator'), person=await register('menurecipient');
  const dm=await req('POST','/api/dms',{userId:person.user.id},me.token);
  await req('POST','/api/dms/'+dm.id+'/messages',{content:'Keyboard menu anchor'},me.token);
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:260},reducedMotion:'reduce'});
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
    console.log('PASS short-window real DM menu: End/Home reveal the focused action, timeline does not scroll, Escape restores the opener.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
