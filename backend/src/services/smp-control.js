'use strict';
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path'),os=require('node:os');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {isIP}=require('node:net');
const files=require('./smp-files');
const {createPluginStaging}=require('./smp-plugin-staging');
const worldBackups=require('./smp-world-backups');
const PROCESS='trycord-smp',ACTIONS=new Set(['start','stop','restart','console']);
const VERBS=new Set(['list','say','save-all','whitelist','op','deop','kick','ban','pardon','banlist','gamerule','difficulty','time','weather','tp','teleport','give','gamemode','help','seed','plugins','version','tps','mspt']);
const deny=(code,message)=>{throw {code,message};};
function validateCommand(value){if(typeof value!=='string'||value.length>240||/[\x00-\x1f\x7f]/.test(value))deny('VALIDATION_ERROR','Use one Minecraft command, 240 characters maximum.');const command=value.trim().replace(/^\//,''),verb=command.split(/ +/,1)[0].toLowerCase();if(!VERBS.has(verb))deny('VALIDATION_ERROR','Command is not in the dashboard allowlist. Use the local console for other commands.');return {command,verb};}
function redact(line){
  if(/(?:token|secret|password|credential|private.?key|bearer|authorization|connect.*(?:key|endpoint.*code))/i.test(line))return '[sensitive log line omitted]';
  return line
    .replace(/\x1b\[[0-9;]*m/g,'')
    // Java normally emits IPv6 socket addresses in brackets; redact optional ports as well.
    .replace(/\[([0-9a-f:.]+(?:%[0-9a-z_.-]+)?)\](?::\d{1,5})?/gi,(match,address)=>isIP(address)?'[IP address]':match)
    // Also cover unbracketed IPv6 and mapped IPv4 addresses without matching log timestamps.
    .replace(/(?<![0-9a-z:.])(?:[0-9a-f:.]*:[0-9a-f:.]+|::)(?:%[0-9a-z_.-]+)?(?![0-9a-z:.])/gi,match=>{
      if(isIP(match)===6)return '[IP address]';
      const port=match.match(/^(.*):(\d{1,5})$/);return port&&isIP(port[1])===6?'[IP address]':match;
    })
    .replace(/(?<![0-9a-z_.:])((?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?![0-9a-z_.:])/gi,(match,address)=>isIP(address)===4?'[IP address]':match)
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g,'[redacted]');
}
async function logTail(dir){let fh;try{const logs=await fs.realpath(path.join(dir,'logs'));if(logs!==path.join(dir,'logs'))return [];fh=await fs.open(path.join(logs,'latest.log'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);const s=await fh.stat();if(!s.isFile())return [];const n=Math.min(s.size,48*1024),b=Buffer.alloc(n),{bytesRead}=await fh.read(b,0,n,Math.max(0,s.size-n));return b.subarray(0,bytesRead).toString('utf8').split(/\r?\n/).slice(s.size>n?1:0).slice(-200).filter(Boolean).map(redact);}catch{return [];}finally{await fh?.close().catch(()=>{});}}
function createSmpController({env=process.env,commandRunner=exec,realpath=fs.realpath,stat=fs.stat,readFile=fs.readFile,tail=logTail,uid=process.getuid?.(),pluginStaging=createPluginStaging()}={}){let pending=false;function config(){
  if(env.TRYCORD_SMP_ENABLED!=='true')return {error:'SMP controls are disabled. Set TRYCORD_SMP_ENABLED=true on the local backend host.'};
  if(uid===0||uid===undefined)return {error:'SMP controls require the same non-root Linux account as the Minecraft PM2 service.'};
  const dir=env.TRYCORD_SMP_DIRECTORY,pm2Home=env.TRYCORD_SMP_PM2_HOME||env.PM2_HOME||path.join(os.homedir(),'.pm2'),binary=env.TRYCORD_SMP_PM2_BINARY;
  if(!dir||!path.isAbsolute(dir))return {error:'TRYCORD_SMP_DIRECTORY must be the absolute local Minecraft directory.'};
  if(!path.isAbsolute(pm2Home))return {error:'TRYCORD_SMP_PM2_HOME (or PM2_HOME) must be an absolute local PM2 directory.'};
  if(!binary||!path.isAbsolute(binary))return {error:'TRYCORD_SMP_PM2_BINARY must be the absolute local PM2 executable (command -v pm2).'};
  return {dir,pm2Home,binary};
}
function unavailable(reason){return {available:false,reason,service:PROCESS,pending,status:'unavailable',logs:[],consoleAvailable:false,gracefulLifecycle:false};}
async function local(){const c=config();if(c.error)return c;try{const dir=await realpath(c.dir),pm2Home=await realpath(c.pm2Home);let binary,b;try{binary=await realpath(c.binary);b=await stat(binary);}catch(error){return {error:error?.code==='ENOENT'?'Configured PM2 executable was not found. Check TRYCORD_SMP_PM2_BINARY on the backend host.':'Configured PM2 executable could not be inspected locally.'};}if(!b.isFile())return {error:'The configured PM2 executable is not a regular file.'};if(b.mode&0o022)return {error:'The configured PM2 executable has group or world write permission. Remove group/other write permission from the resolved executable; no access check is bypassed.'};const socket=await stat(path.join(pm2Home,'rpc.sock'));if(!socket.isSocket()||socket.uid!==uid)return {error:'No eligible local PM2 supervisor was found.'};const opts={env:{PATH:env.PATH||'/usr/local/bin:/usr/bin:/bin',HOME:os.homedir(),PM2_HOME:pm2Home,LC_ALL:'C',NO_COLOR:'1'},timeout:6000,maxBuffer:2*1024*1024};const {stdout}=await commandRunner(binary,['jlist'],opts),list=JSON.parse(stdout);if(!Array.isArray(list))return {error:'Local PM2 process inventory is unavailable.'};const matches=list.filter(p=>p.name===PROCESS);if(matches.length!==1)return {error:'Exactly one existing trycord-smp service must be registered with local PM2.'};const p=matches[0],pe=p.pm2_env||{};if(!Number.isSafeInteger(p.pm_id)||p.pm_id<0||pe.exec_mode!=='fork_mode'||await realpath(pe.pm_cwd)!==dir||path.basename(pe.pm_exec_path||'')!=='java')return {error:'The registered service is not the expected local Paper Java process.'};const args=Array.isArray(pe.args)?pe.args:[],jar=args.indexOf('-jar');if(jar<0||args[jar+1]!=='paper.jar')return {error:'The service must launch paper.jar.'};const modulePath=path.resolve(binary,'../..');let consoleAvailable=false;try{consoleAvailable=JSON.parse(await readFile(path.join(modulePath,'package.json'),'utf8')).name==='pm2';}catch{}return {p,pe,dir,binary,opts,modulePath,consoleAvailable,gracefulLifecycle:Number(pe.kill_timeout)>=30000};}catch{return {error:'Local PM2 or the configured Minecraft directory is unavailable.'};}}
async function status(){const c=await local();if(c.error)return unavailable(c.error);return {available:true,service:PROCESS,status:String(c.pe.status||'unknown'),pending,pid:Number.isSafeInteger(c.p.pid)?c.p.pid:null,memoryBytes:Number(c.p.monit?.memory)||0,cpuPercent:Number(c.p.monit?.cpu)||0,uptimeSince:Number(c.pe.pm_uptime)||null,restarts:Number(c.pe.restart_time)||0,consoleAvailable:c.consoleAvailable,gracefulLifecycle:c.gracefulLifecycle,reason:c.gracefulLifecycle?null:'Set the PM2 Minecraft service kill timeout to at least 30000 ms to enable safe stop/restart.',logs:await tail(c.dir)};}
async function act(body,audit){const action=body?.action;if(!ACTIONS.has(action))deny('VALIDATION_ERROR','Invalid SMP action.');if(body?.confirmation!==action)deny('VALIDATION_ERROR','Explicit confirmation is required.');const parsed=action==='console'?validateCommand(body.command):null;if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');pending=true;try{const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);const running=c.pe.status==='online',stopped=['stopped','errored'].includes(c.pe.status);if((action==='start'&&!stopped)||(action!=='start'&&!running))deny('CONFLICT','SMP status changed. Refresh and retry.');if(['stop','restart'].includes(action)&&!c.gracefulLifecycle)deny('FEATURE_DISABLED','Configure a PM2 kill timeout of at least 30000 ms before stopping or restarting Paper.');if(action==='console'&&!c.consoleAvailable)deny('FEATURE_DISABLED','Local PM2 console API is unavailable.');try{await audit({action,command:parsed?.verb});}catch{deny('CONFLICT','Action refused because the audit record could not be saved.');}const fresh=await local();if(fresh.error||fresh.p.pm_id!==c.p.pm_id||fresh.p.pid!==c.p.pid||fresh.pe.status!==c.pe.status||(['stop','restart'].includes(action)&&!fresh.gracefulLifecycle))deny('CONFLICT','Local service changed. Refresh and retry.');if(action==='console'){if(!fresh.consoleAvailable)deny('FEATURE_DISABLED','Local PM2 console API is unavailable.');await commandRunner(process.execPath,[path.join(__dirname,'smp-pm2-console.js'),fresh.modulePath,String(fresh.p.pm_id),parsed.command],fresh.opts).catch(()=>deny('CONFLICT','Minecraft console delivery failed. Check the local console.'));}else{await commandRunner(fresh.binary,[action,String(fresh.p.pm_id)],{...fresh.opts,timeout:75000}).catch(()=>deny('CONFLICT','PM2 did not confirm the requested operation. Check the local console.'));}return {accepted:true,action,status:'submitted'};}finally{pending=false;}}
async function readManagement(kind,id){
  const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);
  switch(kind){
    case 'properties':return files.readProperties(c.dir);
    case 'files':return {files:await files.configInventory(c.dir)};
    case 'file':return files.readRaw(c.dir,id);
    case 'players':return files.playerLists(c.dir);
    case 'plugins':return {plugins:await files.pluginInventory(c.dir)};
    default:deny('VALIDATION_ERROR','Unknown Minecraft management view.');
  }
}
async function manage(kind,body,audit){
  if(!['properties','file'].includes(kind)||body?.confirmation!=='save-'+kind)deny('VALIDATION_ERROR','Explicit save confirmation is required.');
  if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');
  pending=true;try{
    const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);
    if(c.pe.status!=='stopped'||Number(c.p.pid)!==0)deny('CONFLICT','Stop Minecraft before editing configuration.');
    const id=kind==='properties'?'server.properties':body.id;
    if(kind==='file'&&!files.permittedRaw(id))deny('PERMISSION_DENIED','File is outside the approved configuration scope.');
    try{await audit({action:'save-'+kind,file:id});}catch{deny('CONFLICT','Action refused because the audit record could not be saved.');}
    const fresh=await local();if(fresh.error||fresh.p.pm_id!==c.p.pm_id||fresh.dir!==c.dir||fresh.pe.status!=='stopped'||Number(fresh.p.pid)!==0)deny('CONFLICT','Local service changed. Refresh and retry.');
    return await (kind==='properties'?files.writeProperties(fresh.dir,body):files.writeRaw(fresh.dir,body));
  }finally{pending=false;}
}
function pluginCapabilities(){
  const stage=env.TRYCORD_SMP_PLUGIN_STAGE_ENABLED==='true';
  const install=stage&&env.TRYCORD_SMP_PLUGIN_INSTALL_ENABLED==='true'&&env.TRYCORD_SMP_ALLOW_SAME_UID_PLUGIN_INSTALL==='true';
  return {stage,install,tokens:env.TRYCORD_SMP_SERVICE_TOKENS_ENABLED==='true',maxUploadBytes:16*1024*1024,requiresStopped:true,sameUidRisk:true};
}
async function pluginStatus(){
 const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);
 return {...pluginCapabilities(),status:c.pe.status,staged:pluginStaging.list(),plugins:await files.pluginInventory(c.dir)};
}
async function stagePlugin(filename,bytes,audit,actor){
 if(!pluginCapabilities().stage)deny('FEATURE_DISABLED','Plugin staging is disabled on this host.');
 if(typeof filename!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.jar$/i.test(filename))deny('VALIDATION_ERROR','Use a simple .jar filename.');
 if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');
 pending=true;try{const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);await audit({action:'stage-plugin',filename});return await pluginStaging.stage(c.dir,filename,bytes,actor);}finally{pending=false;}
}
async function installPlugin(body,audit){
 if(!pluginCapabilities().install)deny('FEATURE_DISABLED','Plugin installation requires explicit local installation opt-in and same-UID risk acknowledgement.');
 if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');
 pending=true;try{
 const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);
 if(c.pe.status!=='stopped'||Number(c.p.pid)!==0)deny('CONFLICT','Stop Minecraft before installing plugins.');
 const chosen=pluginStaging.list().find(x=>x.id===body?.id);
 if(!chosen||body?.confirmation!=='install-plugin'||body?.sha256!==chosen.sha256)deny('VALIDATION_ERROR','Confirm the staged plugin and its SHA-256 digest.');
 await audit({action:'install-plugin',filename:chosen.filename,sha256:chosen.sha256,replace:body.replace===true});
 const verify=async()=>{const fresh=await local();if(fresh.error||fresh.dir!==c.dir||fresh.p.pm_id!==c.p.pm_id||fresh.pe.status!=='stopped'||Number(fresh.p.pid)!==0)deny('CONFLICT','Local service changed. Refresh and retry.');};
 await verify();return await pluginStaging.install(c.dir,body,verify);
 }finally{pending=false;}
}
let backupJob=null;
async function backupStatus(){const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);return {backups:await worldBackups.backupList(c.dir),job:backupJob,status:c.pe.status,maxArchiveBytes:worldBackups.MAX_ARCHIVE};}
async function createBackup(body,audit){
 if(body?.confirmation!=='create-world-backup')deny('VALIDATION_ERROR','Explicit offline world backup confirmation is required.');
 if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');
 pending=true;try{
 const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);
 if(c.pe.status!=='stopped'||Number(c.p.pid)!==0)deny('CONFLICT','Stop Minecraft before creating a world backup.');
 await audit({action:'create-world-backup'});
 const verify=async()=>{const fresh=await local();if(fresh.error||fresh.dir!==c.dir||fresh.p.pm_id!==c.p.pm_id||fresh.pe.status!=='stopped'||Number(fresh.p.pid)!==0)deny('CONFLICT','Minecraft started or the local service changed during backup.');};
 await verify();backupJob={status:'running',startedAt:Date.now(),files:0,total:null};
 void worldBackups.createWorldBackup(c.dir,verify,progress=>{backupJob={...backupJob,...progress};}).then(result=>{backupJob={status:'complete',result};}).catch(error=>{backupJob={status:'failed',message:error?.message||'Backup failed.'};}).finally(()=>{pending=false;});
 return {accepted:true,job:backupJob};
 }catch(e){pending=false;throw e;}
}
async function removeBackup(id,body,audit){
 if(body?.confirmation!=='delete-world-backup'||body?.id!==id||typeof id!=='string'||!/^world-\d{8}T\d{6}Z-[a-f0-9]{16}\.tar\.gz$/.test(id))deny('VALIDATION_ERROR','Confirm the exact backup to delete.');
 if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');
 pending=true;try{const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);await audit({action:'delete-world-backup',id});return await worldBackups.deleteBackup(c.dir,id);}finally{pending=false;}
}
async function downloadBackup(id,audit){if(typeof id!=='string'||!/^world-\d{8}T\d{6}Z-[a-f0-9]{16}\.tar\.gz$/.test(id))deny('VALIDATION_ERROR','Invalid backup ID.');const c=await local();if(c.error)deny('FEATURE_DISABLED',c.error);if(pending)deny('CONFLICT','A Minecraft operation is already in progress.');await audit({action:'download-world-backup',id});return worldBackups.openBackup(c.dir,id);}
return {status,act,readManagement,manage,pluginCapabilities,pluginStatus,stagePlugin,installPlugin,backupStatus,createBackup,removeBackup,downloadBackup};}
module.exports={createSmpController,validateCommand,redact,logTail};
