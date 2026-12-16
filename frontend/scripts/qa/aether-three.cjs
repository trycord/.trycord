const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require('playwright-core');

(async () => {
  const frontend = path.resolve(__dirname, '../..');
  const vite = await import('vite');
  const folder = await fs.mkdtemp(path.join(frontend, 'aether-three-qa-'));
  let server, browser;
  try {
    await fs.writeFile(path.join(folder, 'index.html'), `<!doctype html><div id="view" style="width:240px;height:120px"></div>
<script type="module">
import { Scene, PerspectiveCamera, Mesh, BoxGeometry, MeshBasicMaterial } from 'three';
import { openAetherThreeRenderer } from '/src/features/activities/clientThreeRenderer.ts';
window.abortDuringOpen = async () => {
  const view=document.querySelector('#view'), abort=new AbortController();
  const opening=openAetherThreeRenderer(view,{signal:abort.signal});
  setTimeout(()=>abort.abort(),0);
  try { const host=await opening; host.dispose(); return ''; }
  catch(error) { return error.name; }
};
window.run = async (mode) => {
  const view=document.querySelector('#view');
  const abort=new AbortController();
  const result={ changes:[], errors:[] };
  const host=await openAetherThreeRenderer(view,{backend:mode,signal:abort.signal,maxPixelRatio:1.5,
    onBackendChange: mode=>{result.changes.push(mode); frame();},
    onError: error=>result.errors.push(String(error))});
  const scene=new Scene(), camera=new PerspectiveCamera(50,2,.1,100);
  camera.position.z=3;
  const geometry=new BoxGeometry(), material=new MeshBasicMaterial({ color:0xff4d24 });
  scene.add(new Mesh(geometry,material));
  function frame(){host.render(scene,camera);}
  host.resize(240,120,4);
  frame();
  Object.assign(window,{host, result, redraw: frame, cleanup() { abort.abort(); geometry.dispose(); material.dispose(); }});
};
</script>`);
    server = await vite.createServer({ root: frontend, configFile: false, server: { host: '127.0.0.1', port: 10341, strictPort: true } });
    await server.listen();
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, args: ['--no-sandbox',
      '--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=swiftshader',
      '--enable-unsafe-swiftshader'] });
    for (const mode of ['webgl2', 'auto', 'rejected']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      if (mode !== 'webgl2') await page.addInitScript(mode => {
        if (!navigator.gpu) return;
        const request = GPUAdapter.prototype.requestDevice;
        GPUAdapter.prototype.requestDevice = async function (...args) {
          if (mode === 'rejected') throw new Error('forced device rejection');
          const device = await request.apply(this, args);
          Object.defineProperty(device, 'lost', { value: new Promise(resolve => {
            window.lose = () => resolve({ reason: 'unknown', message: 'synthetic device loss' });
          }) });
          return device;
        };
      }, mode);
      await page.goto('http://127.0.0.1:10341/' + path.basename(folder) + '/');
      await page.waitForFunction(() => window.run);
      await page.evaluate(mode => window.run(mode === 'rejected' ? 'auto' : mode), mode);
      const canvas = page.locator('#view canvas');
      assert.equal(await canvas.count(), 1);
      const backend = await page.evaluate(() => host.backend);
      assert.equal(backend, mode === 'auto' ? 'webgpu' : 'webgl2', 'actual initialized backend');
      assert.equal(await canvas.getAttribute('width'), '360');
      assert.equal(await canvas.getAttribute('height'), '180');
      const resized = await page.evaluate(() => {
        host.resize(3000, 1600, 1);
        const element = host.canvas;
        const observer = new MutationObserver(() => {});
        observer.observe(element, { attributeFilter: ['width', 'height'], attributeOldValue: true });
        host.resize(240, 120, 4);
        const writes = observer.takeRecords().map(record => [record.attributeName, record.oldValue]);
        observer.disconnect();
        redraw();
        return { writes, dimensions: [element.width, element.height], css: [element.style.width, element.style.height] };
      });
      assert.deepEqual(resized.writes, [['width', '3000'], ['height', '1600']], 'only one buffer resize, without old-size/high-DPR intermediate allocation');
      assert.deepEqual(resized.dimensions, [360, 180]);
      assert.deepEqual(resized.css, ['100%', '100%']);
      const center = async () => {
        const png = await canvas.screenshot();
        // Chromium WebGL readback can clear on the next composite, so probe the presented image.
        const { execFileSync } = require('node:child_process');
        return [...execFileSync('ffmpeg', ['-v','error','-i','-','-vf','crop=1:1:120:60:exact=1,format=rgb24','-f','rawvideo','-'], { input:png })];
      };
      const rgb = await center();
      assert.ok(rgb[0]>100 && rgb[0]>rgb[2]*2, 'cube is visible, not a clear-only canvas: '+rgb);
      if (backend === 'webgpu') {
        await page.evaluate(() => window.lose());
        await page.waitForFunction(() => host.backend === 'webgl2' && result.changes.includes('webgl2'));
        assert.equal(await canvas.count(), 1);
        assert.equal(await canvas.getAttribute('width'), '360');
        const restored=await center();
        assert.ok(restored[0]>100 && restored[0]>restored[2]*2, 'restored cube survives real WebGL2 fallback');
        assert.deepEqual(await page.evaluate(() => result.errors), []);
      }
      await page.evaluate(() => cleanup());
      assert.equal(await canvas.count(), 0);
      assert.deepEqual(errors, []);
      console.log('PASS',mode,backend,'pixels, bounded DPR, disposal and fallback as applicable');
      if (mode === 'auto') {
        await page.evaluate(() => {
          GPU.prototype.requestAdapter = async () => { await new Promise(resolve=>setTimeout(resolve,100)); return null; };
        });
        assert.equal(await page.evaluate(() => window.abortDuringOpen()), 'AbortError');
        await page.waitForTimeout(140);
        assert.equal(await canvas.count(), 0, 'aborting never mounts a late renderer');
        console.log('PASS cancellation before delayed adapter completes');
      }
      await page.close();
    }
  } finally { await browser?.close(); await server?.close(); await fs.rm(folder, { recursive:true, force:true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
