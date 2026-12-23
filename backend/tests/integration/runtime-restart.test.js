'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');

test('restart endpoint is platform-admin-only and remains disabled for imported boot despite environment opt-in', async t => {
  const instance = await startInstance({ jobs: false, client: false, publicSite: false, env:{TRYCORD_SELF_RESTART:'pm2',PM2_HOME:'/tmp/fixture',NODE_APP_INSTANCE:'0',ADMIN_USERNAMES:'owner'} });
  t.after(() => instance.stop());
  const owner = await registerUser(instance,'owner');
  const member = await registerUser(instance,'member');
  const endpoint = '/api/admin/diagnostics/restart';
  assert.equal((await apiClient(instance.baseUrl).get(endpoint)).status,401);
  assert.equal((await member.get(endpoint)).status,403);
  assert.equal((await member.put(endpoint+'/policy',{enabled:true})).status,403);
  assert.equal((await owner.put(endpoint+'/policy',{enabled:true})).status,403);
  assert.equal((await member.post(endpoint,{confirmation:'restart backend',nonce:'test'})).status,403);
  const status=await owner.get(endpoint);
  assert.equal(status.status,200);assert.deepEqual(status.data,{available:false,supported:false,enabled:false,pending:false,supervisor:null,reason:null,nonce:null});
  assert.equal((await owner.post(endpoint,{confirmation:'restart backend',nonce:null})).status,403);
  assert.equal((await apiClient(instance.baseUrl).get('/api/health')).status,200);
});
