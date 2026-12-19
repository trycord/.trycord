/** Regenerate the retail catalog thumbnails from the real Workshop renderer.
 * NODE_PATH=... CHROME_BIN=... node frontend/scripts/qa/scrapline-catalog-thumbnails.cjs output-png-dir
 * Set SCRAPLINE_RENDER_REPO only to audit another integrated local checkout.
 */
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');

(async()=>{
  const root=path.resolve(process.env.SCRAPLINE_RENDER_REPO||path.join(__dirname,'../../..'));
  const propulsionOnly=process.env.SCRAPLINE_PROPULSION_ONLY==='1';
  const structureOnly=process.env.SCRAPLINE_STRUCTURE_ONLY==='1';
  const out=path.resolve(process.argv[2]||'scrapline-catalog-png');
  await fs.mkdir(out,{recursive:true});
  const {createServer}=await import(path.join(root,'frontend/node_modules/vite/dist/node/index.js'));
  const vite=await createServer({configFile:false,root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:10627,strictPort:true,fs:{allow:[root]}}});
  await vite.listen();
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page=await browser.newPage({viewport:{width:420,height:340},deviceScaleFactor:1});
    const target=new URL('/scrapline-catalog-fixture',vite.resolvedUrls.local[0]).href;
    await page.route(target,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Scrapline catalog export</title><style>body{margin:0;background:#11161e}#catalog-frame{width:256px;height:192px;position:relative;overflow:hidden}</style><main id="catalog-frame"></main>'}));
    await page.goto(target);
    const ids=await page.evaluate(async () => {
      const prefix='/src/features/activities/';
      const [art,catalog]=await Promise.all([import(prefix+'scraplineWorkshopScene.ts'),import(prefix+'scraplineAssembly.ts')]);
      const frame=document.getElementById('catalog-frame');
      const scene=await art.openScraplineWorkshopScene(frame,{onError:error=>{window.catalogError=String(error);}});
      window.setCatalogPart=async (kind,paint=kind==='wing'?2:0)=>{
        const block={x:0,y:0,z:0,kind,rotation:kind==='thruster'?2:0,paint};
        if(art.workshopLayout([block]).length!==1)throw Error('Missing actual Workshop geometry: '+kind);
        scene.setBlueprint([block]);scene.fit();
        scene.zoom(-2);scene.zoom(-2);scene.zoom(-1);
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        if(window.catalogError)throw Error(window.catalogError);
      };
      return Object.keys(catalog.scraplineParts);
    });
    const files=[];
    const displayed=structureOnly?['cube','wedge','corner','armor']:propulsionOnly?['wheel','thruster']:ids;
    for(const kind of displayed){
      await page.evaluate(id=>window.setCatalogPart(id),kind);
      await page.locator('#catalog-frame canvas').waitFor();
      const p=await page.locator('#catalog-frame').screenshot({path:path.join(out,kind+'.png')});
      assert.ok(p.length>1500,kind+' render was blank');
      files.push(p.toString('base64'));
    }
    for(const kind of structureOnly||propulsionOnly?displayed:['wing']){
      await page.evaluate(kind=>window.setCatalogPart(kind,1),kind);
      const alternate=await page.locator('#catalog-frame').screenshot({path:path.join(out,kind+'-orange.png')});
      const original=await fs.readFile(path.join(out,kind+'.png'));
      assert.notEqual(alternate.toString('base64'),original.toString('base64'),kind+' paint must appear in real workshop pixels');
    }
    assert.equal(new Set(files).size,displayed.length,'each part should present distinct geometry');
    assert.ok(ids.includes('track'),'track must be present in the visible functional catalog');
    console.log('Rendered '+displayed.length+' unique real Workshop meshes via a single WebGL scene.');
  }finally{await browser?.close();await vite.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
