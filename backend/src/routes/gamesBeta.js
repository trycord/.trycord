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
const games = Object.freeze([
  { id: 'relay', title: 'Relay Beta', description: 'Private visual and solo practice preview.' },
  { id: 'scrapline', title: 'Scrapline', description: 'Private workshop and local skirmish.' },
  { id: 'terraforge', title: 'Terraforge', description: 'Private first-person voxel sandbox.' },
]);
function isOwner(role, player, platformRoles) {
  return !!player && Number(player.is_bot ?? 1) === 0 && player.username === owner &&
    role?.username === owner && platformRoles.allows(role, 'platform.admin');
}
function create({ dir, auth, db, platformRoles, clock = Date.now }) {
  const api = express.Router(), files = express.Router(), grants = new Map();
  const available = !!dir && fs.existsSync(path.join(dir, 'beta.html'));
  if (available) {
    const scan = root => { for (const entry of fs.readdirSync(root, {withFileTypes:true})) {
      if (entry.isSymbolicLink()) throw new Error('Games beta bundle must not contain symlinks');
      if (entry.isDirectory()) scan(path.join(root,entry.name));
    }}; scan(dir);
  }
  const noCache = (_req,res,next) => { res.set({'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}); next(); };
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
  api.post('/session',auth,requireOwner,(req,res)=>{
    const game = games.find(x=>x.id===req.body?.game);
    if(!available||!game)return fail(res,'NOT_FOUND','Game beta unavailable',404);
    const bearer=req.get('authorization');
    if(!bearer?.startsWith('Bearer '))return fail(res,'AUTH_REQUIRED','Sign in to Trycord first',401);
    const time=clock(); for(const [key,g] of grants)if(g.until<=time)grants.delete(key);
    if(grants.size>=32)return fail(res,'RATE_LIMITED','Beta launch limit reached',429);
    const key=randomBytes(32).toString('hex'); grants.set(key,{bearer,userId:req.user.id,until:time+lifetime});
    res.cookie(cookie,key,{path:mount,httpOnly:true,secure:true,sameSite:'strict',maxAge:lifetime});
    res.json({path:mount+'/'+game.id});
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
    files.get(games.map(g=>'/'+g.id),(_req,res)=>res.type('html').send(entry));
    files.use('/assets',express.static(path.join(dir,'assets'),{dotfiles:'deny',index:false,redirect:false,cacheControl:false,fallthrough:true}));
  }
  files.use((_req,res)=>res.sendStatus(404));
  return {api,files,mount};
}
module.exports={create,isOwner};
