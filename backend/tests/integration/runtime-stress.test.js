'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

test('real admin-only test, actual work, emergency stop, health canary and cooldown', async t => {
  const instance = await startInstance({ jobs:false, client:false, publicSite:false, env:{ADMIN_USERNAMES:'owner'} });
  t.after(() => instance.stop());
  const owner = await registerUser(instance,'owner'), member = await registerUser(instance,'member');
  const path = '/api/admin/diagnostics/stress-test';
  const anonymous = apiClient(instance.baseUrl);
  assert.equal((await anonymous.get(path)).status,401);
  assert.equal((await member.get(path)).status,403);
  assert.equal((await member.post(path,{})).status,403);
  assert.equal((await member.post(path+'/stop',{})).status,403);
  const status = (await owner.get(path)).data;
  assert.equal(typeof status.available,'boolean');
  if (!status.available) { t.skip('Insufficient test host capacity: '+status.reason); return; }
  const timeHealth = async () => { const before = performance.now(); assert.equal((await anonymous.get('/api/health')).status,200); return Math.round((performance.now()-before)*100)/100; };
  const community = await owner.post('/api/servers', {name:'Stress fixture canary'});
  assert.equal(community.status,200);
  const channel = await owner.post('/api/servers/'+community.data.serverId+'/channels',{name:'canary',type:'text'});
  assert.equal(channel.status,200,JSON.stringify(channel.data));
  const chatPath='/api/channels/'+channel.data.id+'/messages';
  async function timeChat(label) {
    const start=performance.now();
    const sent=await owner.post(chatPath,{content:label});
    assert.equal(sent.status,200,JSON.stringify(sent.data));
    const duration=Math.round((performance.now()-start)*100)/100;
    const history=await owner.get(chatPath+'?limit=50');
    assert.equal(history.status,200);
    assert.ok(history.data.some(m=>m.content===label),'canary message persisted');
    return duration;
  }
  const baseline = [], chatBaseline=[];
  for (let i=0;i<5;i++) { baseline.push(await timeHealth()); chatBaseline.push(await timeChat('before-'+i)); }
  const body = { confirmation:'start local stress test',nonce:status.nonce,durationSeconds:5,threads:1,dutyPercent:25 };
  assert.equal((await owner.post(path,{...body,durationSeconds:600})).status,400);
  const started = await owner.post(path,body);
  assert.equal(started.status,202);
  assert.equal(started.data.run.state,'running');
  assert.equal((await owner.post(path,body)).status,409);
  const loaded = [], chatLoaded=[];
  for (let i=0;i<5;i++) { await wait(250); loaded.push(await timeHealth()); chatLoaded.push(await timeChat('during-'+i)); }
  const measured = (await owner.get(path)).data;
  assert.ok(measured.run.operations>0);
  assert.ok(measured.run.samples.length>0);
  assert.equal((await owner.post(path+'/stop',{id:'wrong'})).status,409);
  const stop = await owner.post(path+'/stop',{id:started.data.run.id});
  assert.equal(stop.status,200);
  assert.ok(['stopping','stopped'].includes(stop.data.run.state));
  let final;
  for (let i=0;i<20;i++) { final=(await owner.get(path)).data; if (final.run.state==='stopped') break; await wait(50); }
  assert.equal(final.run.state,'stopped');
  assert.ok(final.run.elapsedMs<5000);
  assert.ok(final.cooldownMs>0);
  const recovery=[], chatRecovery=[];for(let i=0;i<5;i++){recovery.push(await timeHealth());chatRecovery.push(await timeChat('after-'+i));}
  console.log('fixture chat persisted baseline/load/recovery (ms)',{chatBaseline,chatLoaded,chatRecovery});
  console.log('fixture canary baseline/load/recovery (ms)',{baseline,loaded,recovery,operations:final.run.operations,elapsedMs:final.run.elapsedMs});
});
