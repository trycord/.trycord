'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const WebSocket=require('ws');
const {startInstance,registerUser}=require('../helpers/instance');

async function waitFor(frames, predicate){
  const expires=Date.now()+6500;
  while(Date.now()<expires){
    const value=frames.find(predicate);
    if(value)return value;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.fail('Timed out waiting for a Relay bot match.');
}

test('private Relay bot fill is opt-in and host-only, labels both teams, and runs its real match',async t=>{
  const instance=await startInstance({env:{
    ADMIN_USERNAMES:'fixture_bot_lobby',VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14162',
  }});
  t.after(()=>instance.stop());
  const host=await registerUser(instance,'fixture_bot_lobby');
  const peer=await registerUser(instance,'fixture_bot_lobby_peer');
  assert.equal((await host.put('/api/admin/settings',{'activities.relayVersus':true,'activities.relayMaxTeamSize':5,'activities.relayPhysics':'lightweight'})).status,200);
  const community=await host.post('/api/servers',{name:'Bot verification'});
  assert.ok((await peer.post('/api/servers/join/'+community.data.joinCode,{})).status<300);
  const channel=await host.post('/api/servers/'+community.data.serverId+'/channels',{name:'Training arena',type:'voice'});
  const channelId=channel.data.id,route='/api/voice/channels/'+channelId+'/relay';
  const lobby=await host.post(route,{action:'create',teamSize:5,mapId:'meridian-array'});
  assert.equal(lobby.status,200);
  const lobbyId=lobby.data.lobby.id;
  assert.equal((await peer.post(route,{action:'join',lobbyId})).status,200);
  const changeRules=(account,teamTagRules)=>account.post(route,{action:'rules',lobbyId,teamTagRules});
  const proposed={durationSeconds:60,scoreLimit:6};
  assert.equal((await changeRules(peer,proposed)).status,403);
  assert.equal((await changeRules(host,{...proposed,durationSeconds:6000})).status,400);
  const updated=await changeRules(host,proposed);
  assert.equal(updated.status,200);
  assert.deepEqual(updated.data.lobby.teamTagRules,proposed);
  assert.deepEqual((await peer.get(route)).data.lobby.teamTagRules,proposed);
  const lock=(account,botDifficulty)=>account.post(route,{action:'lock',lobbyId,withBots:true,...(botDifficulty?{botDifficulty}:{})});
  assert.equal((await lock(host)).status,403);
  assert.equal((await host.post(route,{action:'lock',lobbyId})).status,409);
  assert.equal((await host.put('/api/admin/settings',{'activities.relayLobbyBots':true})).status,200);
  assert.equal((await lock(peer,'master')).status,403);
  assert.equal((await lock(host,'constructor')).status,400);
  const legacyLock=await lock(host);
  assert.deepEqual(legacyLock.data.botDifficulties,['recruit','regular','veteran','elite','master','adaptive']);
  assert.equal(legacyLock.data.lobby.botDifficulty,'regular');
  assert.equal((await host.post(route,{action:'unlock',lobbyId})).data.lobby.botDifficulty,undefined);
  const locked=await lock(host,'adaptive');
  assert.equal(locked.status,200);
  assert.equal(locked.data.lobby.withBots,true);
  assert.equal(locked.data.lobby.botDifficulty,'adaptive');
  assert.equal((await changeRules(host,{...proposed,scoreLimit:12})).status,409);
  assert.equal((await peer.get(route)).data.lobby.botDifficulty,'adaptive');
  assert.equal(locked.data.lobby.players.length,2,'bots are not human lobby members');
  assert.equal((await host.put('/api/admin/settings',{'activities.relayLobbyBots':false})).status,200);
  assert.equal((await host.post(route,{action:'start',lobbyId})).status,403);
  assert.equal((await host.put('/api/admin/settings',{'activities.relayLobbyBots':true})).status,200);
  const started=await host.post(route,{action:'start',lobbyId});
  assert.equal(started.status,200,JSON.stringify(started.data));
  const matchId=started.data.matchId;
  assert.ok(matchId);
  const auth=await host.post('/api/auth/ws/ticket',{});
  assert.equal(auth.status,200);
  const ws=new WebSocket('ws://127.0.0.1:'+instance.port+'/?ticket='+encodeURIComponent(auth.data.ticket));
  const frames=[];
  ws.on('message',raw=>{
    const f=JSON.parse(raw.toString());
    if(f.type==='relay:state'&&f.matchId===matchId)frames.push(f);
  });
  try{
    await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
    ws.send(JSON.stringify({type:'relay:watch',channelId,matchId}));
    const first=await waitFor(frames,f=>f.snapshot.players.length===10);
    const bots=first.snapshot.players.filter(p=>p.bot===true);
    assert.equal(bots.length,8);
    assert.equal(first.snapshot.players.filter(p=>p.team===0).length,5);
    assert.equal(first.snapshot.players.filter(p=>p.team===1).length,5);
    assert.equal(first.snapshot.projectileVersion,1);
    assert.ok(first.snapshot.endsAt-first.serverTime<=60_000);
    const starts=new Map(bots.map(p=>[p.id,p]));
    await waitFor(frames,f=>f.snapshot.players.filter(p=>{
      const s=starts.get(p.id);
      return s&&Math.hypot(p.x-s.x,p.y-s.y)>8;
    }).length===8);
  }finally{ws.close();}
});
