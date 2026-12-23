'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRestartController, supervisorPolicy, CONFIRMATION, RESTART_EXIT } = require('../../src/services/runtime-restart');
const reason = code => e => e.code === code;
test('requires explicit deployment opt-in and known supervisor marker', () => {
  assert.equal(supervisorPolicy({PM2_HOME:'/tmp/test',NODE_APP_INSTANCE:'0'}),null);
  assert.equal(supervisorPolicy({TRYCORD_SELF_RESTART:'pm2', NODE_APP_INSTANCE:'0'}),null);
  assert.equal(supervisorPolicy({TRYCORD_SELF_RESTART:'pm2',PM2_HOME:'/tmp/test',NODE_APP_INSTANCE:'0'}),'pm2');
  assert.equal(supervisorPolicy({TRYCORD_SELF_RESTART:'systemd',INVOCATION_ID:'abc'}),null);
  assert.equal(supervisorPolicy({TRYCORD_SELF_RESTART:'systemd',INVOCATION_ID:'a'.repeat(32)}),'systemd');
  assert.equal(RESTART_EXIT,75);
});
test('imported boot is disabled, without any audit or scheduled callback',async()=>{
  const c=createRestartController(); assert.equal(c.status().available,false);
  await assert.rejects(c.request(CONFIRMATION,null,()=>assert.fail()),reason('FEATURE_DISABLED'));
});
test('explicit confirmation, per-boot challenge and daemon-draining guard',async()=>{
  const c=createRestartController({supervisor:'pm2',restart:()=>assert.fail(),isDraining:()=>true});
  await assert.rejects(c.request('yes',c.status().nonce,()=>assert.fail()),reason('VALIDATION_ERROR'));
  await assert.rejects(c.request(CONFIRMATION,'old',()=>assert.fail()),reason('CONFLICT'));
  await assert.rejects(c.request(CONFIRMATION,c.status().nonce,()=>assert.fail()),reason('CONFLICT'));
});
test('concurrent requests reserve exactly once, audit first, delay then invoke once',async()=>{
  let resume; let scheduled; let count=0;
  const c=createRestartController({supervisor:'pm2',restart:()=>count++,schedule:(cb,ms)=>{assert.equal(ms,750); scheduled=cb;}});
  const nonce=c.status().nonce;
  const a=c.request(CONFIRMATION,nonce,()=>new Promise(r=>resume=r));
  await new Promise(setImmediate);
  assert.equal(c.status().pending,true);
  await assert.rejects(c.request(CONFIRMATION,nonce,()=>assert.fail()),reason('CONFLICT'));
  assert.equal(scheduled,undefined);resume();await a;assert.equal(count,0);scheduled();assert.equal(count,1);
  const next=createRestartController({supervisor:'pm2',restart:()=>assert.fail()});
  await assert.rejects(next.request(CONFIRMATION,nonce,()=>assert.fail()),reason('CONFLICT'));
});
test('audit failure schedules nothing and releases reservation',async()=>{
  const c=createRestartController({supervisor:'pm2',restart:()=>assert.fail(),schedule:()=>assert.fail()});
  await assert.rejects(c.request(CONFIRMATION,c.status().nonce,()=>Promise.reject(Error('db'))),reason('CONFLICT'));
  assert.equal(c.status().pending,false);
});
test('dashboard enable is separate from supervisor capability; final verification prevents unsafe exit', async () => {
  let allowed = false, verified = true, scheduled, exits=0;
  const c = createRestartController({inspect: async()=>({supervisor:verified?'pm2':null,reason:verified?null:'lost'}),enabled:()=>allowed,restart:()=>exits++,schedule:cb=>scheduled=cb});
  const initial=await c.refresh(); assert.equal(initial.supported,true);assert.equal(initial.available,false);
  allowed=true;const enabled=await c.refresh();assert.equal(enabled.available,true);
  await c.request(CONFIRMATION,enabled.nonce,async()=>{});
  verified=false;scheduled();await new Promise(setImmediate);assert.equal(exits,0);assert.equal(c.status().pending,false);
});
