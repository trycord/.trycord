'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const WebSocket=require('ws');
const {startInstance,registerUser}=require('../helpers/instance');

async function awaitFrame(frames,predicate){
  const expires=Date.now()+4000;
  while(Date.now()<expires){
    const value=frames.find(predicate);
    if(value)return value;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.fail('Timed out waiting for a Relay state frame.');
}

test('the actual lobby and gateway send an in-flight bolt before the authoritative cover impact',async t=>{
  const instance=await startInstance({env:{
    ADMIN_USERNAMES:'fixture_bolts',VOICE_VIDEO_ENABLED:'on',VOICE_VIDEO_PROVIDER:'mesh',TRYCORD_TURN_PORT:'14061',
  }});
  t.after(()=>instance.stop());
  const admin=await registerUser(instance,'fixture_bolts');
  const opponent=await registerUser(instance,'fixture_bolts_peer');
  assert.equal((await admin.put('/api/admin/settings',{'activities.relayVersus':true,'activities.relayPhysics':'lightweight','activities.relayLoadoutStats':true})).status,200);
  const community=await admin.post('/api/servers',{name:'Bolt verification'});
  assert.ok((await opponent.post('/api/servers/join/'+community.data.joinCode,{})).status<300);
  const channel=await admin.post('/api/servers/'+community.data.serverId+'/channels',{name:'Pulse range',type:'voice'});
  const channelId=channel.data.id, route='/api/voice/channels/'+channelId+'/relay';
  const lobby=await admin.post(route,{action:'create',teamSize:1,mapId:'ember-yard'});
  assert.equal(lobby.status,200);
  const lobbyId=lobby.data.lobby.id;
  assert.equal((await opponent.post(route,{action:'join',lobbyId})).status,200);
  assert.equal((await admin.post(route,{action:'lock',lobbyId})).status,200);
  const started=await admin.post(route,{action:'start',lobbyId});
  assert.equal(started.status,200,JSON.stringify(started.data));
  const matchId=started.data.matchId;
  assert.ok(matchId);
  const auth=await admin.post('/api/auth/ws/ticket',{});
  assert.equal(auth.status,200);
  const ws=new WebSocket('ws://127.0.0.1:'+instance.port+'/?ticket='+encodeURIComponent(auth.data.ticket));
  const frames=[];
  ws.on('message', raw=>{
    const f=JSON.parse(raw.toString());
    if(f.type==='relay:state'&&f.matchId===matchId)frames.push(f);
  });
  try {
    await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
    ws.send(JSON.stringify({type:'relay:watch',channelId,matchId}));
    const first=await awaitFrame(frames,f=>f.snapshot.projectileVersion===1);
    assert.ok(!first.snapshot.bolts);
    assert.equal(first.snapshot.equipmentVersion,2);
    ws.send(JSON.stringify({type:'relay:input',channelId,matchId,seq:0,x:0,y:0,yaw:Math.PI,tag:true,range:100_000}));
    const launch=await awaitFrame(frames,f=>f.snapshot.bolts?.length);
    assert.deepEqual(launch.snapshot.scores,[0,0]);
    const pellet=launch.snapshot.bolts[0];
    assert.equal(pellet.x,22);
    assert.deepEqual(pellet.origin,{x:22,y:225,z:53});
    assert.equal(pellet.remaining,75);
    assert.ok(pellet.vx < -450);
    const landed=await awaitFrame(frames,f=>f.snapshot.boltImpacts?.some(event=>event.id===pellet.id));
    assert.ok(landed.tick>launch.tick);
    assert.ok(!landed.snapshot.bolts);
    assert.equal(landed.snapshot.boltImpacts[0].kind,'cover');
    assert.equal(landed.snapshot.boltImpacts[0].x,pellet.radius);
    assert.deepEqual(landed.snapshot.scores,[0,0]);
    const ready=await awaitFrame(frames,f=>f.tick>landed.tick&&f.recharge.remainingMs===0);
    ws.send(JSON.stringify({type:'relay:input',channelId,matchId,seq:1,x:0,y:0,yaw:Math.PI,tag:true,tagger:'ion-pistol'}));
    const modern=await awaitFrame(frames,f=>f.tick>ready.tick&&f.inputAck===1&&f.snapshot.bolts?.length);
    assert.ok(Math.abs(Math.hypot(modern.snapshot.bolts[0].vx,modern.snapshot.bolts[0].vy,modern.snapshot.bolts[0].vz)-415)<.02);
    assert.equal(modern.snapshot.bolts[0].remaining,82);
    assert.equal(modern.recharge.cycleMs,600);
    assert.equal(modern.snapshot.equipmentVersion,2);
  } finally {ws.close();}
});
