const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../../..');
const {startInstance,registerUser,freePort}=require(path.join(root,'backend/tests/helpers/instance'));

(async()=>{
  const port=await freePort(),local='http://127.0.0.1:'+port;
  const instance=await startInstance({port,env:{TRYCORD_APP_MOUNT:'/app',TRYCORD_CLIENT_DIR:path.join(root,'frontend/dist'),
    TRYCORD_PUBLIC_URL:local,TRYCORD_API_URL:local,ADMIN_USERNAMES:'fixture_velolab'}});
  let browser;
  try{
    const owner=await registerUser(instance,'fixture_velolab');
    assert.equal((await owner.put('/api/admin/settings',{'activities.velocitySolo':true})).status,200);
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1366,height:840}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(each=>each.origin!==local,r=>r.abort());
    await page.addInitScript(({local,token})=>{
      localStorage.setItem('trycord.backendUrl',local);
      localStorage.setItem('trycord.token.'+local,token);
    },{local,token:owner.token});
    const dir=process.argv[2];
    if(dir)await fs.mkdir(dir,{recursive:true});
    const capture=async (name)=>{if(dir)await page.screenshot({path:path.join(dir,name+'.png')});};
    await page.goto(local+'/app/home/velocity');
    await page.getByRole('button',{name:'Start race',exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Velocity Modular Lab',exact:true}).count(),0);
    await page.goto(local+'/app/home/velocity/workshop');
    const lab=page.getByRole('region',{name:'Velocity Modular Lab',exact:true});
    await lab.getByRole('heading',{name:'Velocity Modular Lab',exact:true}).waitFor();
    const arena=lab.getByRole('button',{name:'Enter bot arena',exact:true});
    assert.equal(await arena.isEnabled(),false);
    await lab.getByRole('button',{name:'Cell 1: empty',exact:true}).click();
    await lab.getByText('Keep every module connected to the core.',{exact:true}).waitFor();
    await lab.getByRole('button',{name:'Cell 24: empty',exact:true}).focus();
    await page.keyboard.press('2');
    await page.keyboard.press('m');
    const mirror=lab.getByRole('button',{name:'Mirror placement',exact:true});
    assert.equal(await mirror.getAttribute('aria-pressed'),'true');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Cell 26: empty');
    await page.keyboard.press('Enter');
    await lab.getByRole('button',{name:'Cell 24: Wheel',exact:true}).waitFor();
    await lab.getByRole('button',{name:'Cell 26: Wheel',exact:true}).waitFor();
    await page.keyboard.press('Control+z');
    await lab.getByRole('button',{name:'Cell 24: empty',exact:true}).waitFor();
    assert.equal(await arena.isEnabled(),false);
    await page.keyboard.press('Enter');
    await capture('velocity-lab-build');
    if(process.env.QA_GARAGE){
      const garage=lab.getByRole('region',{name:'Assembly preview',exact:true});
      const preview=garage.locator('canvas');
      await preview.waitFor();
      assert.equal(await garage.getAttribute('data-renderer'),'webgl2');
      assert.equal(await preview.evaluate(canvas=>Boolean(canvas.getContext('webgl2'))),true);
      const reset=garage.getByRole('button',{name:'Reset view',exact:true});
      const before=await preview.screenshot();
      await garage.getByRole('button',{name:'Orbit right',exact:true}).click();
      const after=await preview.screenshot();
      assert.equal(before.equals(after),false,'orbit changed the rendered screenshot');
      await reset.click();
      assert.equal(before.equals(await preview.screenshot()),true,'reset restores the same view');
      if(dir)await fs.writeFile(path.join(dir,'velocity-garage-wheels.png'),before);
      await lab.getByRole('button',{name:'Hover pod',exact:true}).click();
      await lab.getByRole('button',{name:'Cell 24: Wheel',exact:true}).click();
      if(dir)await preview.screenshot({path:path.join(dir,'velocity-garage-mixed.png')});
      assert.equal(before.equals(await preview.screenshot()),false,'model changed after a real grid edit');
      await lab.getByRole('button',{name:'Undo',exact:true}).click();
      assert.equal(before.equals(await preview.screenshot()),true,'undo restored identical 3D assembly');
    }
    await page.keyboard.press('m');
    assert.equal(await mirror.getAttribute('aria-pressed'),'false');
    async function fight(part,name){
      await arena.click();
      const field=lab.getByLabel('Modular craft test arena',{exact:true});
      await field.focus();
      const arena3d=lab.locator('.tc-velocity-lab-arena-3d[data-renderer="webgl2"] canvas');
      if(process.env.QA_ARENA_3D){
        await arena3d.waitFor();
        assert.equal(await arena3d.evaluate(canvas=>Boolean(canvas.getContext('webgl2'))),true);
        assert.equal(await field.evaluate(canvas=>document.activeElement===canvas),true,'keyboard target unchanged');
        if(dir)await capture(name+'-intact-webgl2');
      }
      const initial=await lab.getByText(/Drive nominal ·/).textContent();
      const fullCap=Number(/speed cap (\d+)/.exec(initial)[1]);
      await page.keyboard.down('f');
      try{await lab.getByText(/· 2 bot modules/).waitFor();}
      finally{await page.keyboard.up('f');}
      await lab.getByText('Lost module: '+part,{exact:true}).waitFor();
      const limping=await lab.getByText(/Limp drive ·/).textContent();
      const lowerCap=Number(/speed cap (\d+)/.exec(limping)[1]);
      assert.ok(lowerCap<fullCap);
      await page.keyboard.down('w');
      try{await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Current craft speed"]')?.textContent?.split(' ').at(-1))>=15);}
      finally{await page.keyboard.up('w');}
      await capture(name);
      if(process.env.QA_ARENA_3D)await arena3d.waitFor();
      await lab.getByRole('button',{name:'Return to build',exact:true}).click();
      await lab.getByRole('button',{name:'Cell 24: '+part,exact:true}).waitFor();
      await lab.getByRole('button',{name:'Cell 26: '+part,exact:true}).waitFor();
      console.log(part+' handling cap '+fullCap+' → '+lowerCap);
    }
    await fight('Wheel','velocity-arena-wheel-loss');
    await lab.getByRole('button',{name:'Hover pod',exact:true}).click();
    await lab.getByRole('button',{name:'Cell 24: Wheel',exact:true}).click();
    await lab.getByRole('button',{name:'Cell 26: Wheel',exact:true}).click();
    assert.equal(await arena.isEnabled(),false,'hover requires a cell');
    await lab.getByRole('button',{name:'Energy cell',exact:true}).click();
    await lab.getByRole('button',{name:'Cell 18: empty',exact:true}).click();
    await fight('Hover pod','velocity-arena-hover-loss');
    await lab.getByRole('button',{name:'Handling drill',exact:true}).click();
    await lab.getByText('0/4 markers',{exact:true}).waitFor();
    await lab.getByRole('button',{name:'Return to build',exact:true}).click();
    await lab.getByRole('button',{name:'Exit lab',exact:true}).click();
    await page.getByRole('heading',{name:'Activities',exact:true}).waitFor();
    await page.goto(local+'/app/home/velocity');
    await page.getByRole('button',{name:'Start race',exact:true}).waitFor();
    if(process.env.QA_GARAGE){
      await page.addInitScript(()=>{
        const context=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(id,...args){return id==='webgl2'?null:context.call(this,id,...args);};
      });
      await page.goto(local+'/app/home/velocity/workshop');
      await lab.getByText('3D preview unavailable. The 2D assembly grid still works.',{exact:true}).waitFor();
      await lab.getByRole('button',{name:'Cell 24: Hover pod',exact:true}).click();
      await lab.getByRole('button',{name:'Cell 24: Wheel',exact:true}).waitFor();
      if(process.env.QA_ARENA_3D){
        await lab.getByRole('button',{name:'Cell 26: Hover pod',exact:true}).click();
        await arena.click();
        await lab.locator('.tc-velocity-lab-arena-3d[data-renderer="canvas2d"]').waitFor({state:'attached'});
        const fallback=lab.getByLabel('Modular craft test arena',{exact:true});
        await fallback.focus();
        assert.equal(await fallback.evaluate(canvas=>Boolean(canvas.getContext('2d'))),true);
        await page.keyboard.down('f');
        try{await lab.getByText(/· 2 bot modules/).waitFor();}
        finally{await page.keyboard.up('f');}
        await capture('velocity-arena-2d-fallback');
        console.log('PASS real bot arena retained tag and damage logic without WebGL2.');
      }
      console.log('PASS mounted WebGL2 garage, orbit/reset, live edit/undo, and unsupported-device 2D grid fallback.');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS authenticated Velocity normal route, opt-in 7×7 build, keyboard mirroring/undo, disconnected rejection, mutual tag breakage, wheel/hover limp drive, original blueprints, optional drill, and return to race.');
  }finally{await browser?.close();await instance.stop();}
})().catch(error=>{console.error(error);process.exitCode=1;});
