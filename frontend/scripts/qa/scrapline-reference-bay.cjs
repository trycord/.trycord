const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/sc-reference-bay';

const parts=[];
const put=(kind,x,y,z,paint=1,rotation=0)=>parts.push({kind,x,y,z,paint,rotation});
put('core',0,0,0,6);
for(const z of [-3,-2,-1,1,2,3])put(z===3||z===-3?'wedge':'beam',0,0,z,1,z===-3?2:0);
for(const z of [-2,-1,0,1])put(z===-2||z===1?'wedge':'cube',0,1,z,z===0?6:1,z===-2?2:0);
put('battery',0,-1,0,6);put('battery',0,-1,-1,6);
for(const s of [-1,1]){
  put('beam',s,0,1,1);put('beam',s,0,0,1);put('beam',s,0,-1,1);
  put('thruster',s,0,-2,6);put('thruster',s,1,-2,6);put('pulse',s,1,0,2);
  put('wing',s*2,0,0,3);put('wing',s*3,0,0,2);put('wing',s*4,0,0,2);
  put('wing',s,0,2,2);
  put('wedge',s,1,-1,3,2);
}
(async()=>{
  const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_bay'}});
  let browser;
  try{
    await fs.mkdir(out,{recursive:true});
    const owner=await registerUser(instance,'fixture_bay');
    assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:840},reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(({token,url})=>{
      localStorage.setItem('trycord.backendUrl',url);
      localStorage.setItem('trycord.token.'+url,token);
    },{token:owner.token,url:instance.baseUrl});
    await page.goto(instance.baseUrl+'/app/home/scrapline');
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Workshop').click();
    const surface=page.locator('.sc-assembly[data-renderer="webgl2"][data-perspective="first-person"]');
    await surface.waitFor();
    await button('Blueprint').click();
    await page.getByLabel('Import blueprint').setInputFiles({name:'Bay test aircraft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,parts}))});
    await page.getByText(new RegExp('^'+parts.length+' parts')).waitFor();
    if(await button('Save locally').isVisible()){await button('Save locally').click();}
    else {await button('Blueprint').click();await button('Save locally').click();}
    await page.getByText('Blueprint saved in this browser.',{exact:true}).waitFor();
    if(await button('Save locally').isVisible())await button('Blueprint').click();
    await button('Inspect in orbit').click();
    await button('Fit build').click();
    await page.screenshot({path:path.join(out,'Scrapline-Cyan-Assembly-Bay.png')});
    await button('Test drive').click();
    await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
    await page.getByText('8 aerofoil · 4 thruster',{exact:true}).waitFor();
    await page.getByLabel('Drive field').focus();
    await page.keyboard.down('w');
    try{
      await page.waitForFunction(()=>Number(document.querySelector('output[aria-label="Altitude"]')?.textContent)>1);
      await page.screenshot({path:path.join(out,'Scrapline-Goldfinch-Airborne.png')});
    }finally{await page.keyboard.up('w');}
    await page.getByRole('button',{name:/^Return to workshop/}).click();
    await page.getByText(new RegExp('^'+parts.length+' parts')).waitFor();
    await button('Exit workshop').click();
    await page.locator('.sc-title-scene[data-renderer="webgl2"]').waitFor();
    await page.getByText('SAVED CHASSIS ON DECK',{exact:true}).waitFor();
    await page.screenshot({path:path.join(out,'Scrapline-Launch-Bay.png')});
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(out,'Scrapline-Goldfinch.blueprint.json'),JSON.stringify({version:1,parts},null,2));
    console.log('PASS mounted imported original '+parts.length+'-part aircraft, saved, framed in WebGL2 Workshop, flew the exact build above 1 m and returned to the launch bay showing the same saved chassis, no page errors.');
  }finally{await browser?.close();await instance.stop();}
})().catch(err=>{console.error(err);process.exitCode=1;});
