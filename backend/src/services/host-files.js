'use strict';
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{TextDecoder}=require('node:util');
const {openDirectory,assertAnchor,permittedRaw,safeRaw}=require('./smp-files');
const TEXT_LIMIT=256*1024,FILE_LIMIT=8*1024**2,MAX_ITEMS=300;
const ROOT_ID=/^[a-z][a-z0-9-]{0,40}$/;
const SEGMENT=/^[A-Za-z0-9][A-Za-z0-9_. -]{0,100}$/;
const BAD=/^(?:\.git|\.ssh|\.env|node_modules|credentials?|secrets?|private|keys?|database|db|backend|src|logs?|uploads?|sessions?|backups?|library|libraries|versions|cache)(?:$|[._-])/i;
const TEXT=/\.(?:html?|css|md|txt|json|ya?ml)$/i;
const RASTER=/\.(?:png|jpe?g|gif|webp|ico)$/i;
const deny=(code,message)=>{throw {code,message};};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function split(value='',allowEmpty=true){
 if(typeof value!=='string'||value.length>500||value.startsWith('/')||value.includes('\\'))deny('VALIDATION_ERROR','Invalid relative path.');
 if(value===''&&allowEmpty)return [];
 const p=value.split('/');if(p.length>10||p.some(x=>!SEGMENT.test(x)||x==='.'||x==='..'||BAD.test(x)))deny('PERMISSION_DENIED','Path is outside the approved file scope.');return p;
}
function supported(root,id){if(root.kind==='smp'){try{return permittedRaw(id);}catch{return false;}}return TEXT.test(id)||RASTER.test(id);}
function mayWrite(root,id){return root.mode==='write'&&root.kind==='wiki'&&supported(root,id)&&(!/\.html?$/i.test(id)||root.allowHtml);}
function scanText(text){
 if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)||/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk_live_|smp_[a-f0-9]+\.)[A-Za-z0-9_-]+|\bBearer\s+[A-Za-z0-9_.-]{12,}|https?:\/\/[^\s/@:]+:[^\s/@]+@|(?:password|passwd|secret|api.?key|access.?token|client.?secret|credential|rcon\.password)\s*["']?\s*[:=]\s*["']?[^\s"'<>{},#]+)/i.test(text))deny('PERMISSION_DENIED','This text may contain credentials or unsafe binary data.');
}
function checkRaster(name,b){
 const ok=/\.png$/i.test(name)?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
 /\.jpe?g$/i.test(name)?b[0]===0xff&&b[1]===0xd8&&b[2]===0xff:
 /\.gif$/i.test(name)?['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()):
 /\.webp$/i.test(name)?b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP':
 /\.ico$/i.test(name)?b[0]===0&&b[1]===0&&b[2]===1&&b[3]===0:false;
 if(!ok)deny('VALIDATION_ERROR','Image does not match the permitted raster format.');
}
function content(root,id,b){
 if(TEXT.test(id)){if(b.length>TEXT_LIMIT)deny('PAYLOAD_TOO_LARGE','Text file exceeds the 256 KiB editor limit.');let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(b);}catch{deny('VALIDATION_ERROR','Text file is not valid UTF-8.');}scanText(text);if(root.kind==='smp'||/\.ya?ml$/i.test(id))safeRaw(id,text);if(/\.json$/i.test(id)){let value;try{value=JSON.parse(text);}catch{deny('VALIDATION_ERROR','Invalid JSON.');}const inspect=(node,depth=0)=>{if(depth>32)deny('VALIDATION_ERROR','JSON nesting exceeds limit.');if(Array.isArray(node))node.forEach(v=>inspect(v,depth+1));else if(node&&typeof node==='object')for(const [key,v] of Object.entries(node)){if(/password|secret|token|credential|private.?key|api.?key|access.?key|authorization|webhook|rcon/i.test(key))deny('PERMISSION_DENIED','JSON contains sensitive fields.');inspect(v,depth+1);}else if(typeof node==='string')scanText(node);};inspect(value);}return {text,textual:true};}
 if(RASTER.test(id)){checkRaster(id,b);return {textual:false};}
 deny('PERMISSION_DENIED','File type is outside the approved file scope.');
}
function createHostFiles({env=process.env,uid=process.getuid?.(),home=os.homedir()}={}){
 function configured(){
  if(env.TRYCORD_HOST_FILES_ENABLED!=='true')deny('FEATURE_DISABLED','Host file manager is disabled. Configure explicit local roots.');
  if(!Number.isInteger(uid)||uid===0)deny('FEATURE_DISABLED','Host file manager requires a non-root Linux service account.');
  let entries;try{entries=JSON.parse(env.TRYCORD_HOST_FILES_ROOTS||'[]');}catch{deny('FEATURE_DISABLED','Host file root configuration is invalid.');}
  if(!Array.isArray(entries)||!entries.length||entries.length>8)deny('FEATURE_DISABLED','Configure one to eight explicit host file roots.');
  const ids=new Set();
  return entries.map(x=>{
    if(!x||!ROOT_ID.test(x.id)||ids.has(x.id)||typeof x.label!=='string'||!/^[A-Za-z0-9 ._-]{1,60}$/.test(x.label)||!['wiki','deployment','smp'].includes(x.kind)||!['read','write'].includes(x.mode)||typeof x.path!=='string'||!path.isAbsolute(x.path)||path.resolve(x.path)!==x.path)deny('FEATURE_DISABLED','A host file root is invalid.');
    const allowed=[home,'/srv','/var/www'].some(p=>x.path.startsWith(p+'/')&&x.path.length>p.length+1);
    if(!allowed||x.path===home||x.path.split('/').slice(1).some(p=>BAD.test(p)||p.startsWith('.')&&p!=='.trycord'))deny('FEATURE_DISABLED','A configured root is outside approved local directories.');
    if(x.mode==='write'&&x.kind!=='wiki')deny('FEATURE_DISABLED','Deployment and SMP roots are read-only; use their dedicated management controls.');
    if(x.mode==='write'&&x.path.split('/').some(s=>s==='.trycord'||s==='trycord-smp'||s==='trycord'))deny('FEATURE_DISABLED','Write roots must be dedicated wiki directories, not Trycord or Minecraft deployments.');
    ids.add(x.id);return {id:x.id,label:x.label,kind:x.kind,mode:x.mode,path:x.path,allowHtml:x.kind==='wiki'&&x.mode==='write'&&x.allowHtml===true};
  });
 }
 async function rootFor(id){
   const root=configured().find(x=>x.id===id);if(!root)deny('NOT_FOUND','Configured file root not found.');
   try{if(await fs.realpath(root.path)!==root.path)deny('PERMISSION_DENIED','Configured root must be a canonical non-linked path.');
     const a=await openDirectory(root.path);try{const s=await a.dir.stat();if(s.uid!==uid||(s.mode&0o022)!==0)deny('PERMISSION_DENIED','Configured root ownership or permissions are unsafe.');
       if(root.mode==='write'){for(const name of ['package.json','node_modules','.git','backend','server.properties','paper.jar']){try{await fs.lstat(a.anchor+'/'+name);deny('PERMISSION_DENIED','Write root is not a dedicated static wiki directory.');}catch(e){if(e.code!=='ENOENT')throw e;}}}
     }finally{await a.dir.close();}
   }catch(e){if(['FEATURE_DISABLED','PERMISSION_DENIED','NOT_FOUND'].includes(e?.code))throw e;deny('FEATURE_DISABLED','Configured file root is not available locally.');}return root;
 }
 async function roots(){return configured().map(({path,...safe})=>safe);}
 async function list(id,relative=''){
   const root=await rootFor(id),p=split(relative);if(root.kind==='smp'&&p.length&&(p[0]!=='config'&&p[0]!=='plugins'&& !/^world(?:_nether|_the_end)?$/.test(p[0])))deny('PERMISSION_DENIED','Use the dedicated Minecraft management panel.');
   const a=await openDirectory(root.path,p);try{
     const rows=[];for(const e of (await fs.readdir(a.anchor,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
       if(rows.length>=MAX_ITEMS)break;if(!SEGMENT.test(e.name)||BAD.test(e.name))continue;
       const rel=[...p,e.name].join('/');
       if(e.isDirectory()){if(root.kind!=='smp'||p.length||['config','plugins','world','world_nether','world_the_end'].includes(e.name))rows.push({name:e.name,kind:'directory'});continue;}
       if(!e.isFile()||!supported(root,rel))continue;
       const s=await fs.lstat(a.anchor+'/'+e.name);if(s.isFile()&&s.nlink===1&&s.size<=FILE_LIMIT)rows.push({name:e.name,kind:'file',size:s.size,modifiedAt:new Date(s.mtimeMs).toISOString(),editable:mayWrite(root,rel)&&TEXT.test(rel),writable:mayWrite(root,rel)});
     }await assertAnchor(a);return {path:relative,root:{id:root.id,label:root.label,kind:root.kind,mode:root.mode,allowHtml:root.allowHtml},entries:rows,truncated:rows.length===MAX_ITEMS};
   }finally{await a.dir.close();}
 }
 async function open(id,relative){
   const root=await rootFor(id),p=split(relative,false);if(!supported(root,relative))deny('PERMISSION_DENIED','File type is outside the approved file scope.');
   const a=await openDirectory(root.path,p.slice(0,-1));let f;try{
     const name=p.at(-1);await assertAnchor(a);f=await fs.open(a.anchor+'/'+name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
     const s=await f.stat();if(!s.isFile()||s.nlink!==1||s.size>FILE_LIMIT)deny('PERMISSION_DENIED','File is not a bounded regular file.');
     const buffer=Buffer.alloc(s.size+1),{bytesRead}=await f.read(buffer,0,buffer.length,0);if(bytesRead!==s.size)deny('CONFLICT','File changed while reading.');
     await assertAnchor(a);if(await fs.realpath('/proc/self/fd/'+f.fd)!==path.join(a.wanted,name))deny('CONFLICT','File changed while reading.');
     const data=buffer.subarray(0,bytesRead),parsed=content(root,relative,data);return {root,p,a,f,s,data,version:hash(data),...parsed};
    }catch(e){await f?.close().catch(()=>{});await a.dir.close();if(e.code==='ENOENT')deny('NOT_FOUND','File not found.');if(e.code==='ELOOP')deny('PERMISSION_DENIED','Linked files are not supported.');throw e;}
 }
 async function close(opened){await opened.f.close();await opened.a.dir.close();}
 async function read(id,relative){const x=await open(id,relative);try{return {path:relative,size:x.data.length,version:x.version,textual:x.textual,text:x.text,editable:mayWrite(x.root,relative)&&x.textual,writable:mayWrite(x.root,relative)};}finally{await close(x);}}
 async function download(id,relative){const x=await open(id,relative);try{return {name:x.p.at(-1),bytes:x.data};}finally{await close(x);}}
 async function save(id,relative,body,audit){
   if(body?.confirmation!=='save-file'||!/^([a-f0-9]{64})$/.test(body?.version||'')||typeof body.text!=='string')deny('VALIDATION_ERROR','Confirm the file and its current revision.');
   const x=await open(id,relative);let temp;try{
     if(!mayWrite(x.root,relative)||!x.textual)deny('PERMISSION_DENIED','This file is not editable.');if(x.version!==body.version)deny('CONFLICT','File changed. Reload before saving.');
     const b=Buffer.from(body.text);content(x.root,relative,b);await audit({action:'save-host-file',root:id,path:relative});
     temp='.trycord-write-'+crypto.randomUUID();const newFile=await fs.open(x.a.anchor+'/'+temp,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,x.s.mode&0o666);try{await newFile.writeFile(b);await newFile.sync();}finally{await newFile.close();}
     const current=await open(id,relative);try{if(current.version!==x.version||current.s.ino!==x.s.ino||current.s.dev!==x.s.dev)deny('CONFLICT','File changed during save.');}finally{await close(current);}
     await assertAnchor(x.a);await fs.rename(x.a.anchor+'/'+temp,x.a.anchor+'/'+x.p.at(-1));temp=null;await x.a.dir.sync();return {saved:true,version:hash(b)};
   }finally{if(temp)await fs.unlink(x.a.anchor+'/'+temp).catch(()=>{});await close(x);}
 }
 async function upload(id,relative,filename,bytes,confirmation,audit){
   if(confirmation!=='upload-file'||!Buffer.isBuffer(bytes)||bytes.length>FILE_LIMIT||!SEGMENT.test(filename)||BAD.test(filename)||filename==='.'||filename==='..')deny('VALIDATION_ERROR','Confirm upload of one bounded file.');
   const root=await rootFor(id),p=split(relative),target=[...p,filename].join('/');if(!mayWrite(root,target))deny('PERMISSION_DENIED','Upload not permitted for this root or file type.');
   content(root,target,bytes);await audit({action:'upload-host-file',root:id,path:target});
   const a=await openDirectory(root.path,p);let f,temp='.trycord-upload-'+crypto.randomUUID();try{
     f=await fs.open(a.anchor+'/'+temp,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o644);await f.writeFile(bytes);await f.sync();await f.close();f=null;await assertAnchor(a);
     await fs.link(a.anchor+'/'+temp,a.anchor+'/'+filename);await a.dir.sync();return {uploaded:true,path:target,version:hash(bytes)};
   }catch(e){if(e.code==='EEXIST')deny('CONFLICT','A file already exists. Uploads never overwrite.');throw e;}finally{await f?.close().catch(()=>{});await fs.unlink(a.anchor+'/'+temp).catch(()=>{});await a.dir.close();}
 }
 async function mkdir(id,relative,body,audit){
   if(body?.confirmation!=='create-directory'||typeof body.name!=='string'||!SEGMENT.test(body.name)||BAD.test(body.name))deny('VALIDATION_ERROR','Confirm a simple directory name.');
   const root=await rootFor(id),p=split(relative);if(root.mode!=='write'||root.kind!=='wiki')deny('PERMISSION_DENIED','Root is read-only.');const target=[...p,body.name].join('/');split(target,false);await audit({action:'create-host-directory',root:id,path:target});
   const a=await openDirectory(root.path,p);try{await assertAnchor(a);await fs.mkdir(a.anchor+'/'+body.name,{mode:0o755});await a.dir.sync();return {created:true,path:target};}catch(e){if(e.code==='EEXIST')deny('CONFLICT','Directory already exists.');throw e;}finally{await a.dir.close();}
 }
 async function remove(id,relative,body,audit){
   if(body?.confirmation!=='delete-file'||!(/^[a-f0-9]{64}$/).test(body?.version||''))deny('VALIDATION_ERROR','Confirm exact file revision for permanent deletion.');
   const x=await open(id,relative);try{if(!mayWrite(x.root,relative))deny('PERMISSION_DENIED','Root or file is read-only.');if(x.version!==body.version)deny('CONFLICT','File changed. Reload before deletion.');await audit({action:'delete-host-file',root:id,path:relative});const fresh=await open(id,relative);try{if(fresh.version!==x.version||fresh.s.ino!==x.s.ino||fresh.s.dev!==x.s.dev)deny('CONFLICT','File changed during deletion.');}finally{await close(fresh);}await assertAnchor(x.a);const s=await fs.lstat(x.a.anchor+'/'+x.p.at(-1));if(s.ino!==x.s.ino||s.dev!==x.s.dev)deny('CONFLICT','File changed during deletion.');await fs.unlink(x.a.anchor+'/'+x.p.at(-1));await x.a.dir.sync();return {deleted:true};}finally{await close(x);}
 }
 return {roots,list,read,download,save,upload,mkdir,remove};
}
module.exports={createHostFiles,FILE_LIMIT,TEXT_LIMIT};
