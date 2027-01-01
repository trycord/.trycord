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
  const ownerStatus=await(await status('owner')).json();assert.deepEqual(ownerStatus.games.map(x=>x.id),['relay','chaotic-assembly','avalos-conquest','bridge','velocity','terraforge']);
  assert.equal((await launch('owner','unknown')).status,404);
  const response=await launch('owner');assert.equal(response.status,200);assert.equal((await response.json()).path,mount+'/relay');
  const header=response.headers.get('set-cookie');assert.match(header,/HttpOnly; Secure; SameSite=Strict/);
  const cookie=header.split(';')[0],read=url=>req(url,{headers:{cookie}});
  const page=await read(mount+'/relay');assert.equal(page.status,200);assert.equal(page.headers.get('cache-control'),'private, no-store');
  const html=await page.text();const asset=html.match(/src="([^"]+\.js)"/)[1];assert.ok(asset.startsWith(mount+'/assets/'));
  assert.equal((await req(asset)).status,401);assert.equal((await read(asset)).status,200);assert.equal((await req(asset.replace(mount,''))).status,404);
  for(const name of [...ownerStatus.games.map(g=>g.id),'scrapline','andromeda']){
    assert.equal((await req(mount+'/'+name)).status,401,name);
    assert.equal((await read(mount+'/'+name)).status,200,name);
    const launched=await launch('owner',name);assert.equal(launched.status,200,name);assert.equal((await launched.json()).path,mount+'/'+name);
    for(const id of ['member','admin','moderator','bot'])assert.equal((await launch(id,name)).status,403,name);
  }assert.equal((await read(mount+'/nonsense')).status,404);
  assert.deepEqual(await(await read(mount+'/identity')).json(),{userId:'owner'});
  actors.owner.role='TRUST_SAFETY_ADMIN';assert.equal((await read(asset)).status,403);actors.owner.role='PLATFORM_ADMIN';
  const original=actors.owner;delete actors.owner;assert.equal((await read(asset)).status,401);actors.owner=original;
  time=2*60*60*1000+1;assert.equal((await read(asset)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
module.exports={fixture};

test('cross-site backup launch exchanges a single-use ticket on the API origin',async()=>{
 const vm=require('node:vm');
 const server=await new Promise(resolve=>{const s=fixture().listen(0,'127.0.0.1',()=>resolve(s));});
 const req=(url,options={})=>fetch('http://127.0.0.1:'+server.address().port+url,options);
 const api='/api/game-beta',mount='/playtest/games';
 const launch=(id='owner',game='relay')=>req(api+'/session',{method:'POST',headers:{authorization:'Bearer '+id,'content-type':'application/json',origin:'https://trycord.dev'},body:JSON.stringify({game,handoff:true})});
 const redeem=ticket=>req(mount+'/launch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ticket})});
 try{
  assert.equal((await req(mount+'/launch')).status,200);
  assert.equal((await req(mount+'/relay')).status,401);
  for(const id of ['member','admin','moderator','bot'])assert.equal((await launch(id)).status,403);
  const response=await launch();assert.equal(response.status,200);assert.equal(response.headers.get('set-cookie'),null);
  const {ticket,path}=await response.json();assert.match(ticket,/^[a-f0-9]{64}$/);assert.equal(path,mount+'/relay');
  // Exercise the real bootstrap script after top-level navigation, with a
  // first-party fetch and no cookies carried from the launch API response.
  const js=await(await req(mount+'/launch.js')).text();let cleared=false,redirected,header;
  const location={hash:'#'+ticket,pathname:mount+'/launch',replace(value){redirected=value}};
  const history={replaceState(_a,_b,url){assert.equal(url,mount+'/launch');cleared=true;location.hash=''}};
  const document={getElementById(){return {textContent:''}}};
  await new Promise((resolve,reject)=>{
    const context={location,history,document,fetch:async(url,options)=>{
      try{assert.ok(cleared);assert.equal(options.credentials,'same-origin');assert.equal(url,mount+'/launch');assert.deepEqual(JSON.parse(options.body),{ticket});const r=await req(url,options);header=r.headers.get('set-cookie');assert.equal(r.status,200);return r;}
      catch(e){reject(e);throw e;}
    }};
    location.replace=value=>{redirected=value;resolve()};
    vm.runInNewContext(js,context);setTimeout(()=>reject(Error('Bootstrap did not navigate')),1000).unref();
  });
  assert.equal(redirected,mount+'/relay');assert.match(header,/HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await redeem(ticket)).status,401);
  const cookie=header.split(';')[0];assert.equal((await req(path,{headers:{cookie}})).status,200);
  const expired=await(await launch()).json();time+=60001;assert.equal((await redeem(expired.ticket)).status,401);
  const revoked=await(await launch()).json();actors.owner.role='TRUST_SAFETY_ADMIN';assert.equal((await redeem(revoked.ticket)).status,403);actors.owner.role='PLATFORM_ADMIN';
  const invalid=await(await launch()).json();assert.equal((await redeem('f'.repeat(64))).status,401);
  const concurrent=await Promise.all([redeem(invalid.ticket),redeem(invalid.ticket)]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,401]);
 }finally{actors.owner.role='PLATFORM_ADMIN';await new Promise(resolve=>server.close(resolve));}
});

test('all RC3 compiled assets, including every activity chunk, require the owner cookie',async()=>{
 const fs=require('node:fs');
 const server=await new Promise(resolve=>{const s=fixture().listen(0,'127.0.0.1',()=>resolve(s));});
 const req=(url,options={})=>fetch('http://127.0.0.1:'+server.address().port+url,options);
 const assets=fs.readdirSync(path.join(dir,'assets'));
 assert.ok(assets.some(name=>/^AvalosShipDesigner-.*\.js$/.test(name)));
 assert.ok(assets.some(name=>/^AndromedaActivity-.*\.js$/.test(name)));
 assert.ok(assets.some(name=>/^BridgeActivity-.*\.js$/.test(name)));
 assert.ok(assets.some(name=>/^VelocityActivity-.*\.js$/.test(name)));
 try{
  const response=await req('/api/game-beta/session',{method:'POST',headers:{authorization:'Bearer owner','content-type':'application/json'},body:JSON.stringify({game:'scrapline'})});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie').split(';')[0];
  for(const name of assets){
   const url='/playtest/games/assets/'+encodeURIComponent(name);
   assert.equal((await req(url,{method:'HEAD'})).status,401,name);
   assert.equal((await req(url,{method:'HEAD',headers:{cookie}})).status,200,name);
   assert.equal((await req('/assets/'+encodeURIComponent(name),{method:'HEAD'})).status,404,name);
  }
  const sample='/playtest/games/assets/'+assets.find(name=>/^AvalosShipDesigner-.*\.js$/.test(name));
  actors.owner.role='TRUST_SAFETY_ADMIN';
  assert.equal((await req(sample,{method:'HEAD',headers:{cookie}})).status,403);
 }finally{actors.owner.role='PLATFORM_ADMIN';await new Promise(resolve=>server.close(resolve));}
});
