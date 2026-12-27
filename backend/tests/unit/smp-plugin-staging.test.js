'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {inspect,createPluginStaging}=require('../../src/services/smp-plugin-staging');
const {createServiceTokens}=require('../../src/services/smp-service-tokens');
const {jar,zip}=require('../helpers/plugin-jar');
test('JAR metadata inspection requires Paper descriptor and classes, rejects invalid archives and unsafe paths',async()=>{
 const data=await inspect(jar());assert.equal(data.name,'Fixture');assert.equal(data.version,'1.0');assert.match(data.sha256,/^[a-f0-9]{64}$/);
 for(const bytes of [Buffer.from('bad'),zip({'readme.txt':'hello'}),zip({'../escape':'bad','plugin.yml':'name: Fixture\nmain: example.Plugin','example/Plugin.class':'x'})])await assert.rejects(async()=>inspect(bytes),{code:'VALIDATION_ERROR'});
});
test('plugin stage and stopped-server installation verify digest, explicit replace, backup and path scope',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'smp-stage-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(path.join(root,'plugins'));
 const service=createPluginStaging(),verify=async()=>{};
 await assert.rejects(service.stage(root,'../bad.jar',jar(),'actor'),{code:'VALIDATION_ERROR'});
 const first=await service.stage(root,'fixture.jar',jar(),'actor');
 assert.equal(service.list().length,1);assert.equal(JSON.stringify(service.list()).includes(root),false);
 await assert.rejects(service.install(root,{id:first.id,sha256:'f'.repeat(64),confirmation:'install-plugin'},verify),{code:'NOT_FOUND'});
 await assert.rejects(service.install(root,{id:first.id,sha256:first.sha256,confirmation:'install-plugin'},async()=>{throw {code:'CONFLICT',message:'running'};}),{code:'CONFLICT'});
 assert.equal((await service.install(root,{id:first.id,sha256:first.sha256,confirmation:'install-plugin'},verify)).installed,true);
 assert.deepEqual(await fs.readFile(path.join(root,'plugins/fixture.jar')),jar());
 const second=await service.stage(root,'fixture.jar',jar('2.0'),'actor');
 await assert.rejects(service.install(root,{id:second.id,sha256:second.sha256,confirmation:'install-plugin'},verify),{code:'CONFLICT'});
 const replaced=await service.install(root,{id:second.id,sha256:second.sha256,confirmation:'install-plugin',replace:true},verify);
 assert.equal(replaced.backupCreated,true);assert.deepEqual(await fs.readFile(path.join(root,'plugins/fixture.jar')),jar('2.0'));
 assert.deepEqual(await fs.readFile(path.join(root,'.trycord-plugin-backup',second.id+'-fixture.jar')),jar());
});
test('service credentials are scope-bound, never listed with secret or actor, and can expire/revoke',()=>{
 let time=0;const tokens=createServiceTokens({clock:()=>time});
 const a=tokens.issue({label:'deploy',scopes:['read','stage'],minutes:5,confirmation:'issue-service-token'},'owner');
 assert.match(a.token,/^smp_/);assert.equal(tokens.authenticate(a.token,'stage').actor,'owner');assert.throws(()=>tokens.authenticate(a.token,'install'),{code:'PERMISSION_DENIED'});
 assert.equal(JSON.stringify(tokens.list()).includes(a.token),false);assert.equal(JSON.stringify(tokens.list()).includes('owner'),false);
 time=300000;assert.throws(()=>tokens.authenticate(a.token,'read'),{code:'AUTH_REQUIRED'});
 const b=tokens.issue({label:'deploy',scopes:['read'],minutes:5,confirmation:'issue-service-token'},'owner');tokens.revoke(b.id);assert.throws(()=>tokens.authenticate(b.token,'read'),{code:'AUTH_REQUIRED'});
 assert.throws(()=>tokens.issue({label:'bad',scopes:['admin'],minutes:5,confirmation:'issue-service-token'},'owner'),{code:'VALIDATION_ERROR'});
});
