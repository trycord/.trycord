'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join,resolve}=require('node:path');
const os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const {runtimeCheck,migrationSource}=require('../../scripts/doctor-runtime');
const cli=resolve(__dirname,'../../scripts/doctor-runtime.js');
const migrations=n=>'const MIGRATIONS = [\n'+Array.from({length:n},(_,i)=>'  {\n    version: '+(i+1)+',\n    name: "test",\n  },\n').join('')+'];\n\nconst LATEST_VERSION = MIGRATIONS.reduce((max, m) => Math.max(max, m.version), 0);\n';
async function fixture(t){
  const root=await fs.mkdtemp(join(os.tmpdir(),'trycord-runtime-test-'));
  const current=join(root,'.trycord','backend'),old=join(root,'trycord','.trycord','backend'),home=join(root,'pm2');
  const children=[];
  t.after(async()=>{for(const child of children){if(child.exitCode===null){child.kill();await once(child,'exit');}}await fs.rm(root,{recursive:true,force:true});});
  await fs.mkdir(join(home,'pids'),{recursive:true});
  for(const [dir,ceiling] of [[current,21],[old,18]]){
    await fs.mkdir(join(dir,'src','db'),{recursive:true});
    await fs.writeFile(join(dir,'src','db','migrations.js'),migrations(ceiling)+'\nthrow new Error("DO_NOT_EXECUTE_MIGRATIONS");\n');
    await fs.writeFile(join(dir,'src','server.js'),'console.log("ready");setInterval(()=>{},1000);');
    execFileSync('git',['init','-q',dir]);execFileSync('git',['-C',dir,'add','.']);
    execFileSync('git',['-C',dir,'-c','user.name=Test','-c','user.email=test@localhost','-c','commit.gpgsign=false','commit','-qm','fixture']);
  }
  async function start(dir){
    const c=spawn(process.execPath,[join(dir,'src','server.js'),'secret-test-token'],{cwd:dir,stdio:['ignore','pipe','ignore'],env:{HIDDEN_TEST_SECRET:'secret-test-env'}});
    children.push(c);await once(c.stdout,'data');return c;
  }
  return {current,old,home,start};
}
test('static migration inspection fails closed and never executes source',()=>{
  assert.equal(migrationSource(migrations(21)),21);
  assert.equal(migrationSource(migrations(18)),18);
  assert.equal(migrationSource(migrations(21).replace('version: 21,','version: someExpression,')),null);
  assert.equal(migrationSource(migrations(21).replace('version: 21,','version: 18,')),null);
  assert.equal(migrationSource('const LATEST_VERSION=21'),null);
});
test('a pulled schema 21 checkout does not hide a running schema 18 checkout',async t=>{
  const f=await fixture(t),child=await f.start(f.old);
  const options={expectedBackend:f.current,candidates:[f.old],pm2Home:f.home,pid:child.pid,schemaFloor:21};
  const r=runtimeCheck(options);
  assert.equal(r.result,'active-schema-too-old');
  assert.equal(r.expected.migrationCeiling,21);
  assert.equal(r.processes[0].source.migrationCeiling,18);
  assert.equal(r.processes[0].cwd,f.old);
  assert.equal(r.processes[0].script,join(f.old,'src','server.js'));
  assert.notEqual(r.expected.commit,r.processes[0].source.commit);
  assert.doesNotMatch(JSON.stringify(r),/secret-test|DO_NOT_EXECUTE/);
  const c=spawn(process.execPath,[cli,'--expected-backend',f.current,'--candidate-backend',f.old,'--pm2-home',f.home,'--runtime-pid',String(child.pid),'--schema-floor','21'],{stdio:['ignore','pipe','pipe']});
  let stdout='';c.stdout.on('data',data=>stdout+=data);
  const [code]=await once(c,'exit');assert.equal(code,2);assert.equal(JSON.parse(stdout).result,'active-schema-too-old');
});
test('explicit PID verifies source path without requiring PM2 or starting a daemon',async t=>{
  const f=await fixture(t),child=await f.start(f.current);
  const r=runtimeCheck({expectedBackend:f.current,pm2Home:f.home,pid:child.pid,schemaFloor:21});
  assert.equal(r.result,'pass',JSON.stringify(r));assert.equal(r.processes[0].name,'explicit-pid');
  assert.equal(r.processes[0].sourceChangedAfterStart,false);
  assert.equal((await fs.readdir(join(f.home,'pids'))).length,0);
});
test('matching version is insufficient when the running directory is different',async t=>{
  const f=await fixture(t);
  await fs.writeFile(join(f.old,'src','db','migrations.js'),migrations(21));
  const child=await f.start(f.old);
  assert.equal(runtimeCheck({expectedBackend:f.current,pm2Home:f.home,pid:child.pid,schemaFloor:21}).result,'checkout-mismatch');
});
test('a changed on-disk source is distinguished from the already running module',async t=>{
  const f=await fixture(t),child=await f.start(f.current);
  const m=join(f.current,'src','db','migrations.js'),future=new Date(Date.now()+5000);
  await fs.utimes(m,future,future);
  assert.equal(runtimeCheck({expectedBackend:f.current,pm2Home:f.home,pid:child.pid,schemaFloor:21}).result,'source-newer-than-process');
});
test('missing/stale and duplicate registrations never report verified runtime',async t=>{
  const f=await fixture(t);
  const options={expectedBackend:f.current,pm2Home:f.home,schemaFloor:21};
  assert.equal(runtimeCheck(options).result,'live-api-process-unverified');
  await fs.writeFile(join(f.home,'pids','trycord-4.pid'),'999999999');
  assert.equal(runtimeCheck(options).result,'live-api-process-unverified');
  const old=await f.start(f.old),fresh=await f.start(f.current);
  await fs.writeFile(join(f.home,'pids','trycord-2.pid'),String(old.pid));
  await fs.writeFile(join(f.home,'pids','trycord-api-1.pid'),String(fresh.pid));
  assert.equal(runtimeCheck(options).result,'multiple-live-api-processes');
});

test('a stale PM2 pid file pointing at a different direct Node parent is not trusted',async t=>{
  const f=await fixture(t),child=await f.start(f.current);
  await fs.writeFile(join(f.home,'pids','trycord-2.pid'),String(child.pid));
  assert.equal(runtimeCheck({expectedBackend:f.current,pm2Home:f.home,schemaFloor:21}).result,'pm2-supervisor-unverified');
});
test('stock PM2 7.1.4 fork wrapper title identifies the old checkout from a disposable parent',async t=>{
  const wrapper=process.env.TEST_PM2_FORK_WRAPPER;
  if(!wrapper)return t.skip('optional local PM2 fixture not installed');
  const f=await fixture(t);
  const parentCode=`const {spawn}=require('node:child_process');process.title='PM2 v7.1.4: God Daemon (fixture)';
    const [wrapper,dir,pidFile]=process.argv.slice(1);
    const child=spawn(process.execPath,[wrapper],{cwd:dir,env:{PATH:process.env.PATH,pm_exec_path:dir+'/src/server.js',pm_cwd:dir},stdio:['ignore','pipe','inherit']});
    child.stdout.once('data',()=>{require('node:fs').writeFileSync(pidFile,String(child.pid));console.log('child ready');});
    process.on('SIGTERM',()=>{child.kill();});child.once('exit',()=>process.exit(0));`;
  const parent=spawn(process.execPath,['-e',parentCode,wrapper,f.old,join(f.home,'pids','trycord-2.pid')],{cwd:f.old,stdio:['ignore','pipe','pipe']});
  t.after(async()=>{if(parent.exitCode===null){parent.kill();await once(parent,'exit');}});
  await Promise.race([once(parent.stdout,'data'),once(parent,'exit').then(()=>{throw Error('fixture parent exited')})]);
  const r=runtimeCheck({expectedBackend:f.current,candidates:[f.old],pm2Home:f.home,schemaFloor:21});
  assert.equal(r.result,'active-schema-too-old',JSON.stringify(r));
  assert.equal(r.processes[0].supervisor,'pm2');
  assert.equal(r.processes[0].name,'trycord');
  assert.equal(r.processes[0].source.migrationCeiling,18);
});
