'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {startInstance,registerUser}=require('../helpers/instance');

test('activity switches enforce both mode classes without losing existing settings', async t=>{
  const instance=await startInstance({env:{ADMIN_USERNAMES:'fixture_activities_admin',VOICE_VIDEO_ENABLED:'false'}});
  t.after(()=>instance.stop());
  const admin=await registerUser(instance,'fixture_activities_admin');
  const player=await registerUser(instance,'fixture_activities_player');
  const config='/api/admin/settings', directory='/api/voice/activities';
  const launch='/api/voice/activities/blackout/scenario/entry';
  const queue='/api/voice/relay/quick-play';
  const change=async values=>assert.equal((await admin.put(config,values)).status,200);
  assert.equal((await player.put(config,{'activities.enabled':false})).status,403);
  await change({'activities.blackoutSolo':true,'activities.relayQuickPlay':true});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
  await change({'activities.soloEnabled':false});
  assert.equal((await player.get(launch)).status,403);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
  assert.equal((await player.get(directory)).data.blackoutSolo,undefined);
  await change({'activities.soloEnabled':true,'activities.multiplayerEnabled':false});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'join'})).status,409);
  await change({'activities.enabled':false,'activities.multiplayerEnabled':true});
  assert.equal((await player.get(launch)).status,403);
  assert.equal((await player.post(queue,{action:'join'})).status,409);
  assert.deepEqual((await player.get(directory)).data,{sketch:false,relayPractice:false,relayVersus:false});
  await change({'activities.enabled':true});
  assert.equal((await player.get(launch)).status,200);
  assert.equal((await player.post(queue,{action:'status'})).status,200);
});

test('each game switch blocks only that game and preserves its enabled mode', async t=>{
  const instance=await startInstance({env:{ADMIN_USERNAMES:'fixture_game_switches',VOICE_VIDEO_ENABLED:'on',
    VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14105'}});
  t.after(()=>instance.stop());
  const admin=await registerUser(instance,'fixture_game_switches');
  const player=await registerUser(instance,'fixture_game_player');
  const config='/api/admin/settings', prefix='/api/voice/activities';
  const directory=async()=> (await admin.get(prefix)).data;
  const change=async values=>assert.equal((await admin.put(config,values)).status,200);
  const games=[
    ['andromeda','campaign','andromedaSolo'],['blackout','scenario','blackoutSolo'],
    ['bridge','rescue','bridgeSolo'],['containment','scenario','containmentSolo'],
    ['sovereign','scenario','sovereignSolo'],['velocity','race','velocitySolo'],
  ];
  await change(Object.fromEntries(games.map(([, ,flag])=>['activities.'+flag,true])));
  for(const [game,mode,flag] of games) {
    const key='activities.'+game+'Enabled';
    const launch=prefix+'/'+game+'/'+mode+'/entry';
    assert.equal((await player.put(config,{[key]:false})).status,403);
    assert.equal((await player.get(launch)).status,200);
    await change({[key]:false});
    assert.equal((await player.get(launch)).status,403);
    const flags=await directory();
    assert.equal(flags[flag],undefined);
    assert.ok(games.every(([other,,otherFlag])=>other===game||flags[otherFlag]===true));
    await change({[key]:true});
    assert.equal((await player.get(launch)).status,200);
  }

  const place=(await admin.post('/api/servers',{name:'Activity gate fixtures'})).data;
  const room=(await admin.post('/api/servers/'+place.serverId+'/channels',{name:'Activity test',type:'voice'})).data;
  assert.ok(room.id);
  const channel='/api/voice/channels/'+room.id;
  const relay=channel+'/relay', bridge=channel+'/bridge', queue='/api/voice/relay/quick-play';
  await change({'activities.relayPractice':true,'activities.relayVersus':true,'activities.relayQuickPlay':true,'activities.bridgeMultiplayer':true});
  assert.equal((await admin.get(relay+'/entry?mode=practice')).status,200);
  assert.equal((await admin.get(relay+'/entry?mode=versus')).status,200);
  assert.equal((await admin.get(relay)).status,200);
  assert.equal((await admin.post(queue,{action:'status'})).status,200);
  assert.equal((await admin.get(bridge)).status,200);
  await change({'activities.relayEnabled':false});
  assert.equal((await admin.get(relay+'/entry?mode=practice')).status,403);
  assert.equal((await admin.get(relay+'/entry?mode=versus')).status,403);
  assert.equal((await admin.post(relay,{action:'create',teamSize:1})).status,403);
  assert.equal((await admin.post(queue,{action:'join'})).status,409);
  assert.equal((await directory()).bridgeMultiplayer,true);
  await change({'activities.relayEnabled':true,'activities.bridgeEnabled':false});
  assert.equal((await admin.get(relay+'/entry?mode=practice')).status,200);
  assert.equal((await admin.get(relay+'/entry?mode=versus')).status,200);
  assert.equal((await admin.post(queue,{action:'status'})).status,200);
  assert.equal((await admin.post(bridge,{action:'create'})).status,403);
  assert.equal((await admin.get(prefix+'/bridge/rescue/entry')).status,403);
});
