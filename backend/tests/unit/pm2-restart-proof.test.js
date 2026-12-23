'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {eligible,verifyPm2}=require('../../src/services/pm2-restart-proof');
const pid=10,id=2,script='/srv/trycord/backend/src/server.js',home='/tmp/pm2fixture',wrapper='/tmp/pm2/lib/ProcessContainerFork.js';
const row={pid,pm2_env:{pm_id:id,pm_exec_path:script,exec_mode:'fork_mode',status:'online',autorestart:true,stop_exit_codes:[],pm_uptime:Date.now()-4000,unstable_restarts:0}};
test('PM2 record must be online, exact process, auto restart enabled, stable and exit 75 permitted',()=>{
  assert.equal(eligible(row,pid,id,script),true);
  for(const patch of [{status:'stopped'},{pm_id:4},{pm_exec_path:'/other'},{autorestart:false},{stop_exit_codes:[75]},{stop_exit_codes:'75'},{unstable_restarts:16},{pm_uptime:Date.now()}]){
    assert.equal(eligible({...row,pm2_env:{...row.pm2_env,...patch}},pid,id,script),false);
  }
  assert.equal(eligible({...row,pid:11},pid,id,script),false);
});
test('requires own daemon parent, IPC, owned socket and exact process record',async()=>{
  const io={realpathSync:s=>s,readFileSync:p=>p.endsWith('pm2.pid')?'9':'PM2 v7.1.4: God Daemon ('+home+')\0',statSync:()=>({uid:1000,isSocket:()=>true})};
  const proc={platform:'linux',connected:true,ppid:9,pid,argv:['node',wrapper],getuid:()=>1000};
  const env={PM2_HOME:home,pm_id:String(id),pm_exec_path:script};
  const query=async (p,w,i,k)=>{assert.deepEqual([p,w,i,k],[home+'/rpc.sock',wrapper,id,pid]);return row;};
  assert.equal(await verifyPm2(script,{io,proc,env,query}),true);
  assert.equal(await verifyPm2(script,{io,proc:{...proc,ppid:8},env,query:()=>assert.fail()}),false);
  assert.equal(await verifyPm2(script,{io,proc:{...proc,connected:false},env,query:()=>assert.fail()}),false);
  assert.equal(await verifyPm2(script,{io,proc,env,query:async()=>null}),false);
});
