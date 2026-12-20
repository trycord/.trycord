'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const {Client, UsageError, PermissionError} = require('..');
const {startInstance, registerUser} = require('../../../backend/tests/helpers/instance');
const {ensureVersionedApi} = require('../../../backend/tests/developer/helpers/developer');

test('packaged command declaration, input checks, authority, and community reply', async t => {
  const instance = await startInstance({ jobs:false, client:false, publicSite:false });
  t.after(() => instance.stop());
  const base = (await ensureVersionedApi(instance)).replace(/\/api\/v1$/,'');
  const owner = await registerUser(instance,'sdk_command_owner');
  const other = await registerUser(instance,'sdk_command_outsider');
  const community = await owner.post('/api/servers',{name:'SDK command fixture'});
  assert.equal(community.status,200);
  const {serverId,channelId} = community.data;
  const created = await owner.post('/api/v1/communities/'+serverId+'/applications',{name:'SDK command bot',scopes:['messages:write']});
  assert.equal(created.status,201);
  const client = new Client({token:owner.token,baseUrl:base});
  const bot = new Client({token:created.data.token,baseUrl:base});
  const outsider = new Client({token:other.token,baseUrl:base});
  const id = created.data.application.id;
  const command = {
    name:'check-in',
    response:'{status} · {count} · {quiet}',
    options:[
      {name:'status',type:'choice',choices:['ready','busy'],required:true},
      {name:'count',type:'number',required:true},
      {name:'quiet',type:'boolean',required:true},
    ],
  };
  await assert.rejects(client.registerCommand(serverId,id,{...command,name:'/check-in'}),UsageError);
  for(const restricted of [bot,outsider]) {
    await assert.rejects(restricted.registerCommand(serverId,id,command), e=>e instanceof PermissionError || e.status===404);
  }
  const registered = await client.registerCommand(serverId,id,command);
  assert.equal(registered.name,'check-in');
  assert.deepEqual(registered.options[0].choices,['ready','busy']);
  assert.equal(registered.options[1].type,'number');
  const send = await owner.post('/api/channels/'+channelId+'/messages',{content:'/check-in status=ready count=2.5 quiet=false'});
  assert.equal(send.status,200);
  const expires=Date.now()+2500;
  let reply;
  do {
    const history=await owner.get('/api/channels/'+channelId+'/messages');
    reply=(history.data.messages||history.data||[]).find(row=>row.author_id===created.data.application.botUserId);
    if(!reply)await delay(40);
  }while(!reply&&Date.now()<expires);
  assert.equal(reply?.content,'ready · 2.5 · false');
  await client.removeCommand(serverId,id,registered.id);
  const list=await owner.get('/api/v1/communities/'+serverId+'/applications/'+id+'/commands');
  assert.equal(list.status,200);
  assert.deepEqual(list.data.commands,[]);
});
