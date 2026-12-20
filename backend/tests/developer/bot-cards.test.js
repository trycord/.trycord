'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const WebSocket = require('ws');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');
const { ensureVersionedApi } = require('./helpers/developer');

test('bot cards persist and arrive on the user socket without opening privileges or preview fetching', async t => {
  const instance = await startInstance({ jobs:false, client:false, publicSite:false });
  t.after(() => instance.stop());
  const base = await ensureVersionedApi(instance);
  const owner = await registerUser(instance,'card_owner');
  const outsider = await registerUser(instance,'card_outsider');
  const community = await owner.post('/api/servers',{name:'Card fixture'});
  const outside = await outsider.post('/api/servers',{name:'Other fixture'});
  assert.equal(community.status,200);
  const {serverId,channelId} = community.data;
  const route = '/communities/'+serverId+'/channels/'+channelId+'/messages';
  async function bot(scopes){
    const row = await owner.post('/api/v1/communities/'+serverId+'/applications',{name:'Card helper '+scopes.join(' '),scopes});
    assert.equal(row.status,201);
    return { client:apiClient(base,row.data.token), app:row.data.application };
  }
  const writer = await bot(['messages:read','messages:write']);
  const readonly = await bot(['messages:read']);
  const cards = [{
    title:'Deployment', description:'<em>Literal text</em> https://example.test/no-preview',
    fields:[{name:'Status',value:'Healthy'}],
  },{title:'Second card'}];
  const body = {embeds:cards};

  assert.equal((await readonly.client.post(route,body)).status,403);
  assert.equal((await owner.post('/api/v1'+route,body)).status,403);
  const foreign = await writer.client.post('/communities/'+outside.data.serverId+'/channels/'+outside.data.channelId+'/messages',body);
  assert.ok([403,404].includes(foreign.status));
  const size = async () => (await instance.db.get('SELECT COUNT(*) AS n FROM messages WHERE channel_id=?',[channelId])).n;
  assert.equal(await size(),0);
  for(const embeds of [
    [], [{title:' ' }], [{title:'x',imageUrl:'https://example.test/'}], [{title:'x',url:'https://example.test/'}],
    [{fields:[{name:'Key',value:'a',inline:true}]}], Array.from({length:4},()=>({title:'x'})),
    [{fields:Array.from({length:7},()=>({name:'x',value:'y'}))}], [{title:'a'.repeat(129)}],
    Array.from({length:3},()=>({description:'x'.repeat(1000)})),
  ]) {
    assert.equal((await writer.client.post(route,{content:'Persist neither part',embeds})).status,400);
  }
  assert.equal(await size(),0,'invalid cards never store their companion text');

  await instance.db.run('INSERT INTO channel_permission_overrides (channel_id,permission,effect) VALUES (?,?,?)',
    [channelId,'SEND_MESSAGES','deny']);
  assert.equal((await writer.client.post(route,body)).status,403);
  await instance.db.run('DELETE FROM channel_permission_overrides WHERE channel_id=?',[channelId]);
  const now=new Date().toISOString();
  await instance.db.run('INSERT INTO e2ee_group_sessions (id,epoch,created_by,created_at,updated_at) VALUES (?,?,?,?,?)',
    [channelId,1,owner.user.id,now,now]);
  assert.equal((await writer.client.post(route,body)).data.error.code,'E2EE_VALIDATION_ERROR');
  await instance.db.run('DELETE FROM e2ee_group_sessions WHERE id=?',[channelId]);
  await instance.db.run('INSERT INTO blocked_terms (id,server_id,term,created_at) VALUES (?,?,?,?)',
    ['card-fixture-blocked-term',serverId,'fixtureblocked',now]);
  const blocked = await writer.client.post(route,{embeds:[{fields:[{name:'State',value:'fixtureblocked'}]}]});
  assert.equal(blocked.status,400);
  assert.equal(blocked.data.error.code,'BLOCKED_TERM');
  assert.equal(await size(),0);

  const ticket = await owner.post('/api/auth/ws/ticket',{});
  assert.equal(ticket.status,200);
  const socket = new WebSocket('ws://127.0.0.1:'+instance.port+'/?ticket='+encodeURIComponent(ticket.data.ticket));
  t.after(()=>socket.terminate());
  await once(socket,'open');
  const frames = [];
  socket.on('message', raw => frames.push(JSON.parse(raw.toString())));
  socket.send(JSON.stringify({type:'join',channelId}));
  await delay(100);

  const post = await writer.client.post(route,body);
  assert.equal(post.status,201,JSON.stringify(post.data));
  const expected = cards.map(card => ({kind:'bot-card',...card}));
  assert.deepEqual(post.data.embeds,expected);
  assert.equal(post.data.content,'');
  assert.equal(post.data.author_id,writer.app.botUserId);
  let live;
  for(let i=0;i<60&&!live;i++){live=frames.find(frame=>frame.type==='message'&&frame.id===post.data.id);if(!live)await delay(25);}
  assert.deepEqual(live?.embeds,expected);
  assert.equal(live?.author_is_bot,true);

  const combined = await writer.client.post(route,{content:'Companion text',embeds:[cards[1]]});
  assert.equal(combined.status,201);
  assert.equal(combined.data.content,'Companion text');
  const get = await owner.get('/api/channels/'+channelId+'/messages');
  assert.equal(get.status,200);
  const row = get.data.find(message=>message.id===post.data.id);
  assert.deepEqual(row?.embeds,expected);
  assert.equal(row?.author_is_bot,1);
  assert.deepEqual((await writer.client.get(route)).data.messages.find(row=>row.id===post.data.id)?.embeds,expected);
  const first = await owner.get('/api/channels/'+channelId+'/messages/'+post.data.id+'/thread');
  assert.deepEqual(first.data.root.embeds,expected);
  assert.equal((await outsider.get('/api/channels/'+channelId+'/messages')).status,403);
  const ordinary = await writer.client.post(route,{content:'Plain existing message'});
  assert.equal(ordinary.status,201);
  assert.equal(ordinary.data.embeds,undefined);
  const human = await owner.post('/api/channels/'+channelId+'/messages',{content:'From an ordinary session',embeds:[cards[0]]});
  assert.equal(human.status,200);
  assert.equal(await instance.db.get('SELECT message_id FROM message_bot_cards WHERE message_id=?',[human.data.id]),undefined);
  assert.equal((await instance.db.get('SELECT COUNT(*) AS n FROM message_embeds WHERE message_id=?',[post.data.id])).n,0);
  await instance.db.run('DELETE FROM messages WHERE id=?',[post.data.id]);
  assert.equal(await instance.db.get('SELECT message_id FROM message_bot_cards WHERE message_id=?',[post.data.id]),undefined);
});
