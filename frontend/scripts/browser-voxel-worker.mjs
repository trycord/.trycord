import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { CLIENT, freePort, harness, wait } from './browser-harness.mjs';

const render = process.argv.includes('--render');
const screenshot = process.argv.find(arg => arg.startsWith('--screenshot='))?.slice(13);
const entry = render ? 'voxel-render.html' : 'voxel-worker.html';
const dir = await mkdtemp(join(tmpdir(), 'aether-voxel-smoke-'));
let browser;
try {
  await build({
    configFile: false, root: CLIENT, base: './',
    publicDir: false,
    build: { outDir: dir, rollupOptions: { input: join(CLIENT, 'tests/browser', entry) } },
  });
  browser = await harness(await freePort(9369), { softwareWebGL: render });
  await browser.page.send('Page.navigate', { url: pathToFileURL(join(dir, 'tests/browser', entry)).href });
  let result;
  for (let i = 0; i < 80; i++) {
    result = await browser.page.evaluate("return document.querySelector('#result')?.textContent");
    if (/^(PASS|FAIL):/.test(result ?? '')) break;
    await wait(100);
  }
  if (!result?.startsWith('PASS:')) throw new Error(result || 'Voxel worker smoke timed out');
  console.log(result);
  if (screenshot) {
    await browser.page.send('Emulation.setDeviceMetricsOverride', {
      width: 720, height: 520, deviceScaleFactor: 1, mobile: false,
    });
    const capture = await browser.page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(screenshot, Buffer.from(capture.data, 'base64'));
  }
} finally {
  await browser?.shutdown();
  await rm(dir, { recursive: true, force: true });
}
