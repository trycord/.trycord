const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_garage'}});
 let browser;
 try{
  const owner=await registerUser(instance,'fixture_garage'),peer=await registerUser(instance,'fixture_peer');
  assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
  const url=instance.baseUrl;
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  async function load(account,context){
   context??=await browser.newContext({viewport:{width:1440,height:900}});
   await context.route(request=>request.origin!==url,r=>r.abort());
   const page=await context.newPage();page.setDefaultTimeout(16000);
   await page.addInitScript(({url,token})=>{
    localStorage.setItem('trycord.backendUrl',url);
    localStorage.setItem('trycord.token.'+url,token);
    localStorage.setItem('trycord.scrapline.menu-motion','off');
   },{url,token:account.token});
   await page.goto(url+'/app/home/scrapline');
   return page;
  }
  const page=await load(owner),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const garage=async tab=>{
   const launch=tab.getByRole('button',{name:'Garage',exact:true}),panel=tab.getByRole('region',{name:'Menu details'});
   await launch.or(panel).waitFor();
   if(await launch.isVisible())await launch.click();
   return panel;
  };
  const button=(name,tab=page)=>tab.getByRole('button',{name,exact:true});
  async function save(){
   await button('Blueprint').click();
   await button('Save locally').click();
   await page.getByText('Blueprint saved in this browser.',{exact:true}).waitFor();
   await button('Exit workshop').click();
  }
  let panel=await garage(page);
  assert.equal(await panel.getByRole('radio',{name:/Original draft/}).isChecked(),true);
  assert.equal(await panel.getByRole('button',{name:'Duplicate saved chassis'}).isDisabled(),true);
  await button('Enter Workshop').click();
  await page.getByRole('region',{name:'Assembly surface'}).waitFor();
  await save(); // Saves the exact legacy key, independent of the slot index.
  panel=await garage(page);
  await panel.getByRole('radio',{name:/Original draft.*1 component/}).waitFor();
  await panel.getByLabel('New chassis name').fill(' Crawler ');
  await button('Create blank slot').click();
  assert.equal(await panel.getByRole('radio',{name:/Crawler.*Blank/}).isChecked(),true);
  await button('Enter Workshop').click();
  const field=page.getByRole('region',{name:'Assembly surface'});
  await field.press('5');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts ·/).waitFor();
  await save();
  panel=await garage(page);
  await panel.getByRole('radio',{name:/Crawler.*3 components/}).waitFor();
  await button('Duplicate saved chassis').click();
  await panel.getByRole('radio',{name:/Crawler copy.*3 components/}).waitFor();
  await panel.getByLabel('Active chassis name').fill('Copper spare');
  await button('Rename slot').click();
  await panel.getByRole('radio',{name:/Copper spare.*3 components/}).waitFor();
  if(process.env.GARAGE_SCREENSHOT)await page.screenshot({path:process.env.GARAGE_SCREENSHOT});
  await page.reload();
  panel=await garage(page);
  assert.equal(await panel.getByRole('radio',{name:/Copper spare.*3 components/}).isChecked(),true);
  await button('Back to launch bay').click();
  await button('Practice').click();
  await page.getByLabel('Drive field').waitFor();
  await page.getByText('2 wheels · 0 hover',{exact:true}).waitFor();
  await page.getByRole('button',{name:/^Return to workshop/}).click();
  await button('Exit workshop').click();
  panel=await garage(page);
  await panel.getByRole('radio',{name:/Original draft.*1 component/}).check();
  await button('Enter Workshop').click();
  await page.getByText(/^1 part ·/).waitFor();
  await button('Exit workshop').click();
  const other=await load(peer,page.context()); // Same origin/browser storage, different account key.
  const isolated=await garage(other);
  assert.equal(await isolated.getByRole('radio',{name:/Original draft.*Blank/}).isChecked(),true);
  assert.equal(await isolated.getByRole('radio').count(),1);
  assert.deepEqual(errors,[]);
  console.log('PASS mounted Scrapline Garage: legacy draft, named slot/duplicate/rename, reload selection, selected-drive blueprint, same-browser account isolation.');
 }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
