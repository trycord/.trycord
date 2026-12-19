const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium, devices } = require(process.env.QA_PLAYWRIGHT || 'playwright-core');
const root = path.resolve(__dirname, '../../..');
const dist = path.resolve(process.env.QA_DIST || path.join(root, 'frontend/dist'));
const port = Number(process.env.QA_PORT || 5476);
const screenshots = path.resolve(process.env.QA_SCREENSHOTS || '/tmp/trycord-frost-rail-shots');
const local = 'http://127.0.0.1:' + port;
const { startInstance, registerUser } = require(root + '/backend/tests/helpers/instance');
(async () => {
  assert.ok(process.env.CHROME_BIN, 'Set CHROME_BIN to a Chromium executable');
  const instance = await startInstance({ port, env: { TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:dist,TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local } });
  let browser;
  try {
    await fs.mkdir(screenshots, {recursive:true});
    const owner=await registerUser(instance,'frost_owner');
    const reader=await registerUser(instance,'frost_reader');
    const other=await registerUser(instance,'frost_other');
    const place=(await owner.post('/api/servers',{name:'Aurora Studio'})).data;
    const second=(await owner.post('/api/servers',{name:'Silent Harbor'})).data;
    const join = async (user,server) => assert.equal((await user.post('/api/servers/join/'+server.joinCode,{})).status,200);
    await join(reader,place); await join(other,place); await join(reader,second); await join(other,second);
    const message = async (server,content) => assert.equal((await owner.post('/api/channels/'+server.channelId+'/messages',{content})).status,200);
    assert.equal((await reader.post('/api/mutes',{channelId:second.channelId})).status,200);
    assert.equal((await other.post('/api/mutes',{channelId:second.channelId})).status,200);
    await message(place,'Fresh community activity');
    await message(second,'Muted and not eligible for the rail');
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-background-networking']});
    const run = async mobile => {
      const account=mobile?'frost_other':'frost_reader';
      const ctx=await browser.newContext(mobile?{...devices['iPhone 13'],serviceWorkers:'block'}:{viewport:{width:1440,height:900},serviceWorkers:'block'});
      try {
        await ctx.route('**/*',route=>new URL(route.request().url()).origin===local?route.continue():route.abort());
        const page=await ctx.newPage(); page.setDefaultTimeout(22000);
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(local+'/app/login');
        await page.getByLabel('Username or email').fill(account);
        await page.locator('input[autocomplete=current-password]').fill('correct-horse-battery');
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.waitForURL(/\/app\/(?!login)/);
        // Home has global navigation, not the community rail. Open the other
        // community so the target channel is still unread when the rail mounts.
        await page.goto(local+'/app/server/'+second.serverId);
        if(mobile) await page.getByRole('button',{name:'Open section navigation'}).click();
        const rail=page.getByRole('navigation',{name:'Your places'});
        const token=rail.getByRole(mobile?'button':'link',{name:'Aurora Studio, unread messages',exact:true});
        await token.waitFor();
        assert.equal(await token.locator('.tb-community-activity-badge').innerText(),'');
        const muted=rail.getByRole(mobile?'button':'link',{name:'Silent Harbor',exact:true});
        assert.equal(await muted.locator('.tb-community-activity-badge').count(),0);
        await message(place,'@'+account+' test mention');
        const mention=rail.getByRole(mobile?'button':'link',{name:'Aurora Studio, unread messages, 1 mention',exact:true});
        await mention.waitFor();
        assert.equal(await mention.locator('.tb-community-activity-badge').innerText(),'1');
        assert.ok((await mention.evaluate(el=>getComputedStyle(el).boxShadow)).includes('inset'));
        await page.screenshot({path:path.join(screenshots,(mobile?'mobile':'desktop')+'.png')});
        await mention.click();
        await page.getByRole('link',{name:/general/i}).first().click();
        await page.waitForURL(new RegExp('/server/'+place.serverId+'/channel/'+place.channelId));
        await page.getByText('Fresh community activity',{exact:true}).waitFor();
        if(mobile){
          await page.getByRole('button',{name:'Open section navigation'}).click();
        }
        const clear=rail.getByRole(mobile?'button':'link',{name:'Aurora Studio',exact:true});
        await clear.waitFor();
        assert.equal(await clear.locator('.tb-community-activity-badge').count(),0);
        assert.deepEqual(errors,[]);
        console.log(mobile?'mobile Atlas':'desktop rail','plain dot, mention count, muted suppression, viewing clears');
      } finally {await ctx.close();}
    };
    await run(false);
    await run(true);
  } finally {await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
