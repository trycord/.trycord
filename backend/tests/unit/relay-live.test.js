const test=require('node:test');
const assert=require('node:assert/strict');
const live=require('../../src/services/voice/relay-live');
const socket=()=>({readyState:1,bufferedAmount:0,frames:[],send(message){this.frames.push(JSON.parse(message));}});
test('match frames are private, delayed watches cannot survive leaving, and backpressure drops snapshots', async t=>{
  const channel='voice';
  t.after(()=>live.stopAll());
  let resume;
  const canWatch=id=>id==='a'?new Promise(resolve=>{resume=resolve;}):Promise.resolve(true);
  const match=live.start(channel,{id:'lobby',players:[{id:'a',team:'ember'},{id:'b',team:'frost'}]},canWatch,()=>true,()=>{});
  const data={channelId:channel,matchId:match};
  const stranger=socket(), abandoned=socket(), peer=socket();
  await live.watch(stranger,'outsider',data);
  assert.deepEqual(stranger.frames,[]);
  const pending=live.watch(abandoned,'a',data);
  live.leaveSocket(abandoned);
  resume(true);await pending;
  assert.deepEqual(abandoned.frames,[]);
  peer.bufferedAmount=100000;
  await live.watch(peer,'b',data);
  assert.deepEqual(peer.frames,[]);
  peer.bufferedAmount=0;await live.watch(peer,'b',data);
  assert.equal(peer.frames[0].type,'relay:state');
  assert.equal(live.input(stranger,'b',{...data,seq:7,x:1,y:0}),undefined);
  assert.equal(live.input(peer,'b',{...data,seq:7,x:1,y:0}),true);
});

test('owned in-match input uses its own bounded lane, stale leave is ignored, and ACK is private', async t=>{
  const channel='ack-room';
  t.after(()=>live.stopAll());
  const match=live.start(channel,{id:'lobby',players:[{id:'a',team:'ember'},{id:'b',team:'frost'}]},async()=>true,()=>true,()=>{});
  const data={channelId:channel,matchId:match};
  const a=socket(),b=socket();
  await live.watch(a,'a',data);await live.watch(b,'b',data);
  const input={...data,type:'relay:input',seq:8,x:1,y:0};
  assert.equal(live.admitFastInput(a,'b',input,Date.now()),null);
  assert.equal(live.admitFastInput(a,'a',{...input,matchId:'old'},Date.now()),null);
  for(let i=0;i<18;i++)assert.equal(live.admitFastInput(a,'a',input,Date.now()),true);
  assert.equal(live.admitFastInput(a,'a',input,Date.now()),false);
  live.leaveSocket(a,{...data,matchId:'old'});
  assert.equal(live.input(a,'a',input),true);
  for(let i=0;i<20&&!a.frames.some(frame=>frame.inputAck===8);i++)await new Promise(r=>setTimeout(r,25));
  assert.ok(a.frames.some(frame=>frame.inputAck===8&&frame.serverTime&&frame.tick>0));
  assert.ok(b.frames.every(frame=>frame.inputAck===undefined));
  live.leaveSocket(a,data);
  assert.equal(live.input(a,'a',{...input,seq:9}),undefined);
});

test('virtual seats cannot be watched and per-instance bot limits are bounded', async t=>{
  t.after(()=>live.stopAll());
  const lobby={id:'reserved',players:[{id:'owner',team:'ember'}]};
  const botIds=[];
  for(const [team,slots] of [['ember',4],['frost',5]])for(let slot=0;slot<slots;slot++){
    const id=team+slot;
    botIds.push(id);lobby.players.push({id,team});
  }
  const opts={botIds};
  assert.ok(live.start('bot-1',lobby,async()=>true,()=>true,()=>{},null,opts));
  const matchId=live.matchId('bot-1');
  assert.ok(live.start('bot-2',lobby,async()=>true,()=>true,()=>{},null,opts));
  assert.equal(live.start('bot-3',lobby,async()=>true,()=>true,()=>{},null,opts),null);
  const agent=socket();
  await live.watch(agent,botIds[0],{channelId:'bot-1',matchId});
  assert.deepEqual(agent.frames,[]);
  const human=socket();
  await live.watch(human,'owner',{channelId:'bot-1',matchId});
  assert.equal(human.frames[0].snapshot.players.filter(p=>p.bot).length,9);
});

test('only the firing seat receives its actual authoritative recharge', async t=>{
  const channel='recharge-room';
  t.after(()=>live.stopAll());
  const lobby={id:'lobby',players:[{id:'a',team:'ember'},{id:'b',team:'frost'}]};
  const matchId=live.start(channel,lobby,async()=>true,()=>true,()=>{},null,{loadoutStats:true});
  const data={channelId:channel,matchId},a=socket(),b=socket();
  await live.watch(a,'a',data);await live.watch(b,'b',data);
  assert.deepEqual(a.frames[0].recharge,{remainingMs:0,cycleMs:0});
  assert.equal(a.frames[0].integrity,100);
  assert.ok(a.frames[0].snapshot.players.every(player=>!('integrity' in player)));
  assert.equal(live.input(a,'a',{...data,seq:1,x:0,y:0,yaw:0,tag:true,tagger:'scout'}),true);
  for(let i=0;i<80&&(!a.frames.some(f=>f.recharge?.remainingMs>0) || a.frames.at(-1)?.recharge?.remainingMs!==0);i++){
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  const fired=a.frames.find(f=>f.recharge?.remainingMs>0);
  assert.ok(fired);
  const {cycleMs}=require('../../src/services/voice/relay-loadouts.json').scout;
  assert.equal(fired.recharge.cycleMs,cycleMs);
  assert.ok(fired.recharge.remainingMs<=cycleMs);
  assert.equal(a.frames.at(-1).recharge.remainingMs,0);
  assert.ok(b.frames.every(f=>f.recharge.remainingMs===0));
  assert.ok(b.frames.every(f=>f.snapshot.players.every(p=>!('recharge' in p)&&!('nextTagAt' in p))));
});
