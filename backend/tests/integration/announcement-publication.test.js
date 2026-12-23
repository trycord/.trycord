'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startInstance, apiClient, registerUser } = require('../helpers/instance');

test('existing and new notices are private by default; only explicit publication exposes exact live copy', async t=>{
  // Opt-in reproduction only against a fresh loopback fixture database. Never
  // inherit the operator's DB environment, even when running this test on a Pi.
  const mysqlPort=process.env.ANNOUNCEMENT_MYSQL_FIXTURE_PORT;
  const mysql=mysqlPort && /^[0-9]+$/.test(mysqlPort) ? {
    DB_CLIENT:'mysql',DB_HOST:'127.0.0.1',DB_PORT:mysqlPort,DB_USER:'announcement_fixture',
    DB_PASSWORD:'fixture-only-local',DB_NAME:'announcement_fixture',DB_SSL:'false',
  } : {};
  const instance=await startInstance({jobs:false,client:false,publicSite:false,env:{ADMIN_USERNAMES:'owner',...mysql}});
  t.after(()=>instance.stop());
  const owner=await registerUser(instance,'owner'),member=await registerUser(instance,'member'),anon=apiClient(instance.baseUrl);
  const api='/api/announcements';
  assert.equal((await anon.get(api)).status,401);
  assert.equal((await member.get(api+'/all')).status,403);
  assert.equal((await member.post(api,{body:'escape',showOnHomepage:true})).status,403);
  assert.deepEqual((await owner.get(api+'/capabilities')).data,{showOnHomepage:true});

  const privateNotice=(await owner.post(api,{body:'Members only'})).data;
  assert.equal(privateNotice.showOnHomepage,false);
  // Simulate a schema-21 database installed before the new additive table.
  // Normal baseline reconciliation recreates it without touching the old row
  // or migration ledger; every existing notice defaults to private.
  await instance.db.exec('DROP TABLE announcement_publications');
  await require('../../src/db/schema').applySchema(instance.db);
  assert.equal((await instance.db.get('SELECT MAX(version) AS version FROM schema_migrations')).version,21);
  assert.equal((await owner.get(api+'/all')).data.find(row=>row.id===privateNotice.id).showOnHomepage,false);
  assert.deepEqual((await anon.get(api+'/public')).data,[]);
  const publicNotice=(await owner.post(api,{body:'Public <img src=x onerror=alert(1)>',level:'warning',linkHref:'/status',linkLabel:'Status',showOnHomepage:true})).data;
  assert.equal(publicNotice.showOnHomepage,true);
  assert.deepEqual((await member.get(api)).data.map(row=>row.body).sort(),[privateNotice.body,publicNotice.body].sort());
  const visible=(await anon.get(api+'/public')).data;
  assert.deepEqual(visible,[{id:publicNotice.id,body:publicNotice.body,level:'warning',linkLabel:'Status',linkHref:'/status',expiresAt:null}]);
  assert.equal((await member.patch(api+'/'+privateNotice.id,{showOnHomepage:true})).status,403);
  assert.equal((await owner.post(api,{body:'unsafe',linkHref:'/\\evil.test',showOnHomepage:true})).status,400);
  assert.equal((await owner.post(api,{body:'unsafe',linkHref:'//evil.test',showOnHomepage:true})).status,400);
  assert.equal((await owner.post(api,{body:'bad expiry',expiresAt:'tomorrow-ish',showOnHomepage:true})).status,400);
  assert.equal((await owner.post(api,{body:'bad optin',showOnHomepage:'false'})).status,400);
  assert.equal((await owner.post(api,{body:'expired',expiresAt:'2020-01-01T00:00:00Z',showOnHomepage:true})).status,201);
  assert.equal((await anon.get(api+'/public')).data.length,1);

  const id=publicNotice.id;
  assert.equal((await owner.patch(api+'/'+id,{active:false})).status,200);
  assert.deepEqual((await anon.get(api+'/public')).data,[]);
  assert.equal((await owner.patch(api+'/'+id,{active:true})).status,200);
  assert.equal((await anon.get(api+'/public')).data.length,1);
  // A legacy writer changes the body behind the new route. Authorization was
  // for specific published text, not whatever that row might contain later.
  await instance.db.run('UPDATE announcements SET body = ? WHERE id = ?',['private rollback edit',id]);
  assert.deepEqual((await anon.get(api+'/public')).data,[]);
  assert.equal((await owner.patch(api+'/'+id,{showOnHomepage:true})).data.showOnHomepage,true);
  assert.equal((await anon.get(api+'/public')).data[0].body,'private rollback edit');
  assert.equal((await owner.patch(api+'/'+id,{body:'legacy editor'})).data.showOnHomepage,false);
  assert.deepEqual((await anon.get(api+'/public')).data,[]);
  assert.equal((await owner.patch(api+'/'+id,{body:'Updated public',showOnHomepage:true})).data.showOnHomepage,true);
  assert.equal((await anon.get(api+'/public')).data[0].body,'Updated public');
  assert.equal((await owner.delete(api+'/'+id)).status,200);
  assert.deepEqual((await anon.get(api+'/public')).data,[]);
});
