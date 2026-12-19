const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/trycord-activities-platforms';
(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_platform'}});
 const local=instance.baseUrl;
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_platform');
  const settings=await owner.put('/api/admin/settings',{'activities.andromedaSolo':true,'activities.velocitySolo':true});
  assert.equal(settings.status,200,JSON.stringify(settings.data));
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const mobile of [false,true]){
   const context=await browser.newContext(mobile?{...devices['iPhone 13'],viewport:{width:844,height:390},deviceScaleFactor:1}:{viewport:{width:1366,height:840}});
   await context.route(url=>url.origin!==local,r=>r.abort());
   await context.addInitScript(({local,token})=>{
    localStorage.setItem('trycord.backendUrl',local);localStorage.setItem('trycord.token.'+local,token);
   },{local,token:owner.token});
   const library=await context.newPage();
   await library.goto(local+'/app/home/activities');
   const cross=library.getByRole('region',{name:'Mobile + Desktop'});
   const exclusive=library.getByRole('region',{name:'Desktop Only'});
   if(mobile)await exclusive.getByText('Velocity requires desktop controls.',{exact:true}).waitFor();
   else await exclusive.getByRole('link',{name:'Open Velocity',exact:true}).waitFor();
   await cross.getByRole('link',{name:'Open Andromeda',exact:true}).waitFor();
   assert.equal(await exclusive.getByRole('heading',{name:'Velocity',exact:true}).count(),1);
   assert.equal(await exclusive.getByText('Desktop-only games need a mouse or trackpad.').isVisible(),mobile,'input guidance accounts for touch capability');
   await library.screenshot({path:path.join(out,'library-'+(mobile?'mobile':'desktop')+'.png'),fullPage:true});
   if(mobile){
    await library.goto(local+'/app/home/velocity');
    await library.getByRole('heading',{name:'Velocity needs desktop controls',exact:true}).waitFor();
    assert.equal(await library.getByRole('button',{name:'Start race',exact:true}).count(),0);
   }else{
    await exclusive.getByRole('link',{name:'Open Velocity',exact:true}).click();
    await library.getByRole('button',{name:'Start race',exact:true}).click();
    await library.locator('.tc-velocity canvas').first().waitFor();
   }
   await library.goto(local+'/app/home/andromeda');
   const start=library.getByRole('button',{name:'Start campaign',exact:true});
   if(mobile)await start.tap();else await start.click();
   await library.locator('.tc-andromeda-chart canvas').first().waitFor();
   await context.close();
   console.log('PASS',mobile?'landscape touch':'desktop','grouped library, link-launched Velocity race and direct Andromeda campaign');
  }
 }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
