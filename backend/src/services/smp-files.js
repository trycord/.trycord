'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {createHash,randomUUID} = require('node:crypto');
const {parseDocument} = require('yaml');
const {TextDecoder} = require('node:util');
const LIMIT = 256 * 1024;
const MAX_ENTRIES = 200;
const fail = (code,message) => { throw {code,message}; };
const hash = data => createHash('sha256').update(data).digest('hex');
const SAFE_PART = /^[A-Za-z0-9][A-Za-z0-9_. -]{0,80}$/;
const SENSITIVE = /(?:password|passwd|secret|token|credential|private.?key|api.?key|access.?key|client.?secret|authorization|webhook|rcon|database|mysql|redis|jdbc|connection.?string|session|bearer|auth.?key|cert(?:ificate)?|keystore)/i;
const EXEC_KEYS = /(?:^|[-_])(?:shell|script|execute|exec|binary|executable|command|commands|hook|hooks|url|uri|path|directory|file)(?:$|[-_])/i;
const ROOT_RAW = ['bukkit.yml','spigot.yml','config/paper-global.yml','config/paper-world-defaults.yml','world/paper-world.yml','world_nether/paper-world.yml','world_the_end/paper-world.yml'];
const PLUGIN_DIRS = new Set(['essentials','luckperms','griefprevention','griefpreventiondata','coreprotect','economyshopgui','quickshop','quickshop-hikari','chunky','gsit','thebrewingproject','breweryx']);
const parseName = /^(?:[A-Za-z0-9][A-Za-z0-9_. -]{0,80})\.(?:yml|yaml|json)$/i;
function parts(relative){
  if(typeof relative!=='string'||relative.length>250||relative.startsWith('/')||relative.includes('\\'))fail('VALIDATION_ERROR','Invalid relative file name.');
  const segments=relative.split('/');if(segments.length>5||segments.some(p=>!SAFE_PART.test(p)||p==='.'||p==='..'))fail('VALIDATION_ERROR','Invalid or unsafe relative file name.');return segments;
}
function permittedRaw(id){
  const p=parts(id);if(ROOT_RAW.includes(id))return true;
  if(p[0]!=='plugins'||!PLUGIN_DIRS.has(p[1]?.toLowerCase())||!parseName.test(p.at(-1))||p.some(x=>SENSITIVE.test(x)))return false;
  return p.length===3||(p.length===4&&p[1].toLowerCase()==='economyshopgui'&&['shops','sections'].includes(p[2]));
}
function resolveFailure(error,message='File is unavailable or cannot be safely opened.'){
  if(error?.code==='ENOENT')fail('NOT_FOUND','File not found.');
  if(error?.code&&['VALIDATION_ERROR','CONFLICT','FEATURE_DISABLED','NOT_FOUND','PERMISSION_DENIED'].includes(error.code))throw error;
  fail('PERMISSION_DENIED',message);
}
// All path operations go through verified directory descriptors, never a request-supplied
// absolute path. Every ancestor is opened O_NOFOLLOW; /proc/self/fd anchors the operation
// to the opened directory rather than following a name that may have been replaced.
async function openDirectory(root,segments=[]){
  let dir;let wanted=root;
  try{
    dir=await fs.open(root,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
    if(await fs.realpath(`/proc/self/fd/${dir.fd}`)!==wanted)fail('PERMISSION_DENIED','Configured root changed.');
    for(const segment of segments){
      const next=await fs.open(`/proc/self/fd/${dir.fd}/${segment}`,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
      await dir.close();dir=next;wanted=path.join(wanted,segment);
      if(await fs.realpath(`/proc/self/fd/${dir.fd}`)!==wanted)fail('PERMISSION_DENIED','Directory changed.');
    }
    return {dir,wanted,anchor:`/proc/self/fd/${dir.fd}`};
  }catch(e){await dir?.close().catch(()=>{});resolveFailure(e);}
}
async function assertAnchor(anchor){if(await fs.realpath(anchor.anchor)!==anchor.wanted)fail('CONFLICT','Directory changed during the operation.');}
async function readAt(anchor,name,cap=LIMIT){
  let file;try{
    await assertAnchor(anchor);
    file=await fs.open(`${anchor.anchor}/${name}`,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const stat=await file.stat();if(!stat.isFile()||stat.nlink!==1||stat.size>cap)fail('PERMISSION_DENIED','Only bounded regular files without links are supported.');
    const bytes=Buffer.alloc(Math.min(cap+1,stat.size+1)),{bytesRead}=await file.read(bytes,0,bytes.length,0);
    if(bytesRead>cap||bytesRead!==stat.size)fail('CONFLICT','File changed while reading. Refresh and retry.');
    await assertAnchor(anchor);
    if(await fs.realpath(`/proc/self/fd/${file.fd}`)!==path.join(anchor.wanted,name))fail('CONFLICT','File changed while reading.');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,bytesRead));
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))fail('PERMISSION_DENIED','File is not safe UTF-8 text.');
    return {text,version:hash(bytes.subarray(0,bytesRead)),stat};
  }catch(e){resolveFailure(e);}finally{await file?.close().catch(()=>{});}
}
async function readText(root,id){const names=parts(id),parent=await openDirectory(root,names.slice(0,-1));try{return await readAt(parent,names.at(-1));}finally{await parent.dir.close();}}
async function listDirectory(root,segments=[]){let a;try{a=await openDirectory(root,segments);const rows=await fs.readdir(a.anchor,{withFileTypes:true});await assertAnchor(a);return rows.slice(0,MAX_ENTRIES);}catch{return [];}finally{await a?.dir.close().catch(()=>{});}}
function lines(text){return text.split(/\r?\n/);}
function properties(text){
  const rows=[];const counts=new Map();let continuation=false;
  for(const [index,line] of lines(text).entries()){
    if(continuation){continuation=/(?:^|[^\\])(?:\\\\)*\\$/.test(line);continue;}
    continuation=/(?:^|[^\\])(?:\\\\)*\\$/.test(line);
    if(/^\s*[#!]/.test(line)||!line.trim())continue;
    const m=line.match(/^\s*([A-Za-z0-9_.-]+)\s*[:=]\s*(.*)$/);if(!m||continuation)continue;
    counts.set(m[1],(counts.get(m[1])||0)+1);rows.push({key:m[1],value:m[2],index});
  }
  return {rows,counts};
}
const PROPS={
  motd:{type:'text',group:'Server',label:'Message of the day',maxLength:200},'max-players':{type:'integer',group:'Server',label:'Player limit',min:1,max:1000},
  'enable-status':{type:'boolean',group:'Server',label:'Server list status'},'hide-online-players':{type:'boolean',group:'Server',label:'Hide online player list'},
  'white-list':{type:'boolean',group:'Access',label:'Whitelist'},'enforce-whitelist':{type:'boolean',group:'Access',label:'Enforce whitelist'},
  gamemode:{type:'choice',group:'Gameplay',label:'Default game mode',choices:['survival','creative','adventure','spectator']},difficulty:{type:'choice',group:'Gameplay',label:'Difficulty',choices:['peaceful','easy','normal','hard']},
  hardcore:{type:'boolean',group:'Gameplay',label:'Hardcore'},pvp:{type:'boolean',group:'Gameplay',label:'Player versus player'},'allow-flight':{type:'boolean',group:'Gameplay',label:'Allow flight'},'force-gamemode':{type:'boolean',group:'Gameplay',label:'Force default game mode'},'spawn-protection':{type:'integer',group:'Gameplay',label:'Spawn protection radius',min:0,max:1024},
  'spawn-animals':{type:'boolean',group:'Gameplay',label:'Spawn animals'},'spawn-monsters':{type:'boolean',group:'Gameplay',label:'Spawn monsters'},'spawn-npcs':{type:'boolean',group:'Gameplay',label:'Spawn NPCs'},'allow-nether':{type:'boolean',group:'Gameplay',label:'Allow Nether'},
  'view-distance':{type:'integer',group:'Performance',label:'View distance (chunks)',min:2,max:32},'simulation-distance':{type:'integer',group:'Performance',label:'Simulation distance (chunks)',min:2,max:32},'entity-broadcast-range-percentage':{type:'integer',group:'Performance',label:'Entity broadcast range (%)',min:10,max:1000},'network-compression-threshold':{type:'integer',group:'Performance',label:'Network compression (bytes)',min:-1,max:65535},'player-idle-timeout':{type:'integer',group:'Performance',label:'Player idle timeout (minutes)',min:0,max:1440},'pause-when-empty-seconds':{type:'integer',group:'Performance',label:'Pause when empty (seconds)',min:-1,max:86400},'max-world-size':{type:'integer',group:'World',label:'World border size',min:1,max:29999984},'sync-chunk-writes':{type:'boolean',group:'Performance',label:'Synchronous chunk writes'},
  'require-resource-pack':{type:'boolean',group:'Gameplay',label:'Require resource pack'},'resource-pack-prompt':{type:'text',group:'Gameplay',label:'Resource pack prompt',maxLength:200},
};
function structured(file){
  const {rows,counts}=properties(file.text);
  return {id:'server.properties',version:file.version,fields:rows.filter(r=>Object.hasOwn(PROPS,r.key)||['level-name','level-type','online-mode','server-port','enforce-secure-profile','enable-command-block','enable-rcon','enable-query'].includes(r.key)).map(r=>({key:r.key,value:r.value,...(PROPS[r.key]||{label:r.key,group:'Host-managed / advanced',type:'text'}),editable:!!PROPS[r.key]&&counts.get(r.key)===1})),restartRequired:true};
}
function validateProperty(key,value){
  const p=Object.hasOwn(PROPS,key)?PROPS[key]:null;if(!p||typeof value!=='string'||/[\x00-\x1f\x7f\\]/.test(value))fail('VALIDATION_ERROR','This property is not safely editable through the panel.');
  if(p.type==='boolean'&&!['true','false'].includes(value))fail('VALIDATION_ERROR','Expected true or false.');
  if(p.type==='choice'&&!p.choices.includes(value))fail('VALIDATION_ERROR','Invalid property choice.');
  if(p.type==='integer'&&(!/^-?\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<p.min||Number(value)>p.max))fail('VALIDATION_ERROR','Property value is out of range.');
  if(p.type==='text'&&value.length>p.maxLength)fail('VALIDATION_ERROR','Property text is too long.');
}
function editProperties(text,changes){
  if(!changes||typeof changes!=='object'||Array.isArray(changes)||Object.keys(changes).length>Object.keys(PROPS).length)fail('VALIDATION_ERROR','Invalid property changes.');
  const {rows,counts}=properties(text),l=lines(text);if(l.some(line=>line.trim()&&!/^\s*[#!]/.test(line)&&(!/^\s*[A-Za-z0-9_.-]+\s*[:=]/.test(line)||/\\$/.test(line))))fail('CONFLICT','Unsupported property syntax. Edit this file locally.');const eol=text.includes('\r\n')?'\r\n':'\n';
  for(const [key,value] of Object.entries(changes)){validateProperty(key,value);const row=rows.find(r=>r.key===key);if(!row||counts.get(key)!==1)fail('CONFLICT','Property is missing or defined more than once. Edit it locally.');l[row.index]=`${key}=${value}`;}
  return l.join(eol);
}
function safeRaw(id,text){
  if(typeof text!=='string'||Buffer.byteLength(text)>LIMIT||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))fail('VALIDATION_ERROR','Configuration must be bounded UTF-8 text.');
  const blocked=(key)=>SENSITIVE.test(key)||EXEC_KEYS.test(key);
  if(/(?:password|passwd|secret|token|credential|private.?key|api.?key|authorization|webhook|rcon)\s*[:=]\s*[^\s#]+/i.test(text))fail('PERMISSION_DENIED','This file may contain sensitive settings.');
  // Refuse secret-bearing and execution-related keys, even when their current value is empty.
  const check=(node,depth=0)=>{if(depth>32)fail('VALIDATION_ERROR','Configuration nesting is too deep.');if(Array.isArray(node)){for(const n of node)check(n,depth+1);}else if(node&&typeof node==='object'){for(const [key,v] of Object.entries(node)){if(blocked(key))fail('PERMISSION_DENIED','This file contains sensitive or execution-related settings. Use the local administrator console.');check(v,depth+1);}}else if(typeof node==='string'&&(/(?:https?:\/\/[^\s/@:]+:[^\s/@]+@|-----BEGIN [A-Z ]+PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk_live_)[A-Za-z0-9_]+)/i.test(node)))fail('PERMISSION_DENIED','This file may contain credentials.');};
  try{
    if(/\.json$/i.test(id))check(JSON.parse(text));
    else if(/\.ya?ml$/i.test(id)){const doc=parseDocument(text,{strict:true,uniqueKeys:true});if(doc.errors.length||doc.warnings.length)fail('VALIDATION_ERROR','Invalid or unsupported YAML.');check(doc.toJS({maxAliasCount:30}));}
    else if(/\.properties$/i.test(id)){for(const {key,value} of properties(text).rows){if(blocked(key))fail('PERMISSION_DENIED','This file contains sensitive or execution-related settings.');check(value);}}
    else fail('VALIDATION_ERROR','Unsupported configuration format.');
  }catch(e){if(e?.code)throw e;fail('VALIDATION_ERROR','Invalid configuration syntax.');}
}
async function atomicReplace(root,id,expectedVersion,next,validate){
  if(!/^[a-f0-9]{64}$/.test(expectedVersion||''))fail('VALIDATION_ERROR','A file version is required.');
  const p=parts(id),parent=await openDirectory(root,p.slice(0,-1)),name=p.at(-1),temp=`.trycord-write-${randomUUID()}`;let tempFile;
  try{
    const old=await readAt(parent,name);if(old.version!==expectedVersion)fail('CONFLICT','Configuration changed since you opened it. Reload before saving.');
    const text=await next(old.text);validate(text);if(text===old.text)return {version:old.version,changed:false,restartRequired:true};
    tempFile=await fs.open(`${parent.anchor}/${temp}`,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,old.stat.mode&0o777);
    await tempFile.writeFile(text,'utf8');await tempFile.sync();await tempFile.close();tempFile=null;
    const current=await readAt(parent,name);if(current.version!==old.version||current.stat.ino!==old.stat.ino||current.stat.dev!==old.stat.dev)fail('CONFLICT','Configuration changed during save.');
    await assertAnchor(parent);await fs.rename(`${parent.anchor}/${temp}`,`${parent.anchor}/${name}`);await parent.dir.sync();
    return {version:hash(Buffer.from(text)),changed:true,restartRequired:true};
  }catch(e){resolveFailure(e,'Configuration could not be saved safely. Original file was not overwritten before validation.');}
  finally{await tempFile?.close().catch(()=>{});await fs.unlink(`${parent.anchor}/${temp}`).catch(()=>{});await parent.dir.close();}
}
async function readProperties(root){return structured(await readText(root,'server.properties'));}
async function writeProperties(root,{version,changes}){return atomicReplace(root,'server.properties',version,text=>editProperties(text,changes),text=>{if(Buffer.byteLength(text)>LIMIT)fail('VALIDATION_ERROR','Configuration too large.');});}
async function readRaw(root,id){if(!permittedRaw(id))fail('PERMISSION_DENIED','File is outside the approved configuration scope.');const file=await readText(root,id);safeRaw(id,file.text);return {id,text:file.text,version:file.version,restartRequired:true};}
async function writeRaw(root,{id,version,text}){if(!permittedRaw(id))fail('PERMISSION_DENIED','File is outside the approved configuration scope.');return atomicReplace(root,id,version,old=>{safeRaw(id,old);return text;},next=>safeRaw(id,next));}
async function configInventory(root){
  const result=[];
  for(const id of ROOT_RAW)try{await readText(root,id);result.push({id});}catch{}
  for(const row of await listDirectory(root,['plugins'])){
    if(!row.isDirectory()||!PLUGIN_DIRS.has(row.name.toLowerCase())||!SAFE_PART.test(row.name))continue;
    const folders=[['plugins',row.name]];if(row.name.toLowerCase()==='economyshopgui')folders.push(['plugins',row.name,'shops'],['plugins',row.name,'sections']);
    for(const dir of folders)for(const file of await listDirectory(root,dir)){const id=[...dir,file.name].join('/');if(result.length>=MAX_ENTRIES)return result;if(file.isFile()&&SAFE_PART.test(file.name)&&permittedRaw(id))result.push({id});}
  }
  return result;
}
async function pluginInventory(root){return (await listDirectory(root,['plugins'])).filter(row=>row.isFile()&&/^[A-Za-z0-9][A-Za-z0-9_. -]{0,150}\.jar$/i.test(row.name)).map(row=>({name:row.name,installed:true}));}
async function playerLists(root){
  async function list(id){try{const file=await readText(root,id),rows=JSON.parse(file.text);if(!Array.isArray(rows))return [];return rows.slice(0,200).filter(r=>typeof r.name==='string'&&/^\.?[A-Za-z0-9_]{1,16}$/.test(r.name)).map(r=>({name:r.name,...(typeof r.expires==='string'&&/^[\d :+-]{1,35}$|^forever$/i.test(r.expires)?{expires:r.expires}:{})}));}catch{return [];}}
  const [whitelist,banned,operators]=await Promise.all([list('whitelist.json'),list('banned-players.json'),list('ops.json')]);return {whitelist,banned,operators};
}
module.exports={openDirectory,assertAnchor,readText,listDirectory,permittedRaw,properties,structured,editProperties,safeRaw,readProperties,writeProperties,readRaw,writeRaw,configInventory,pluginInventory,playerLists,PROPS,LIMIT};
