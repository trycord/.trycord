const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
 const instance=await startInstance({env:{
   TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),
   TRYCORD_VELOCITY_SOLO_ENABLED:'1',ALLOW_TEST_HOOKS:'false',
 }});
 let browser;
 try {
   const origin=instance.baseUrl;
   const dest=origin+'/app/home/scrapline';
   const user='scrapline_entry_review';
   await registerUser(instance,user);
   const screenshot=process.env.QA_SCREENSHOTS;
   if(screenshot)await fs.mkdir(screenshot,{recursive:true});
   browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
     args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
   const desktop=await browser.newContext({viewport:{width:1440,height:840}});
   await desktop.route(url=>url.origin!==origin,r=>r.abort());
   const page=await desktop.newPage();
   page.setDefaultTimeout(16000);
   const cta=p=>p.getByRole('link',{name:'Sign in with Trycord',exact:true});
   await page.goto(dest);
   await cta(page).waitFor();
   assert.equal(await cta(page).getAttribute('href'),'/app/login?next=%2Fhome%2Fscrapline');
   assert.equal(await page.locator('form').count(),0);
   if(screenshot)await page.screenshot({path:path.join(screenshot,'scrapline-sign-in-entry.png')});
   // The existing Velocity alias uses this same gated activity when opted in.
   await page.goto(origin+'/app/home/velocity');
   await cta(page).waitFor();
   await cta(page).click();
   await page.getByText('Use your Trycord account on this instance to continue to Scrapline.').waitFor();
   async function continueLogin(p,password){
     await p.getByLabel('Username or email').fill(user);
     await p.getByLabel('Password',{exact:true}).fill(password);
     await p.getByRole('button',{name:'Sign in',exact:true}).click();
   }
   await continueLogin(page,'invalid-review-password');
   await page.locator('.tc-auth-form').getByRole('alert').waitFor();
   assert.equal(new URL(page.url()).pathname,'/app/login');
   await continueLogin(page,'correct-horse-battery');
   await page.waitForURL(dest);
   await page.getByRole('button',{name:/^(01 )?Workshop( |$)/}).waitFor();
   await page.reload();
   await page.getByRole('button',{name:/^(01 )?Workshop( |$)/}).waitFor();
   await page.goto(origin+'/app/login?next=%2Fhome%2Fscrapline');
   await page.waitForURL(dest);
   await desktop.close();
   const mobile=await browser.newContext({...devices['iPhone 13']});
   const small=await mobile.newPage();await small.goto(dest);
   await small.getByRole('heading',{name:'Scrapline needs desktop controls'}).waitFor();
   assert.equal(await cta(small).count(),0);
   assert.equal(await small.locator('.sc-title-scene').count(),0);
   await mobile.close();
   console.log('PASS: real login under /app, failed credentials stayed signed out, old alias canonical return, refresh/active session, mobile blocked.');
 } finally {
   try{await browser?.close();}finally{await instance.stop();}
 }
})().catch(err=>{console.error(err);process.exitCode=1;});
