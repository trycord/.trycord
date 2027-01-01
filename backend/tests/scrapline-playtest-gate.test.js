'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const express = require('express');
const { create } = require('../src/routes/scraplinePlaytest');

test('legacy private bundle requires the current exact owner session on every request', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-playtest-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<base href="/">private-playtest');
  fs.writeFileSync(path.join(dir, 'assets', 'game.js'), 'private-game');
  const grants = new Set();
  const active = new Set(['admin','member','tester','community-owner']);
  let clock = 0;
  const auth = (req,res,next) => {
    const id = (req.get('authorization') || '').replace(/^Bearer /,'');
    if (!active.has(id)) return res.sendStatus(401);
    req.user = {id};
    next();
  };
  const admin = (req,res,next) => auth(req,res,() => req.user.id==='admin' ? next() : res.sendStatus(403));
  const db = {
    ignoreKeyword:'OR IGNORE',
    async get(sql,[value]) {
      return sql.includes('instance_settings') ? grants.has(value) : active.has(value) ? {is_bot:false,username:value==='admin'?'trycord_administrator':value} : null;
    },
    async run(sql,[key]) { if (sql.startsWith('DELETE')) grants.delete(key); else grants.add(key); },
  };
  const roles = { get: async id => id==='admin'?{username:'trycord_administrator'}:null, allows: role => !!role };
  const playtest = create({dir,auth,admin,db,platformRoles:roles,clock:()=>clock});
  const app = express();
  app.use('/api/playtest/scrapline',playtest.api);
  app.use(playtest.mount,playtest.files);
  const server = await new Promise(resolve => { const s=app.listen(0,'127.0.0.1',()=>resolve(s)); });
  try {
    const request = (url, opts={}) => fetch('http://127.0.0.1:'+server.address().port+url,opts);
    const api = '/api/playtest/scrapline';
    const game = playtest.mount+'/home/scrapline';
    const asset = playtest.mount+'/assets/game.js';
    const session = id => request(api+'/session',{method:'POST',headers:{authorization:'Bearer '+id}});
    const manage = (method,id) => request(api+'/testers/tester',{method,headers:{authorization:'Bearer '+id}});
    assert.equal((await request(game)).status,401);
    assert.equal((await request(asset)).status,401);
    assert.equal((await request('/assets/game.js')).status,404);
    assert.equal((await session('member')).status,403);
    assert.equal((await manage('PUT','community-owner')).status,403);
    assert.equal((await manage('PUT','admin')).status,403);
    const adminSession = await session('admin');
    const tester = await session('tester');
    assert.equal(adminSession.status,200);
    assert.equal(tester.status,403);
    assert.match(adminSession.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
    const read = (url,res) => request(url,{headers:{cookie:res.headers.get('set-cookie').split(';')[0]}});
    const page = await read(game,adminSession);
    assert.equal(page.status,200);
    assert.match(await page.text(),/base href="\/playtest\/scrapline\/"/);
    const file = await read(asset,adminSession);
    assert.equal(file.status,200);
    assert.equal(file.headers.get('cache-control'),'private, no-store');
    assert.equal(await file.text(),'private-game');
    assert.equal((await manage('DELETE','admin')).status,403);
    assert.equal((await read(asset,adminSession)).status,200);
    active.delete('admin');
    assert.equal((await read(asset,adminSession)).status,401);
    active.add('admin');
    clock=11*60*1000;
    assert.equal((await read(asset,adminSession)).status,401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
