const { test } = require('node:test');
const assert = require('node:assert/strict');
const { localInviteCode, configuredInviteCode } = require('../../src/services/inviteLinks');

test('native marker only matches the configured client, including its supported app mount', () => {
  const base = 'https://trycord.dev';
  for (const url of [base + '/invite/abc', base + '/app/invite/ABC']) assert.equal(localInviteCode(url, base, '/app'), 'ABC');
  assert.equal(localInviteCode('https://host.test/chat/invite/abc', 'https://host.test/chat'), 'ABC');
  const config = { clientBase:'https://api.trycord.dev', clientOrigins:'https://trycord.dev,http://*.trycord.dev,trycord://app', mount:'/app' };
  assert.equal(configuredInviteCode(base+'/app/invite/ABC',config),'ABC');
  assert.equal(configuredInviteCode('http://alien.trycord.dev/app/invite/ABC',config),null);
  for (const url of ['https://trycord.dev.evil.test/invite/abc','https://trycord.dev:444/invite/abc','https://trycord.dev/invite/abc?remote=1','https://user@trycord.dev/invite/abc','https://trycord.dev/invite/ab','https://trycord.dev/invite/abc/extra','https://trycord.dev/foo/invite/abc']) assert.equal(localInviteCode(url, base, '/app'), null);
});

// Exercise the real preview service with isolated data and no live DB or socket.
const fake = { invite: null, server: null, member: false, members: [], query: [] };
const dbPath = require.resolve('../../src/db');
const membershipPath = require.resolve('../../src/services/memberships');
const utilPath = require.resolve('../../src/util');
require.cache[utilPath] = { id:utilPath, filename:utilPath, loaded:true, exports:{ now:()=>new Date().toISOString(), uuid:()=> 'test' } };
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  get: async (sql) => {
    fake.query.push(sql);
    if (sql.includes('FROM invites')) return fake.invite && { ...fake.invite };
    if (sql.includes('FROM servers s')) return fake.server && { ...fake.server };
    return fake.member ? { ok: 1 } : undefined;
  },
  all: async sql => { fake.query.push(sql); return fake.members; },
}};
require.cache[membershipPath] = { id: membershipPath, filename: membershipPath, loaded: true, exports: {} };
const { preview } = require('../../src/services/invites');
const valid = { code:'TEST', server_id:'s', revoked:0, expires_at:null, max_uses:null, uses:0 };
const row = { id:'s', name:'Example', is_public:1, member_count:3, icon_url:'/api/servers/media/sv-icon', banner_url:'/api/servers/media/sv-banner' };
function reset() { Object.assign(fake,{ invite:valid, server:row, member:false, members:[{user_id:'a'},{user_id:'b'}], query:[] }); }

test('closed invitations do not fetch or expose community metadata', async () => {
  for (const [changes,state] of [[{revoked:1},'revoked'],[{expires_at:'2000-01-01'},'expired'],[{max_uses:1,uses:1},'exhausted']]) {
    reset(); fake.invite = { ...valid,...changes };
    assert.deepEqual(await preview('TEST',{viewerId:'x'}),{invite:{code:'TEST',state},server:null});
    assert.equal(fake.query.length,1);
  }
});

test('authenticated previews expose identity, count and aggregate available presence only', async () => {
  reset(); const gateway = { getPresence: ids => { assert.deepEqual(ids,['a','b']); return {a:'online',b:'offline'}; } };
  const answer = await preview('TEST',{viewerId:'x',gateway});
  assert.equal(answer.server.icon_url,row.icon_url); assert.equal(answer.server.member_count,3); assert.equal(answer.server.online_count,1); assert.equal(answer.server.is_member,false);
  assert.ok(fake.query.some(query => query.includes("<> 'invisible'")));
  reset(); fake.server = {...row,is_public:0};
  const hidden = await preview('TEST',{viewerId:'x',gateway}); assert.equal(hidden.server.online_count,undefined);
  fake.member = true; assert.equal((await preview('TEST',{viewerId:'x',gateway})).server.online_count,1);
  reset(); assert.equal((await preview('TEST',{viewerId:'x',gateway:{getPresence(){throw Error('offline')}}})).server.online_count,undefined);
  reset(); fake.server = {...row,member_count:1001}; assert.equal((await preview('TEST',{viewerId:'x',gateway})).server.online_count,undefined);
});

test('native invite queue stores a marker without fetching any website or private preview; backfill does not resurrect it', async () => {
  const url = 'https://trycord.dev/app/invite/ABC'; const stored=[]; const backfills=[];
  const env = process.env.CLIENT_URL; process.env.CLIENT_URL = 'https://trycord.dev';
  const jobsPath=require.resolve('../../src/services/jobs'); const netPath=require.resolve('../../src/services/netguard');
  const handler={};
  require.cache[jobsPath]={id:jobsPath,filename:jobsPath,loaded:true,exports:{register:(name,fn)=>{handler[name]=fn;},enqueue:async (...args)=>backfills.push(args)}};
  require.cache[netPath]={id:netPath,filename:netPath,loaded:true,exports:{fetchHtml:async()=>{throw Error('must not fetch')},assertPublicHost:async()=>{throw Error('must not resolve')}}};
  const db=require('../../src/db'); const previous={...db};
  db.get=async()=>null;db.run=async(sql,params)=>{ if(sql.startsWith('INSERT'))stored.push({id:params[0],message_id:params[1],dm_message_id:params[3],url:params[4],status:'pending'});if(sql.startsWith('UPDATE')) Object.assign(stored.at(-1),{site_name:params[0],title:params[1],description:params[2],image_url:params[3],video_url:params[4],kind:params[5],status:params[6]}); };
  db.all=async sql=>sql.includes('LEFT JOIN')?[{id:'suppressed',content:url}]:stored;
  try { const embeds=require('../../src/services/embeds'); const cards=await embeds.queue({kind:'channel',messageId:'m'},url); assert.deepEqual(cards,[{url,siteName:null,title:null,description:null,imageUrl:null,videoUrl:null,kind:'invite',status:'ok'}]);
    await embeds.backfill();assert.deepEqual(backfills,[]);await handler.embed_backfill({keyCol:'message_id',keyVal:'old',urls:[url]});assert.equal(stored.length,1);
  } finally { Object.assign(db,previous); if(env===undefined)delete process.env.CLIENT_URL;else process.env.CLIENT_URL=env; }
});
