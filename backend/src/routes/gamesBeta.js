'use strict';
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { fail, wrap } = require('../errors');
const mount = '/playtest/games';
const cookie = 'trycord_games_beta';
const owner = 'trycord_administrator';
const lifetime = 2 * 60 * 60 * 1000;
const handoffLifetime = 60 * 1000;
const handoffPattern = /^[a-f0-9]{64}$/;
// The public bootstrap carries no game content. A one-use fragment is removed
// before exchanging it for a first-party cookie on the selected API origin.
const bootstrap = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Private Games Beta</title></head><body style="background:#101114;color:#eee;font:18px system-ui;padding:2rem"><h1>Private Games Beta</h1><p id="beta-status">Verifying your private beta session…</p><p><a style="color:#ffb477" href="https://trycord.dev/app/home/activities">Return to Trycord</a></p><script src="${mount}/launch.js" defer></script></body></html>`;
const bootstrapScript = `(() => {
  const ticket = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);
  const message = document.getElementById('beta-status');
  const fail = () => { message.textContent = 'Private beta access expired or unavailable. Return to Trycord and open it again.'; };
  if (!/^[a-f0-9]{64}$/.test(ticket)) { fail(); return; }
  fetch('${mount}/launch', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ticket}), credentials:'same-origin', cache:'no-store', redirect:'error' })
    .then(async r => { if (!r.ok) throw Error('Access refused'); const {path} = await r.json(); if (!/^\\/playtest\\/games\\/(relay|chaotic-assembly|avalos-conquest|bridge|velocity|terraforge|scrapline|andromeda)$/.test(path)) throw Error('Invalid game'); location.replace(path); }).catch(fail);
})();`;
const games = Object.freeze([
  { id: 'relay', title: 'Relay Beta', description: 'Private visual and solo practice preview.' },
  { id: 'chaotic-assembly', title: 'Chaotic Assembly', description: 'Modular ground and air vehicles, workshop and local skirmish.' },
  { id: 'avalos-conquest', title: 'Avalos Conquest', description: '3D galactic strategy, ship designer and convoy trials.' },
  { id: 'bridge', title: 'Bridge', description: 'Multistation starship crew simulation.' },
  { id: 'velocity', title: 'Velocity', description: 'High-speed modular vehicle racing.' },
  { id: 'terraforge', title: 'Terraforge', description: 'Private first-person voxel sandbox.' },
]);
const legacyGames = new Set(['scrapline','andromeda']);
function isOwner(role, player, platformRoles) {
  return !!player && Number(player.is_bot ?? 1) === 0 && player.username === owner &&
    role?.username === owner && platformRoles.allows(role, 'platform.admin');
}
function create({ dir, auth, db, platformRoles, clock = Date.now }) {
  const api = express.Router(), files = express.Router(), grants = new Map(), handoffs = new Map();
  const available = !!dir && fs.existsSync(path.join(dir, 'beta.html'));
  if (available) {
    const scan = root => { for (const entry of fs.readdirSync(root, {withFileTypes:true})) {
      if (entry.isSymbolicLink()) throw new Error('Games beta bundle must not contain symlinks');
      if (entry.isDirectory()) scan(path.join(root,entry.name));
    }}; scan(dir);
  }
  const noCache = (_req,res,next) => { res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}); next(); };
  api.use(noCache); files.use(noCache);
  async function eligible(id) {
    if (!id) return false;
    const player = await db.get('SELECT username, is_bot FROM users WHERE id = ?', [id]);
    return isOwner(await platformRoles.get(id), player, platformRoles);
  }
  async function requireOwner(req,res,next) {
    try { if (!await eligible(req.user?.id)) return fail(res,'PERMISSION_DENIED','Private beta access required',403); next(); }
    catch(e){ next(e); }
  }
  api.get('/status',auth,wrap(async(req,res)=>{
    const allowed = await eligible(req.user?.id);
    res.json({allowed, games:allowed && available ? games : []});
  }));
  function prune(map, time) { for (const [key, record] of map) if (record.until <= time) map.delete(key); }
  function issueCookie(res, bearer, userId, time) {
    prune(grants, time);
    if (grants.size >= 32) return false;
    const key = randomBytes(32).toString('hex');
    grants.set(key, {bearer, userId, until:time+lifetime});
    res.cookie(cookie,key,{path:mount,httpOnly:true,secure:true,sameSite:'strict',maxAge:lifetime});
    return true;
  }
  api.post('/session',auth,requireOwner,(req,res)=>{
    const requested = req.body?.game;
    const game = games.find(x=>x.id===requested)|| (legacyGames.has(requested)?{id:requested}:null);
    if(!available||!game)return fail(res,'NOT_FOUND','Game beta unavailable',404);
    const bearer=req.get('authorization');
    if(!bearer?.startsWith('Bearer '))return fail(res,'AUTH_REQUIRED','Sign in to Trycord first',401);
    const time=clock(), target=mount+'/'+game.id;
    if(req.body?.handoff === true) {
      prune(handoffs,time);
      if(handoffs.size>=32)return fail(res,'RATE_LIMITED','Beta launch limit reached',429);
      const ticket=randomBytes(32).toString('hex');
      handoffs.set(ticket,{bearer,userId:req.user.id,target,until:time+handoffLifetime});
      return res.json({path:target,ticket});
    }
    // Older clients still launch on the same site; they cannot use the
    // first-party handoff protocol until their launcher has been updated.
    if(!issueCookie(res,bearer,req.user.id,time))return fail(res,'RATE_LIMITED','Beta launch limit reached',429);
    res.json({path:target});
  });
  files.get('/launch',(_req,res)=>res.type('html').send(bootstrap));
  files.get('/launch.js',(_req,res)=>res.type('application/javascript').send(bootstrapScript));
  files.post('/launch',(req,res,next)=>{
    const ticket=req.body?.ticket;
    if(!available||typeof ticket!=='string'||!handoffPattern.test(ticket))return fail(res,'AUTH_REQUIRED','Open the private beta from Trycord first',401);
    const grant=handoffs.get(ticket);
    // Consume before any async authorization: concurrent redemption cannot reuse it.
    handoffs.delete(ticket);
    if(!grant||grant.until<=clock())return fail(res,'AUTH_REQUIRED','Beta launch expired. Open it again from Trycord',401);
    req.headers.authorization=grant.bearer; req.betaHandoff=grant; next();
  },auth,requireOwner,(req,res)=>{
    const grant=req.betaHandoff;
    if(grant.userId!==req.user.id)return fail(res,'PERMISSION_DENIED','Private beta access required',403);
    if(!issueCookie(res,grant.bearer,grant.userId,clock()))return fail(res,'RATE_LIMITED','Beta launch limit reached',429);
    res.json({path:grant.target});
  });
  files.use((req,res,next)=>{
    if(!['GET','HEAD'].includes(req.method))return res.sendStatus(405);
    if(!available)return res.sendStatus(404);
    const fragment=String(req.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='));
    const key=fragment?.slice(cookie.length+1),grant=grants.get(key);
    if(!grant||grant.until<=clock()){if(key)grants.delete(key);return fail(res,'AUTH_REQUIRED','Open the private beta from Trycord first',401);}
    req.headers.authorization=grant.bearer; req.betaGrant=grant; next();
  },auth,requireOwner,(req,res,next)=>{
    if(req.betaGrant.userId!==req.user.id)return fail(res,'PERMISSION_DENIED','Private beta access required',403); next();
  });
  files.get('/identity',(req,res)=>res.json({userId:req.user.id}));
  if(available){
    const entry=fs.readFileSync(path.join(dir,'beta.html'),'utf8');
    files.get([...games.map(g=>'/'+g.id),...Array.from(legacyGames,g=>'/'+g)],(_req,res)=>res.type('html').send(entry));
    files.use('/assets',express.static(path.join(dir,'assets'),{dotfiles:'deny',index:false,redirect:false,cacheControl:false,fallthrough:true}));
  }
  files.use((_req,res)=>res.sendStatus(404));
  return {api,files,mount};
}
module.exports={create,isOwner};
