const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs/promises');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const dir = path.join(root, 'frontend/src/features/activities');
const baseline = process.argv[2] || '74e3d16';
const output = process.env.RELAY_PREVIEW_DIR;
const moduleFiles = ['.relayTextureOldRenderer.ts', '.relayTextureOldMaterials.ts'];
const show = (name) => execFileSync('git', ['show', baseline + ':frontend/src/features/activities/' + name], {cwd: root, encoding: 'utf8'});

(async () => {
  assert.ok(process.env.CHROME_BIN);
  const {createServer} = await import(root + '/frontend/node_modules/vite/dist/node/index.js');
  const srv = await createServer({configFile:false, root:root + '/frontend', server:{host:'127.0.0.1'}});
  const generated = [];
  let browser;
  try {
    const sources = [show('relayWebGL.ts').replace("'./relayMaterials'", "'./.relayTextureOldMaterials'"), show('relayMaterials.ts')];
    for (let i=0; i<moduleFiles.length; i++) {
      const file = path.join(dir, moduleFiles[i]);
      await fs.writeFile(file, sources[i], {flag:'wx'});
      generated.push(file);
    }
    await srv.listen();
    browser = await chromium.launch({executablePath:process.env.CHROME_BIN, args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
    const page = await browser.newPage({viewport:{width:1280,height:840}});
    await page.goto(srv.resolvedUrls.local[0]);
    const results = await page.evaluate(async () => {
      const source = '/src/features/activities/';
      const before = await import(source+'.relayTextureOldRenderer.ts');
      const after = await import(source+'relayWebGL.ts');
      const {relayMaps} = await import(source+'relayMaps.ts');
      const {arenaScene} = await import(source+'relayEngine.ts');
      const {arenaTheme} = await import(source+'relayArenaSets.ts');
      document.body.replaceChildren();
      Object.assign(document.body.style,{background:'#111722',color:'#f5f4ed',font:'600 16px system-ui',margin:0});
      // Opposite triangulations on the same wall plane, as happens where one
      // rectangle trims another. Inspect the interior during a smooth pan.
      const box = (x,y,z,halfX,halfY) => [
        {x:x-halfX,y:y-halfY,z}, {x:x+halfX,y:y-halfY,z},
        {x:x+halfX,y:y+halfY,z}, {x:x-halfX,y:y+halfY,z},
      ];
      const wall = {
        points:box(0,1.55,9,3,2),normal:{x:0,y:0,z:-1},color:'#161b22',
        details:[{points:box(0,1.55,9,1.3,1),color:'#e04a23'},
          {points:box(0,1.55,9,.9,.57).reverse(),color:'#29c975'}],
      };
      const camera = {player:{x:0,y:1.55,z:0},yaw:0,pitch:0};
      const canvas = document.createElement('canvas');
      const width=340,height=200;
      canvas.width=width; canvas.height=height;
      const ctx = canvas.getContext('2d',{willReadFrequently:true});
      const rates = [];
      for(const renderer of [before,after]){
        let correct=0,total=0;
        for(let i=0;i<36;i++){
          camera.player.x=-(i-17.5)*.032;
          camera.yaw=Math.atan2(-camera.player.x,9);
          camera.pitch=Math.sin(i/11)*.016;
          ctx.clearRect(0,0,width,height);
          if(!renderer.paintRelayWorld(ctx,camera,[wall],[],'#080c16',4,width,height))throw Error('Missing WebGL');
          const pixels=ctx.getImageData(163,94,14,12).data;
          for(let j=0;j<pixels.length;j+=4){
            if(pixels[j+1]>pixels[j]+40)correct++;
            total++;
          }
        }
        rates.push(correct/total);
        renderer.disposeRelayWorld(canvas);
      }
      const metrics = [];
      for (const id of ['ember-yard','switchback','signal-ring','meridian-array']) {
        const map = relayMaps.find(item=>item.id===id);
        const scene = arenaScene(map), theme = arenaTheme(id);
        const look = { player:{x:1.45,y:1.55,z:map.height*.0125-0.8}, yaw:1.78, pitch:-.17 };
        const panel = document.createElement('section');
        panel.id = id;
        panel.style.cssText = 'display:grid;grid-template-columns:repeat(2, 1fr);gap:12px;padding:12px';
        document.body.append(panel);
        for (const level of [0,2,4]) {
          const frames = [];
          for (const [renderer,title] of [[before,'Before'],[after,'New textures + trim fix']]) {
            const canvas = document.createElement('canvas');
            canvas.width = 620; canvas.height = 370;
            const ctx = canvas.getContext('2d',{willReadFrequently:true});
            const sky = ctx.createLinearGradient(0,0,0,370);
            sky.addColorStop(0,theme.sky[0]); sky.addColorStop(1,theme.sky[1]);
            ctx.fillStyle = sky;ctx.fillRect(0,0,620,370);
            if(!renderer.paintRelayWorld(ctx,look,scene,[],theme.fog,level,620,370))throw Error('WebGL shader unavailable');
            frames.push(ctx.getImageData(0,0,620,370).data);
            renderer.disposeRelayWorld(canvas);
            if (level===4) {
              const figure = document.createElement('div'), label=document.createElement('div');
              label.textContent = map.name+'  /  '+title+'  /  Ultra';
              label.style.marginBottom = '8px';
              figure.append(label,canvas); panel.append(figure);
            }
          }
          let count=0, absolute=0;
          for(let i=0;i<frames[0].length;i+=4){
            const d = Math.max(...[0,1,2].map(j=>Math.abs(frames[0][i+j]-frames[1][i+j])));
            if(d>=7)count++;
            absolute+=d;
          }
          metrics.push({id,level,percent:100*count/(620*370),absolute});
        }
      }
      return {metrics, rates};
    });
    console.table(results.metrics);
    console.log('Coplanar trim correct pixels during pan:', results.rates);
    assert.equal(results.rates[1],1);
    assert.ok(results.rates[0]<1,'Old equal-priority overlays must reproduce the artifact');
    for(const result of results.metrics) {
      if(result.level===0)assert.ok(result.percent<15,"Only overlapping trim may change on Potato");
      else assert.ok(result.percent>4,`Texture difference too small: ${JSON.stringify(result)}`);
    }
    if(output) {
      await fs.mkdir(output,{recursive:true});
      for(const id of ['ember-yard','switchback','signal-ring','meridian-array'])
        await page.locator('#'+id).screenshot({path:path.join(output,id+'.png')});
    }
  } finally {
    await browser?.close();
    await srv.close();
    for(const file of generated)await fs.unlink(file);
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
