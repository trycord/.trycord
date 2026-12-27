'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMonitor,cpuPercent,meminfo,network,netDelta}=require('../../src/services/system-monitor');
const {createSmpController,validateCommand,redact}=require('../../src/services/smp-control');
test('host metric calculators handle absent and reset counters',()=>{assert.deepEqual(cpuPercent(null,[[10,2]]),[null]);assert.deepEqual(cpuPercent([[10,2]],[[20,7]]),[50]);assert.deepEqual(cpuPercent([[10,2]],[[1,0]]),[null]);const m=meminfo('MemTotal: 100 kB\nMemAvailable: 70 kB\nSwapTotal: 10 kB\nSwapFree: 3 kB');assert.equal(m.usedBytes,30720);assert.equal(m.swapUsedBytes,7168);assert.equal(meminfo(null).swapTotalBytes,null);assert.deepEqual(network(null),{});assert.equal(netDelta({eth0:{rxBytes:12,txBytes:6}},{eth0:{rxBytes:11,txBytes:9}},1000)[0].rxBytesPerSec,null);});
test('monitor caches shared reads and gracefully presents absent sensors',async()=>{let clock=0,reads=0;const m=createMonitor({clock:()=>clock,wall:()=>0,cpus:()=>[{times:{user:clock,idle:clock}}],readFile:async()=>{reads++;return null;},sensorRead:async()=>({temperatures:[],fans:[]}),diskRead:async()=>[],processRead:async()=>[]});const [a,b]=await Promise.all([m.snapshot(),m.snapshot()]);assert.equal(a,b);assert.equal(reads,2);assert.equal(a.cpu.percent,null);assert.deepEqual(a.fans,[]);clock=4000;assert.equal((await m.snapshot()).cpu.percent,50);assert.equal(reads,4);});
function fixture(overrides={}){const calls=[],audits=[],state={name:'trycord-smp',pm_id:5,pid:100,monit:{cpu:1,memory:500},pm2_env:{status:'online',exec_mode:'fork_mode',pm_cwd:'/home/mc',pm_exec_path:'/usr/bin/java',args:['-Xmx4G','-jar','paper.jar','--nogui'],kill_timeout:60000,SECRET:'TOP-SECRET'}};const c=createSmpController({uid:1000,env:{TRYCORD_SMP_ENABLED:'true',TRYCORD_SMP_DIRECTORY:'/home/mc',TRYCORD_SMP_PM2_HOME:'/home/.pm2',TRYCORD_SMP_PM2_BINARY:'/pm2/bin/pm2'},realpath:async p=>p,stat:async p=>p.endsWith('rpc.sock')?{isSocket:()=>true,uid:1000}:{isFile:()=>true,mode:0o755},readFile:async()=>'{"name":"pm2"}',commandRunner:async(bin,args)=>{calls.push([bin,args]);if(args[0]==='jlist')return {stdout:JSON.stringify([state])};return {stdout:''};},tail:async()=>['server started'],...overrides});return {c,calls,audits,state,audit:async d=>audits.push(d)};}
test('disabled, root, socket ownership, nonlocal and wrong services cannot control',async()=>{for(const options of [{env:{}},{uid:0},{stat:async()=>({isSocket:()=>true,uid:1001})}]){const {c,calls,audit}=fixture(options);assert.equal((await c.status()).available,false);await assert.rejects(c.act({action:'restart',confirmation:'restart'},audit),{code:'FEATURE_DISABLED'});assert.equal(calls.length,0);}const {c,state,audit,calls}=fixture();state.pm2_env.pm_cwd='/another';assert.equal((await c.status()).available,false);await assert.rejects(c.act({action:'restart',confirmation:'restart'},audit),{code:'FEATURE_DISABLED'});assert.ok(calls.every(([,args])=>args[0]==='jlist'));});
test('status redacts PM2 environment and operations use only fixed verified numeric id',async()=>{const {c,state,calls,audit,audits}=fixture();assert.equal((await c.status()).available,true);assert.doesNotMatch(JSON.stringify(await c.status()),/SECRET/);await c.act({action:'restart',confirmation:'restart'},audit);assert.deepEqual(calls.at(-1),['/pm2/bin/pm2',['restart','5']]);assert.deepEqual(audits,[{action:'restart',command:undefined}]);state.pm2_env.status='stopped';await c.act({action:'start',confirmation:'start'},audit);assert.deepEqual(calls.at(-1),['/pm2/bin/pm2',['start','5']]);});
test('explicit confirmation, unknown action, unsafe timeout and audit failures fail closed',async()=>{const {c,state,audit,calls}=fixture();await assert.rejects(c.act({action:'restart'},audit),{code:'VALIDATION_ERROR'});await assert.rejects(c.act({action:'delete',confirmation:'delete'},audit),{code:'VALIDATION_ERROR'});state.pm2_env.kill_timeout=1600;await assert.rejects(c.act({action:'stop',confirmation:'stop'},audit),{code:'FEATURE_DISABLED'});state.pm2_env.kill_timeout=60000;await assert.rejects(c.act({action:'restart',confirmation:'restart'},async()=>{throw Error('audit');}),{code:'CONFLICT'});assert.ok(calls.every(([,args])=>args[0]==='jlist'));});
test('console allows one Minecraft command only, with shell verbs and multiline denied',async()=>{assert.equal(validateCommand('/op LanxWasTaken').verb,'op');for(const cmd of ['sh -c bad','list\nstop','execute run stop','say '+ 'x'.repeat(250),'stop'])assert.throws(()=>validateCommand(cmd),e=>e.code==='VALIDATION_ERROR');const {c,calls,audit,audits}=fixture();await c.act({action:'console',confirmation:'console',command:'list'},audit);assert.deepEqual(calls.at(-1)[1].slice(-3),['/pm2','5','list']);assert.deepEqual(audits,[{action:'console',command:'list'}]);assert.equal(redact('connect token abc'),'[sensitive log line omitted]');assert.doesNotMatch(redact('abc abcdef0123456789abcdef0123456789def'),/abcdef0123456789/);});
test('safe executable diagnostics distinguish absent, non-file, writable and missing opt-in configuration',async()=>{
  const {c}=fixture({env:{TRYCORD_SMP_ENABLED:'true'}});assert.match((await c.status()).reason,/TRYCORD_SMP_DIRECTORY/);
  const absent=fixture({realpath:async p=>{if(p.endsWith('/pm2')){const e=Error('private path');e.code='ENOENT';throw e;}return p;}});assert.match((await absent.c.status()).reason,/not found/);assert.doesNotMatch((await absent.c.status()).reason,/private path/);
  const nonfile=fixture({stat:async p=>p.endsWith('rpc.sock')?{isSocket:()=>true,uid:1000}:{isFile:()=>false,mode:0o755}});assert.match((await nonfile.c.status()).reason,/not a regular file/);
  const writable=fixture({stat:async p=>p.endsWith('rpc.sock')?{isSocket:()=>true,uid:1000}:{isFile:()=>true,mode:0o775}});assert.match((await writable.c.status()).reason,/group or world write/);await assert.rejects(writable.c.act({action:'restart',confirmation:'restart'},writable.audit),{code:'FEATURE_DISABLED'});assert.equal(writable.calls.length,0);
});
test('log sanitizer removes login IPv4, IPv6, mapped IPv4, scope and ports while preserving time and game messages',()=>{
  const lines=[
    '[12:34:56 INFO]: Player[/192.0.2.1:25565] logged in with entity id 31',
    '[12:34:56 INFO]: Player[/[2001:db8::1]:25565] logged in with entity id 31',
    '[12:34:56 INFO]: Player[/[::ffff:192.0.2.1]:25565] logged in with entity id 31',
    '[12:34:56 INFO]: Player[/fe80::abcd%eth0] logged in with entity id 31',
    '[12:34:56 INFO]: Player[/2001:db8::1:25565] logged in with entity id 31',
  ];
  for(const line of lines){const safe=redact(line);assert.match(safe,/\[12:34:56 INFO\]: Player/);assert.match(safe,/\[IP address\]/);assert.doesNotMatch(safe,/192\.0\.2\.1|2001:db8|fe80::abcd|25565|eth0/);assert.match(safe,/logged in with entity id 31/);}
  assert.equal(redact('[12:34:56 INFO]: Player joined the game'),'[12:34:56 INFO]: Player joined the game');
});
test('management writes require stopped service, zero PID, confirmation, and audit',async t=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'smp-control-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.writeFile(path.join(root,'server.properties'),'max-players=10\n');
 const {c,state,audit,audits}=fixture({env:{TRYCORD_SMP_ENABLED:'true',TRYCORD_SMP_DIRECTORY:root,TRYCORD_SMP_PM2_HOME:'/home/.pm2',TRYCORD_SMP_PM2_BINARY:'/pm2/bin/pm2'}});
 state.pm2_env.pm_cwd=root;const data=await c.readManagement('properties');const body={confirmation:'save-properties',version:data.version,changes:{'max-players':'20'}};
 await assert.rejects(c.manage('properties',body,audit),{code:'CONFLICT'});
 state.pm2_env.status='stopped';await assert.rejects(c.manage('properties',body,audit),{code:'CONFLICT'});
 state.pid=0;await assert.rejects(c.manage('properties',{...body,confirmation:''},audit),{code:'VALIDATION_ERROR'});
 await assert.rejects(c.manage('properties',body,async()=>{throw Error('audit');}),{code:'CONFLICT'});
 assert.equal((await c.manage('properties',body,audit)).changed,true);
 assert.deepEqual(audits,[{action:'save-properties',file:'server.properties'}]);
 assert.equal(await fs.readFile(path.join(root,'server.properties'),'utf8'),'max-players=20\n');
});
