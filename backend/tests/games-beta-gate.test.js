'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const path=require('node:path');
const express=require('express');
const {create}=require('../src/routes/gamesBeta');
const dir=path.resolve(__dirname,'../private/game-beta');
const actors={owner:{username:'trycord_administrator',is_bot:0,role:'PLATFORM_ADMIN'},member:{username:'member',is_bot:0},admin:{username:'another_admin',is_bot:0,role:'PLATFORM_ADMIN'},moderator:{username:'trycord_administrator',is_bot:0,role:'TRUST_SAFETY_ADMIN'},bot:{username:'trycord_administrator',is_bot:1,role:'PLATFORM_ADMIN'}};
const db={get:async(_,[id])=>actors[id]};
const platformRoles={get:async(id)=>actors[id]||null,allows:(role,permission)=>role?.role==='PLATFORM_ADMIN'&&permission==='platform.admin'};
function auth(req,res,next){const id=(req.get('authorization')||'').replace(/^Bearer /,'');if(!actors[id])return res.sendStatus(401);req.user={id};next();}
let time=0;
function fixture(){const app=express();app.use(express.json());const beta=create({dir,auth,db,platformRoles,clock:()=>time});app.use('/api/game-beta',beta.api);app.use(beta.mount,beta.files);return app;}
test('owner-only beta admission, asset reads, legacy public path isolation and revocation',async()=>{
 const server=await new Promise(resolve=>{const s=fixture().listen(0,'127.0.0.1',()=>resolve(s));});
 const req=(url,options={})=>fetch('http://127.0.0.1:'+server.address().port+url,options);
 const api='/api/game-beta',mount='/playtest/games';
 const status=id=>req(api+'/status',{headers:{authorization:'Bearer '+id}});
 const launch=(id,game='relay')=>req(api+'/session',{method:'POST',headers:{authorization:'Bearer '+id,'content-type':'application/json'},body:JSON.stringify({game})});
 try{
  assert.equal((await req(mount+'/relay')).status,401);
  assert.equal((await req(mount+'/identity')).status,401);
  for(const id of ['member','admin','moderator','bot']){assert.deepEqual(await(await status(id)).json(),{allowed:false,games:[]});assert.equal((await launch(id)).status,403);}
  const ownerStatus=await(await status('owner')).json();assert.deepEqual(ownerStatus.games.map(x=>x.id),['relay','scrapline','terraforge']);
  assert.equal((await launch('owner','unknown')).status,404);
  const response=await launch('owner');assert.equal(response.status,200);assert.equal((await response.json()).path,mount+'/relay');
  const header=response.headers.get('set-cookie');assert.match(header,/HttpOnly; Secure; SameSite=Strict/);
  const cookie=header.split(';')[0],read=url=>req(url,{headers:{cookie}});
  const page=await read(mount+'/relay');assert.equal(page.status,200);assert.equal(page.headers.get('cache-control'),'private, no-store');
  const html=await page.text();const asset=html.match(/src="([^"]+\.js)"/)[1];assert.ok(asset.startsWith(mount+'/assets/'));
  assert.equal((await req(asset)).status,401);assert.equal((await read(asset)).status,200);assert.equal((await req(asset.replace(mount,''))).status,404);
  assert.equal((await read(mount+'/scrapline')).status,200);assert.equal((await read(mount+'/terraforge')).status,200);assert.equal((await read(mount+'/nonsense')).status,404);
  assert.deepEqual(await(await read(mount+'/identity')).json(),{userId:'owner'});
  actors.owner.role='TRUST_SAFETY_ADMIN';assert.equal((await read(asset)).status,403);actors.owner.role='PLATFORM_ADMIN';
  const original=actors.owner;delete actors.owner;assert.equal((await read(asset)).status,401);actors.owner=original;
  time=2*60*60*1000+1;assert.equal((await read(asset)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
module.exports={fixture};
