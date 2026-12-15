const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, registerUser } = require('../helpers/instance');
const { createRelayLobbyStore } = require('../../src/services/voice/relay-lobby');

test('relay lobby enforces administrator cap, current permissions, balanced teams, and host lock', async t => {
  const instance = await startInstance({ env: {
    VOICE_VIDEO_ENABLED:'on', VOICE_VIDEO_PROVIDER:'mesh', TRYCORD_TURN_PORT:'14038', ADMIN_USERNAMES:'relay_operator',
  } });
  t.after(() => instance.stop());
  const admin = await registerUser(instance,'relay_operator');
  const peer = await registerUser(instance,'relay_peer');
  const third = await registerUser(instance,'relay_third');
  const stranger = await registerUser(instance,'relay_stranger');
  const community = await admin.post('/api/servers',{name:'Relay lobby QA'});
  assert.equal(community.status,200);
  const server = community.data.serverId;
  const made = await admin.post('/api/servers/'+server+'/channels',{name:'Arena',type:'voice'});
  const channel=made.data.id;
  assert.ok(channel);
  for (const p of [peer,third]) assert.ok((await p.post('/api/servers/join/'+community.data.joinCode,{})).status<300);
  const endpoint='/api/voice/channels/'+channel+'/relay';
  assert.equal((await admin.get(endpoint)).status,403);
  const setting='/api/admin/settings';
  assert.equal((await peer.put(setting,{'activities.relayVersus':true})).status,403);
  assert.equal((await admin.put(setting,{'activities.relayMaxTeamSize':6})).status,400);
  assert.equal((await admin.put(setting,{'activities.relayVersus':true,'activities.relayMaxTeamSize':5})).status,200);
  assert.equal((await peer.put(setting,{'activities.relayPhysics':'enhanced'})).status,403);
  assert.equal((await admin.put(setting,{'activities.relayPhysics':'anything'})).status,400);
  assert.equal((await admin.put(setting,{'activities.relayPhysics':'lightweight'})).status,200);
  const read=await admin.get(endpoint);
  assert.equal(read.data.physics,'lightweight');
  assert.equal(read.status,200);
  assert.equal(read.headers.get('Cache-Control'),'no-store');
  assert.equal(read.data.maxTeamSize,5);
  assert.ok(read.data.mapIds.includes('meridian-array'));
  assert.equal((await stranger.get(endpoint)).status,403);
  assert.equal((await admin.post(endpoint,{action:'create',teamSize:1,mapId:'not-real'})).status,400);
  const attempts = await Promise.all([peer,admin].map(user=>user.post(endpoint,{action:'create',teamSize:1})));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const host=attempts[0].status===200?peer:admin;
  const joiner=host===admin?peer:admin;
  const lobby=attempts.find(r=>r.status===200).data.lobby;
  const command=(who,action,rest={})=>who.post(endpoint,{action,lobbyId:lobby.id,...rest});
  assert.equal((await command(host,'lock')).status,409);
  assert.equal((await command(joiner,'format',{teamSize:2})).status,403);
  assert.equal(lobby.mapId,'ember-yard');
  assert.equal((await command(joiner,'map',{mapId:'signal-ring'})).status,403);
  assert.equal((await command(host,'map',{mapId:'not-real'})).status,400);
  assert.equal((await command(host,'map',{mapId:'meridian-array'})).data.lobby.mapId,'meridian-array');
  assert.equal((await command(host,'map',{mapId:'signal-ring'})).data.lobby.mapId,'signal-ring');
  const joined=await command(joiner,'join');
  assert.equal(joined.status,200,JSON.stringify(joined.data));
  assert.equal(joined.data.lobby.mapId,'signal-ring');
  assert.deepEqual(joined.data.lobby.players.map(p=>p.team),['ember','frost']);
  assert.equal((await command(third,'join')).status,409);
  assert.equal((await command(host,'lock')).data.lobby.locked,true);
  assert.equal((await command(host,'format',{teamSize:2})).status,409);
  assert.equal((await command(host,'map',{mapId:'switchback'})).status,409);
  assert.equal((await command(host,'leave')).data.lobby.locked,false);
  assert.equal((await command(joiner,'leave')).data.lobby,null);
  assert.equal((await command(joiner,'join')).status,404);
  const five=await admin.post(endpoint,{action:'create',teamSize:5});
  assert.equal(five.data.lobby.teamSize,5);
  const players = [peer,third];
  for (let i=0;i<8;i++) {
    const player=await registerUser(instance,'relay_extra_'+i);
    assert.ok((await player.post('/api/servers/join/'+community.data.joinCode,{})).status<300);
    players.push(player);
  }
  const joins=await Promise.all(players.map(player=>player.post(endpoint,{action:'join',lobbyId:five.data.lobby.id})));
  assert.equal(joins.filter(r=>r.status===200).length,9);
  assert.equal(joins.filter(r=>r.status===409).length,1);
  const populated=(await admin.get(endpoint)).data.lobby;
  assert.equal(populated.players.filter(p=>p.team==='ember').length,5);
  assert.equal(populated.players.filter(p=>p.team==='frost').length,5);
  // Revoking channel access between join and lock invalidates that seat.
  const revoked=populated.players.find(p=>p.id!==populated.hostId).id;
  await instance.db.run('UPDATE server_members SET timeout_expires_at = ? WHERE server_id = ? AND user_id = ?',
    [new Date(Date.now()+60_000).toISOString(),server,revoked]);
  assert.equal((await admin.post(endpoint,{action:'lock',lobbyId:five.data.lobby.id})).status,409);
  assert.equal((await admin.get(endpoint)).data.lobby.players.length,9);
  for(const [i,p] of players.entries()) if(joins[i].status===200 && p.user.id!==revoked) {
    await p.post(endpoint,{action:'leave',lobbyId:five.data.lobby.id});
  }
  assert.equal((await admin.put(setting,{'activities.relayMaxTeamSize':2})).status,200);
  const active = players.find(p=>p.user.id!==revoked);
  assert.equal((await active.post(endpoint,{action:'join',lobbyId:five.data.lobby.id})).status,409);
  assert.equal((await admin.post(endpoint,{action:'format',lobbyId:five.data.lobby.id,teamSize:2})).data.lobby.teamSize,2);
  assert.equal((await admin.put(setting,{'activities.relayVersus':false})).status,200);
  assert.equal((await peer.get(endpoint)).status,403);
});

test('relay store bounds memory and expires abandoned lobbies without a timer', () => {
  let now=0;
  const store=createRelayLobbyStore({now:()=>now,capacity:1,idleMs:500});
  const create=(channel,id)=>store.change(channel,{id,name:id},{action:'create',teamSize:1},2);
  assert.ok(create('one','host').data);
  assert.equal(create('two','peer').status,429);
  now=500;
  assert.equal(store.view('one','host',2).lobby,null);
  assert.ok(create('two','peer').data);
});
