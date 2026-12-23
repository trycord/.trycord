'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { freePort, apiClient, registerUser } = require('../helpers/instance');

test('isolated CLI requests audited supervised exit and stale nonce cannot restart relaunched backend', { timeout: 30000 }, async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'trycord-restart-fixture-'));
  const port = await freePort();
  const env = {NODE_ENV:'test',PATH:process.env.PATH,HOME:dir,HOST:'127.0.0.1',PORT:String(port),SERVER_HOST_TYPE:'express',TRYCORD_INSTANCE_ID:'restart-fixture',TRYCORD_APP_MOUNT:'',TRYCORD_DB_ENV_ONLY:'1',DB_CLIENT:'sqlite',DB_FILE:path.join(dir,'instance.db'),TRYCORD_DB_CONFIG_FILE:path.join(dir,'database.json'),DOTENV_CONFIG_PATH:path.join(dir,'unused.env'),JWT_SECRET:crypto.randomBytes(32).toString('hex'),UPLOAD_DIR:path.join(dir,'uploads'),STORAGE_DRIVER:'local',MAIL_MODE:'disabled',COMMUNITY_DISCOVERY_ENABLED:'off',CONTINUUM_ENABLED:'off',REGISTRATION_ENABLED:'on',EMAIL_VERIFICATION_REQUIRED:'off',VOICE_VIDEO_ENABLED:'off',PUSH_NOTIFICATIONS_ENABLED:'off',ADMIN_USERNAMES:'owner',JOBS_WORKERS:'1',TRYCORD_SELF_RESTART:'systemd',INVOCATION_ID:'a'.repeat(32)};
  const baseUrl='http://127.0.0.1:'+port;
  const children=[];
  t.after(async()=>{for(const child of children){if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await once(child,'exit');}}await fs.rm(dir,{recursive:true,force:true});});
  async function launch(){
    const child=spawn(process.execPath,[path.resolve(__dirname,'../../src/server.js')],{cwd:dir,env,stdio:'ignore'});children.push(child);
    for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error('fixture process exited early: '+child.exitCode);try{const r=await apiClient(baseUrl).get('/api/health');if(r.status===200&&r.data.db==='ok')return child;}catch{}await delay(100);}
    throw Error('fixture did not become ready');
  }
  const first=await launch();const exit=once(first,'exit');
  const owner=await registerUser({baseUrl},'owner');
  const server=await owner.post('/api/servers',{name:'Restart proof'});assert.equal(server.status,200);
  const category=await owner.post('/api/servers/'+server.data.serverId+'/categories',{name:'Proof'});assert.equal(category.status,200);
  const channel=await owner.post('/api/servers/'+server.data.serverId+'/channels',{name:'general',type:'text',categoryId:category.data.id});assert.equal(channel.status,200);
  const message=await owner.post('/api/channels/'+channel.data.id+'/messages',{content:'Retained restart fixture'});assert.equal(message.status,200);
  const endpoint='/api/admin/diagnostics/restart';
  const statusBefore=await owner.get(endpoint);
  assert.equal(statusBefore.data.supported,true);
  assert.equal((await owner.put(endpoint+'/policy',{enabled:false})).status,200);
  assert.equal((await owner.get(endpoint)).data.available,false);
  assert.equal((await owner.post(endpoint,{confirmation:'restart backend',nonce:statusBefore.data.nonce})).status,403);
  const optedIn=await owner.put(endpoint+'/policy',{enabled:true});
  assert.equal(optedIn.status,200);assert.equal(optedIn.data.available,true);
  const status=await owner.get(endpoint);assert.equal(status.status,200);assert.equal(status.data.available,true);assert.equal(status.data.supervisor,'systemd');
  assert.equal((await owner.post(endpoint,{confirmation:'yes',nonce:status.data.nonce})).status,400);
  assert.equal((await owner.post(endpoint,{confirmation:'restart backend',nonce:status.data.nonce})).status,202);
  assert.equal((await owner.post(endpoint,{confirmation:'restart backend',nonce:status.data.nonce})).status,409);
  assert.deepEqual(await exit,[75,null]);
  const db=new (require('better-sqlite3'))(env.DB_FILE,{readonly:true});
  try { assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'request_backend_restart'").get().n,1); } finally { db.close(); }
  // Simulated external supervisor, not a real PM2 daemon or live service.
  const relaunched = await launch();assert.notEqual(relaunched.pid,first.pid);
  const login=await apiClient(baseUrl).post('/api/auth/login',{username:'owner',password:'correct-horse-battery'});assert.equal(login.status,200);
  const fresh=apiClient(baseUrl,login.data.token);
  const second=await fresh.get(endpoint);assert.notEqual(second.data.nonce,status.data.nonce);
  assert.equal((await fresh.post(endpoint,{confirmation:'restart backend',nonce:status.data.nonce})).status,409);
  assert.equal((await apiClient(baseUrl).get('/api/health')).status,200);
  const retained=await fresh.get('/api/channels/'+channel.data.id+'/messages');assert.equal(retained.status,200);assert.ok(JSON.stringify(retained.data).includes('Retained restart fixture'));
  assert.ok(JSON.stringify(retained.data).includes(message.data.id));
});
