import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { CLIENT, freePort, harness, wait } from './browser-harness.mjs';

const shots = process.argv[2];
const route = '/federation/community/fixture-origin/fixture-community/channel/';
const general = 'general', board = 'announcements';
function fixture() {
  let outgoing = [
    {id:'local-1', origin_channel_id:'general', content:'The room looks good on our instance, too.', state:'accepted', created_at:'2026-12-19T07:21:00Z'},
    {id:'local-2', origin_channel_id:'general', content:'See you in the next build.', state:'pending', delivery_state:'unconfirmed', created_at:'2026-12-19T07:22:00Z'},
  ];
  const channel = [
    {id:'general',name:'general',type:'text',canPost:true},
    {id:'announcements',name:'announcements',type:'text',canPost:false},
  ];
  const place = {id:'link-1',originInstanceId:'fixture-origin',originCommunityId:'fixture-community',
    name:'Ember Collective',originName:'Trycord North',relationship:'joined',channels:channel};
  const incoming = [
    {id:'cached-1',origin_message_id:'post-1',origin_channel_id:'general',author_display_name:'Mira',created_at:'2026-12-18T21:16:00Z',content:'We’ve opened the workshop for visiting communities.'},
    {id:'cached-2',origin_message_id:'post-2',origin_channel_id:'general',author_display_name:'Iris',created_at:'2026-12-19T07:19:00Z',content:'Welcome in. This conversation is hosted on Trycord North.'},
    {id:'cached-3',origin_message_id:'post-3',origin_channel_id:'announcements',author_display_name:'Iris',created_at:'2026-12-19T07:20:00Z',content:'This announcement channel does not accept relayed posts.'},
  ];
  window.fixture = {received:null,many:false};
  const old = window.fetch;
  window.fetch = async (input, options) => {
    const url = new URL(String(input), location.origin);
    if (!url.pathname.startsWith('/api/continuum/')) return old(input, options);
    const method = options?.method || 'GET';
    const selected = url.searchParams.get('channel_id');
    if (url.pathname === '/api/continuum/federated') return Response.json([place]);
    if (method === 'GET' && url.pathname === '/api/continuum/outgoing') return Response.json(outgoing);
    if (method === 'GET' && url.pathname.endsWith('/messages')) return Response.json(
      window.fixture.many && selected === 'general' ? [...incoming, ...Array.from({length:42},(_,n)=>({
        ...incoming[1],id:'history-'+n,origin_message_id:'post-'+(n+4),content:'Earlier message '+n,
        created_at:new Date(Date.parse('2026-12-18T02:00:00Z')+n*60000).toISOString(),
      }))] : incoming);
    if (method === 'POST' && url.pathname.endsWith('/channels/general/messages')) {
      const body = JSON.parse(options.body);
      window.fixture.received = body;
      const record = {id:'added',origin_channel_id:'general',state:'pending',delivery_state:'sending',
        content:body.content,thread_root_id:body.replyToId,created_at:'2026-12-19T07:24:00Z'};
      outgoing = [...outgoing,record];
      return Response.json(record);
    }
    const match = url.pathname.match(/^\/api\/continuum\/outgoing\/([^/]+)$/);
    if (match && method === 'PATCH') {
      outgoing = outgoing.map(row => row.id === match[1] ? {...row,content:JSON.parse(options.body).content} : row);
      return Response.json(outgoing.find(row => row.id === match[1]));
    }
    if (match && method === 'DELETE') {
      outgoing = outgoing.filter(row => row.id !== match[1]);
      return Response.json({ok:true});
    }
    return Response.json({});
  };
}
let server, browser;
try {
  const port = await freePort(5198);
  server = await createServer({root:CLIENT,server:{ host:'127.0.0.1', port, strictPort:true, hmr:false }});
  await server.listen();
  browser = await harness(await freePort(9372));
  const {page} = browser;
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'localStorage.setItem("trycord.token."+ location.origin, "harness-token");history.pushState = History.prototype.pushState.bind(history);('+fixture.toString()+')();',
  });
  async function until(body, label) {
    for (let i=0;i<100;i++) {
      const result = await page.evaluate('return ('+body+');').catch(()=>undefined);
      if (result) return result;
      await wait(100);
    }
    throw new Error(label + ': ' + JSON.stringify(await page.evaluate('return {text:document.body.innerText.slice(0,1000),errors:window.__trycordErrors};')));
  }
  async function click(selector, touch=false) {
    const point = await until(`(() => {const e=document.querySelector(${JSON.stringify(selector)});
      if (!e || e.disabled || !e.getClientRects().length) return null;
      const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()`,selector);
    if (touch) {
      await page.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await page.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } else {
      await page.send('Input.dispatchMouseEvent',{...point,type:'mouseMoved'});
      await page.send('Input.dispatchMouseEvent',{...point,type:'mousePressed',button:'left',clickCount:1});
      await page.send('Input.dispatchMouseEvent',{...point,type:'mouseReleased',button:'left',clickCount:1});
    }
  }
  async function take(title) {
    if (!shots) return;
    await mkdir(shots,{recursive:true});
    const result = await page.send('Page.captureScreenshot',{format:'png'});
    await writeFile(join(shots,title+'.png'),Buffer.from(result.data,'base64'));
  }
  async function viewport(width, height, mobile) {
    await page.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
    await page.send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:mobile?5:1});
  }
  async function aligned(width) {
    const dims = await until(`(() => {const from=s=>document.querySelector(s)?.getBoundingClientRect();
      const a=from('.tc-fed-origin-inner'), b=from('.tc-fed-history .tb-timeline'), c=from('.tc-fed-workspace .tb-composer');
      return a && b && c && [a.left,b.left,c.left,a.right,b.right,c.right,document.documentElement.scrollWidth,a.top,from('.tc-fed-workspace').top];})()`,'Shared chat alignment');
    assert.ok(Math.max(...dims.slice(0,3)) - Math.min(...dims.slice(0,3)) < 2, JSON.stringify(dims));
    assert.ok(Math.max(...dims.slice(3,6)) - Math.min(...dims.slice(3,6)) < 2, JSON.stringify(dims));
    assert.equal(dims[6],width);
    assert.ok(dims[7] - dims[8] < 80, `Origin should follow the header, not float in the middle: ${dims}`);
  }
  await viewport(1440,900,false);
  const base='http://127.0.0.1:'+port;
  await page.send('Page.navigate',{url:base+route+general});
  await until("document.querySelector('.tc-fed-receipt')?.textContent.includes('Delivery not confirmed')",'Mounted outgoing receipt');
  await aligned(1440);
  assert.equal(await page.evaluate("return document.querySelectorAll('.tc-fed-history .tb-daysep').length;"),2);
  assert.equal(await page.evaluate("return !matchMedia('(hover:hover) and (pointer:fine)').matches || getComputedStyle(document.querySelector('.tc-fed-actions')).opacity === '0';"),true);
  await take('federated-desktop');
  await click('.tc-fed-row button[aria-label="Reply"]');
  await until("document.querySelector('.tb-editing')?.textContent.includes('Replying to Mira')",'Reply context');
  await page.send('Input.insertText',{text:'Reply from the mounted workspace.'});
  await click('.tc-fed-workspace button[type="submit"]');
  await until("document.body.innerText.includes('Reply from the mounted workspace.')",'Posted reply rendered');
  assert.deepEqual(await page.evaluate('return window.fixture.received;'),{content:'Reply from the mounted workspace.',replyToId:'post-1'});

  await page.evaluate('window.fixture.many=true;return true;');
  await click('button[aria-label="Refresh relayed messages"]');
  await until("document.querySelectorAll('.tc-fed-row').length > 40",'Refreshed long history');
  await page.evaluate("document.querySelector('.tc-fed-history').scrollTop=0;return true;");
  await until("!!document.querySelector('.tc-fed-jump')",'Scrolled away from latest');
  await click('.tc-fed-jump');
  await until("!document.querySelector('.tc-fed-jump')",'Jump returned to latest');

  await viewport(390,844,true);
  await page.send('Page.navigate',{url:base+route+general});
  await until("!!document.querySelector('.tc-fed-workspace .tb-composer')",'Phone composer');
  await aligned(390);
  assert.equal(await page.evaluate("return getComputedStyle(document.querySelector('.tc-fed-actions')).opacity;"),'1');
  await take('federated-phone');
  await click('button[aria-label="Remove message"]',true);
  await until("document.querySelector('[role=dialog]')?.innerText.includes('Remove outgoing message?')",'Phone removal confirms before deleting');

  await page.send('Page.navigate',{url:base+route+board});
  await until("document.querySelector('.tc-fed-readonly')?.textContent.includes('read-only here')",'Read-only channel');
  assert.equal(await page.evaluate("return !!document.querySelector('.tc-fed-workspace textarea');"),false);
  console.log('PASS: mounted desktop and emulated touch, common lane, reply, delivery state, scroll, removal confirmation, read-only access.');
} finally {
  try { await browser?.shutdown(); } finally { await server?.close(); }
}
