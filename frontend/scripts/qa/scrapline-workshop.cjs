const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {performance}=require('node:perf_hooks');
const {chromium,devices}=require(process.env.QA_PLAYWRIGHT||'playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser}=require(path.join(root,'backend/tests/helpers/instance'));
const out=process.env.QA_SCREENSHOTS||'/tmp/scrapline-mounted-review';
(async()=>{
 const instance=await startInstance({env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:process.env.QA_DIST||path.join(root,'frontend/dist'),ADMIN_USERNAMES:'fixture_scrapline'}});
 const url=instance.baseUrl;
 let browser;
 try {
  await fs.mkdir(out,{recursive:true});
  const owner=await registerUser(instance,'fixture_scrapline');
  const settings=await owner.put('/api/admin/settings',{'activities.andromedaSolo':true,'activities.velocitySolo':true});
  assert.equal(settings.status,200,JSON.stringify(settings.data));
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const session=async(mobile,disableGL=false)=>{
   const context=await browser.newContext(mobile?{...devices['iPhone 13'],viewport:{width:844,height:390},deviceScaleFactor:1}:{viewport:{width:1440,height:840}});
   await context.route(request=>request.origin!==url,r=>r.abort());
   await context.addInitScript(({url,token,disableGL})=>{
     localStorage.setItem('trycord.backendUrl',url);
     localStorage.setItem('trycord.token.'+url,token);
     if(disableGL){
       const g=HTMLCanvasElement.prototype.getContext;
       HTMLCanvasElement.prototype.getContext=function(t,...a){return t==='webgl2'?null:g.call(this,t,...a);};
     }
   },{url,token:owner.token,disableGL});
   return context;
  };
  const ctx=await session(false);
  const page=await ctx.newPage();page.setDefaultTimeout(16000);
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await page.goto(url+'/app/home/activities');
  const desktop=page.getByRole('region',{name:'Desktop Only'});
  await desktop.getByRole('link',{name:'Open Scrapline',exact:true}).waitFor();
  assert.equal(await desktop.getByRole('link',{name:'Open Velocity',exact:true}).count(),0);
  await desktop.getByRole('link',{name:'Open Scrapline',exact:true}).click();
  const clips=[];
  async function captureClip(name,action,duration){
   if(!process.env.QA_RECORD)return action();
   const frames=[],start=performance.now();
   const record=(async()=>{
    do{
     const time=performance.now()-start;
     const jpeg=path.join(out,`frame-${name}-${frames.length}.jpg`);
     await page.screenshot({path:jpeg,type:'jpeg',quality:86,timeout:8500});
     frames.push({jpeg,time});
     await page.waitForTimeout(70);
    }while(performance.now()-start<duration);
   })();
   await Promise.all([record,action()]);
   clips.push(...frames.map((f,i)=>`file '${f.jpeg}'\nduration ${Math.max(.06,Math.min(.5,((frames[i+1]?.time??f.time+250)-f.time)/1000)).toFixed(3)}`));
  }
  await page.locator('.sc-title-scene[data-renderer="webgl2"]').waitFor();
  await page.screenshot({path:path.join(out,'scrapline-launch-bay.png')});
  await captureClip('hangar',async()=>{},2400);
  await page.getByRole('button',{name:/^Settings/}).click();
  const animate=page.getByRole('checkbox',{name:'Animate launch-bay camera'});
  await animate.uncheck();
  await page.getByRole('button',{name:'Back to launch bay'}).click();
  await page.getByRole('button',{name:/^Garage/}).click();
  await page.getByText('No chassis saved on this browser.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Back to launch bay'}).click();
  async function enterWorkshop(tab){
   const menu=tab.getByRole('button',{name:/^(01 )?Workshop( |$)/});
   const workbench=tab.getByRole('region',{name:'Assembly surface',exact:true});
   await menu.or(workbench).waitFor();
   if(await menu.isVisible())await menu.click();
   return workbench;
  }
  const field=await enterWorkshop(page);
  await page.locator('.sc-assembly[data-renderer="webgl2"]').waitFor();
  assert.equal(await page.getByRole('region',{name:'Engineering diagnostics'}).count(),0);
  assert.equal(await page.getByLabel(/assembly grid/i).count(),0);
  const position=()=>page.getByLabel('Assembly cursor').textContent();
  async function go(x,y,z){
   await field.focus();
   const coords=(await position()).match(/Cell (-?\d+), (-?\d+), (-?\d+)/).slice(1).map(Number);
   for(const [delta,plus,minus] of [[x-coords[0],'ArrowRight','ArrowLeft'],[y-coords[1],'PageUp','PageDown'],[z-coords[2],'ArrowDown','ArrowUp']]){
    for(let i=0;i<Math.abs(delta);i++)await field.press(delta>0?plus:minus);
   }
  }
  const canvas=field.locator('canvas');
  const box=await canvas.boundingBox();
  assert.ok(box.width>950&&box.height>530,'scene should fill the immersive stage');
  await captureClip('build',async()=>{await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.waitForTimeout(575);await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);},1800);
  await page.getByText('Blueprint updated.',{exact:true}).waitFor();
  await page.getByText(/^2 parts/).waitFor();
  await page.keyboard.down('Shift');
  try{await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5);}finally{await page.keyboard.up('Shift');}
  await page.getByLabel('Assembly cursor').filter({hasText:'1 selected'}).waitFor();
  await page.getByRole('button',{name:'Clear selection',exact:true}).click();
  await page.mouse.click(box.x+box.width*.5,box.y+box.height*.5,{button:'right'});
  await page.getByText(/^1 part ·/).waitFor();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByText(/^2 parts/).waitFor();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByText(/^1 part ·/).waitFor();
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
  await page.mouse.down();await page.mouse.move(box.x+box.width*.52,box.y+box.height*.53,{steps:5});await page.mouse.up();
  await page.getByText(/^1 part ·/).waitFor();
  await go(1,0,0);
  await field.press('5');await field.press('m');await field.press('Enter');
  await page.getByText(/^3 parts/).waitFor();
  await go(1,1,0);
  await field.press('2');await field.press('r');await field.press('Enter');
  await page.getByText(/^5 parts/).waitFor();
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.getByText(/^3 parts/).waitFor();
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  await page.getByText(/^5 parts/).waitFor();
  await field.press('m');
  await go(1,1,0);await field.press('Shift+Enter');
  await go(-1,1,0);await field.press('Shift+Enter');
  await page.getByRole('button',{name:'Copy',exact:true}).click();
  await go(-1,2,0);
  await page.getByRole('button',{name:'Paste',exact:true}).click();
  await page.getByText(/^7 parts/).waitFor();
  await page.getByRole('button',{name:'Clear selection',exact:true}).click();
  await page.getByRole('button',{name:/Paint/}).click();
  await page.getByLabel('Finish').selectOption('2');
  await go(1,2,0);await field.press('Enter');
  await page.getByRole('button',{name:'Blueprint',exact:true}).click();
  await page.getByRole('button',{name:'Save locally',exact:true}).click();
  await page.getByText('Blueprint saved in this browser.').waitFor();
  const saved=await page.evaluate(()=>{
   const key=Object.keys(localStorage).find(k=>k.startsWith('trycord.scrapline.blueprint.1:'));
   return JSON.parse(localStorage.getItem(key)).parts;
  });
  assert.equal(saved.find(p=>p.x===1&&p.y===2&&p.z===0).paint,2);
  await page.reload();
  await enterWorkshop(page);
  await go(1,2,0);
  await page.getByLabel('Assembly cursor').filter({hasText:'Slope wedge'}).waitFor();
  await page.locator('.sc-assembly[data-renderer="webgl2"]').waitFor();
  await page.getByRole('button',{name:'Fullscreen',exact:true}).click();
  await page.waitForFunction(()=>document.fullscreenElement?.classList.contains('sc-workshop-frame'));
  await page.screenshot({path:path.join(out,'scrapline-layered-workshop.png')});
  await captureClip('orbit',async()=>{
    const rect=await canvas.boundingBox();
    await page.mouse.move(rect.x+rect.width*.67,rect.y+rect.height*.42);
    await page.mouse.down();
    await page.mouse.move(rect.x+rect.width*.73,rect.y+rect.height*.40,{steps:10});
    await page.mouse.up();
  },1600);
  await page.getByRole('button',{name:'Exit fullscreen',exact:true}).click();
  await page.getByRole('button',{name:'Test drive',exact:true}).click();
  await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
  await page.getByLabel('Drive field').focus();
  await page.keyboard.down('w');
  try{await page.waitForFunction(()=>Number(document.querySelector('output[aria-label=Speed]')?.textContent)>4);}
  finally{await page.keyboard.up('w');}
  await captureClip('fault',async()=>{
    await page.waitForTimeout(500);
    await page.getByRole('button',{name:'Simulate drive failure'}).click();
  },1500);
  await page.getByText(/1 wheels · 0 hover/).waitFor();
  await page.screenshot({path:path.join(out,'scrapline-drive-failure.png')});
  await page.getByRole('button',{name:'Repair test craft'}).click();
  await page.getByText(/2 wheels · 0 hover/).waitFor();
  await page.getByRole('button',{name:'Return to workshop'}).click();
  await go(1,2,0);
  await page.getByLabel('Assembly cursor').filter({hasText:'Slope wedge'}).waitFor();
  await go(0,0,-1);await field.press('7');await field.press('Enter');
  await go(0,1,0);await field.press('Backquote');await field.press('f');await field.press('Enter');
  await page.getByRole('button',{name:'Enter bot skirmish',exact:true}).click();
  await page.locator('.sc-drive-render[data-renderer="webgl2"]').waitFor();
  await page.getByText('SOLO SKIRMISH',{exact:true}).waitFor();
  await page.getByLabel('Drive field').focus();
  await captureClip('skirmish',async()=>{
   await page.keyboard.down('w');
   try{await page.waitForTimeout(1650);}
   finally{await page.keyboard.up('w');}
  },1900);
  await page.screenshot({path:path.join(out,'scrapline-skirmish-approach.png')});
  await page.keyboard.down('f');
  await page.getByLabel('Last pulse').filter({hasText:'You:'}).waitFor();
  await page.keyboard.down('w');
  try{await page.waitForFunction(()=>[...document.querySelectorAll('[aria-label="Skirmish score"] b')].some(s=>Number(s.textContent)>0),null,{timeout:25000});}
  finally{await page.keyboard.up('f');await page.keyboard.up('w');}
  await page.screenshot({path:path.join(out,'scrapline-local-skirmish.png')});
  await page.getByRole('region',{name:'Match results'}).waitFor({timeout:75000});
  await captureClip('results',async()=>{},1400);
  await page.screenshot({path:path.join(out,'scrapline-results.png')});
  await page.getByRole('region',{name:'Match results'}).getByRole('button',{name:'Return to workshop'}).click();
  await go(1,2,0);
  await page.getByLabel('Assembly cursor').filter({hasText:'Slope wedge'}).waitFor();
  await page.getByRole('button',{name:'Exit workshop'}).click();
  await page.getByText('SAVED CHASSIS ON DECK',{exact:true}).waitFor();
  await page.goto(url+'/app/home/velocity');await page.getByRole('region',{name:'Scrapline launch bay'}).waitFor();
  assert.deepEqual(errors,[]);
  await ctx.close();
  const touch=await session(true);
  const phone=await touch.newPage();
  await phone.goto(url+'/app/home/scrapline');
  await phone.getByRole('heading',{name:'Scrapline needs desktop controls'}).waitFor();
  assert.equal(await phone.getByRole('heading',{name:'Scrapline',exact:true}).count(),0);
  await phone.goto(url+'/app/home/andromeda');
  await phone.getByRole('button',{name:'Start campaign',exact:true}).waitFor();
  await touch.close();
  const fallback=await session(false,true);
  const flat=await fallback.newPage();
  await flat.goto(url+'/app/home/scrapline');
  const flatField=await enterWorkshop(flat);
  await flat.getByText('3D preview unavailable',{exact:true}).waitFor();
  await flatField.press('Enter');
  await flat.getByLabel('Assembly cursor').filter({hasText:'Structural cube'}).waitFor();
  await fallback.close();
  if(clips.length)await fs.writeFile(path.join(out,'screencast.concat'),clips.join('\n')+'\n'+clips.at(-1).split('\n')[0]+'\n');
  console.log('PASS mounted Scrapline: desktop gate, direct 3D edit, immersive fullscreen, keyboard height, mirror/rotation, undo/redo, multiselect/copy, reload-safe save, drive, local bot skirmish, module loss, repair, and keyboard fallback; Velocity links route to Scrapline; touch Andromeda preserved.');
 }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
