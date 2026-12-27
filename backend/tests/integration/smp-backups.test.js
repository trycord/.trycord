'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {startInstance,apiClient,registerUser}=require('../helpers/instance');
test('real backup HTTP routes require admin, stopped server, explicit creation/deletion, and return a bounded archive',async t=>{
 const instance=await startInstance({jobs:false,client:false,publicSite:false,env:{ADMIN_USERNAMES:'owner',RATE_LIMIT_MAX:'60'}});t.after(()=>instance.stop());
 const owner=await registerUser(instance,'owner'),member=await registerUser(instance,'ordinary'),anonymous=apiClient(instance.baseUrl),base='/api/admin/smp-backups';
 for(const who of [anonymous,member])assert.equal((await who.get(base)).status,who===anonymous?401:403);
 const dir=path.join(instance.dir,'smp');await fs.mkdir(path.join(dir,'world'),{recursive:true});await fs.writeFile(path.join(dir,'server.properties'),'level-name=world\n');await fs.writeFile(path.join(dir,'world','level.dat'),'world data');
 const state={name:'trycord-smp',pm_id:5,pid:100,monit:{},pm2_env:{status:'online',exec_mode:'fork_mode',pm_cwd:dir,pm_exec_path:'/usr/bin/java',args:['-jar','paper.jar'],kill_timeout:60000}};
 const env={TRYCORD_SMP_ENABLED:'true',TRYCORD_SMP_DIRECTORY:dir,TRYCORD_SMP_PM2_HOME:'/home/.pm2',TRYCORD_SMP_PM2_BINARY:'/pm2/bin/pm2'};
 instance.app.locals.smpController=require('../../src/services/smp-control').createSmpController({uid:1000,env,realpath:async p=>p,stat:async p=>p.endsWith('rpc.sock')?{isSocket:()=>true,uid:1000}:{isFile:()=>true,mode:0o755},commandRunner:async()=>({stdout:JSON.stringify([state])})});
 assert.equal((await owner.post(base,{confirmation:'create-world-backup'})).status,409);
 state.pm2_env.status='stopped';state.pid=0;assert.equal((await owner.post(base,{})).status,400);
 assert.equal((await owner.post(base,{confirmation:'create-world-backup'})).status,202);
 let status;
 for(let i=0;i<20;i++){status=(await owner.get(base)).data;if(status.job?.status!=='running')break;await new Promise(r=>setTimeout(r,25));}
 assert.equal(status.job.status,'complete',JSON.stringify(status));const entry=status.backups[0];assert.ok(entry.id);
 assert.equal((await member.get(base+'/'+entry.id+'/download')).status,403);
 const download=await fetch(instance.baseUrl+base+'/'+entry.id+'/download',{headers:{Authorization:'Bearer '+owner.token}});
 assert.equal(download.status,200);assert.equal(Number(download.headers.get('content-length')),entry.size);assert.match(download.headers.get('content-disposition'),/attachment/);
 assert.equal((await download.arrayBuffer()).byteLength,entry.size);
 assert.equal((await owner.delete(base+'/'+entry.id,{})).status,400);
 assert.equal((await owner.delete(base+'/'+entry.id,{id:entry.id,confirmation:'delete-world-backup'})).status,200);
 assert.deepEqual((await owner.get(base)).data.backups,[]);
});
