#!/usr/bin/env node
// Visual QA for the rebuild.
//
// Drives the installed Chrome over the DevTools protocol: it makes a
// throwaway account on the running instance, writes the session token exactly
// where the client reads it, opens each route and captures a screenshot at the
// required viewport sizes. No extra dependency - Node speaks WebSocket
// itself.
//
//   node scripts/shots.mjs
//   CHROME_PATH=... TRYCORD_APP=http://localhost:5173 node scripts/shots.mjs
//
// The output is frontend/rebuild/shots (ignored by Git): evidence, not source.

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP = (process.env.TRYCORD_APP || 'http://localhost:5173').replace(/\/+$/, '');
const API = (process.env.TRYCORD_API || 'http://127.0.0.1:9971').replace(/\/+$/, '');
const OUT = fileURLToPath(new URL('../shots/', import.meta.url));

const ROUTES = ['/', '/dms', '/friends', '/settings', '/settings/privacy', '/settings/notifications', '/settings/appearance'];
const VIEWPORTS = [
  { width: 1440, height: 900 }, // every route
  { width: 1920, height: 1080 }, // home only
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function makeAccount() {
  const username = 'qa' + Date.now().toString(36);
  const password = 'Qa-passw0rd-' + Math.random().toString(36).slice(2, 8);
  const registered = await fetch(API + '/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // The legal versions the instance currently asks everyone to accept.
    body: JSON.stringify({
      username, password, displayName: 'QA Reader',
      termsVersion: '1.0', privacyVersion: '1.0',
    }),
  });
  if (!registered.ok) {
    throw new Error('register failed: ' + registered.status + ' ' + (await registered.text()));
  }
  const signed = await fetch(API + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const answer = await signed.json();
  if (!answer.token) throw new Error('login gave no token: ' + JSON.stringify(answer));
  return answer.token;
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.next = 1;
    this.pending = new Map();
  }

  static async open(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    const cdp = new Cdp(socket);
    socket.addEventListener('message', (event) => {
      let frame;
      try { frame = JSON.parse(String(event.data)); } catch { return; }
      if (!frame.id) return;
      const waiter = cdp.pending.get(frame.id);
      if (!waiter) return;
      cdp.pending.delete(frame.id);
      if (frame.error) waiter.reject(new Error(frame.error.message));
      else waiter.resolve(frame.result);
    });
    return cdp;
  }

  send(method, params = {}, sessionId) {
    const id = this.next++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.socket.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  close() { this.socket.close(); }
}

async function waitForDevtools(port) {
  for (let i = 0; i < 120; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch { /* Chrome is still starting */ }
    await sleep(250);
  }
  throw new Error('Chrome never opened its debugging port');
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const token = await makeAccount();
  const profile = await mkdtemp(join(tmpdir(), 'trycord-shots-'));
  const port = 9300 + Math.floor(Math.random() * 200);
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp;
  try {
    const browserUrl = await waitForDevtools(port);
    const browser = await Cdp.open(browserUrl);
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
    cdp = { browser, sessionId, send: (method, params) => browser.send(method, params, sessionId) };

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: APP + '/' });
    await waitReady(cdp);
    await cdp.send('Runtime.evaluate', {
      expression: `localStorage.setItem(${JSON.stringify('trycord.token.' + new URL(APP).origin)}, ${JSON.stringify(token)})`,
    });

    for (const viewport of VIEWPORTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false,
      });
      const routes = viewport.width === 1440 ? ROUTES : ['/'];
      for (const route of routes) {
        await cdp.send('Page.navigate', { url: APP + route });
        await waitReady(cdp);
        await sleep(1400); // the first reads of the page
        // Geometry is verified, not eyeballed: the regions' widths and any
        // horizontal overflow, at every viewport.
        const { result } = await cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const width = (selector) => {
              const node = document.querySelector(selector);
              return node ? Math.round(node.getBoundingClientRect().width) : 0;
            };
            return JSON.stringify({
              overflowX: document.documentElement.scrollWidth - window.innerWidth,
              rail: width('.tb-rail'),
              column: width('.tb-column'),
              stage: width('.tb-stage'),
              inspector: width('.tb-inspector'),
            });
          })()`,
        });
        console.log('layout', viewport.width + 'x' + viewport.height, route, result?.value);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
        const name = `${String(viewport.width)}x${String(viewport.height)}${route === '/' ? '-home' : '-' + route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}.png`;
        await writeFile(join(OUT, name), Buffer.from(data, 'base64'));
        console.log('captured', name);
      }
    }
  } finally {
    try { await cdp?.browser.send('Browser.close'); } catch { /* already gone */ }
    if (!chrome.killed) chrome.kill();
    await sleep(400);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

async function waitReady(cdp) {
  for (let i = 0; i < 100; i += 1) {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: 'document.readyState',
      returnByValue: true,
    });
    if (result?.value === 'complete') return;
    await sleep(150);
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
