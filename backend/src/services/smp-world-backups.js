'use strict';
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),tar=require('tar-stream'),zlib=require('node:zlib');
const {pipeline}=require('node:stream/promises'),{Transform,Readable,Writable}=require('node:stream');
const files=require('./smp-files');
const DIR='.trycord-world-backups',MAX_FILES=30000,MAX_TOTAL=1024**3,MAX_ARCHIVE=256*1024**2,MAX_BACKUPS=5;
const ARCHIVE=/^world-\d{8}T\d{6}Z-[a-f0-9]{16}\.tar\.gz$/;
const SAFE=/^[A-Za-z0-9_. -]{1,120}$/;
const deny=(code,message)=>{throw {code,message};};
async function storage(root,create=false){
 const a=await files.openDirectory(root);try{if(create)await fs.mkdir(a.anchor+'/'+DIR,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});await files.assertAnchor(a);}finally{await a.dir.close();}
 const b=await files.openDirectory(root,[DIR]),s=await b.dir.stat();if(s.uid!==process.getuid()||(s.mode&0o077)!==0){await b.dir.close();deny('PERMISSION_DENIED','Backup directory requires private owner permissions.');}return b;
}
async function backupList(root){
 let a;try{a=await storage(root);const list=[];for(const name of (await fs.readdir(a.anchor)).filter(x=>ARCHIVE.test(x)).slice(0,MAX_BACKUPS*3)){
  const s=await fs.lstat(a.anchor+'/'+name);if(s.isFile()&&s.nlink===1&&s.size<=MAX_ARCHIVE)list.push({id:name,size:s.size,createdAt:new Date(s.mtimeMs).toISOString()});
 }await files.assertAnchor(a);return list.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
 catch(e){if(e.code==='NOT_FOUND'||e.code==='ENOENT')return [];throw e;}finally{await a?.dir.close().catch(()=>{});}
}
async function worldManifest(root){
 const props=await files.readProperties(root),level=props.fields.find(x=>x.key==='level-name')?.value||'world';
 if(!/^[A-Za-z0-9][A-Za-z0-9_. -]{0,70}$/.test(level)||['plugins','config','logs','libraries','versions','cache','crash-reports'].includes(level.toLowerCase()))deny('VALIDATION_ERROR','World folder name is not supported by the backup manager.');
 const entries=[];let total=0;
 async function walk(parts,depth){
  if(depth>24)deny('QUOTA_EXCEEDED','World directory nesting exceeds backup limit.');
  const a=await files.openDirectory(root,parts);try{
   entries.push({name:parts.join('/'),parts,type:'directory',size:0});
   for(const name of await fs.readdir(a.anchor)){
    if(name==='session.lock')continue;
    if(!SAFE.test(name)||name==='.'||name==='..')deny('PERMISSION_DENIED','World contains an unsupported file name.');
    const s=await fs.lstat(a.anchor+'/'+name);if(s.isSymbolicLink()||(!s.isDirectory()&&!s.isFile())||s.isFile()&&s.nlink!==1)deny('PERMISSION_DENIED','World contains a linked or special file.');
    const segments=[...parts,name];if(s.isDirectory())await walk(segments,depth+1);
    else{total+=s.size;entries.push({name:segments.join('/'),parts:segments,type:'file',size:s.size,mtime:s.mtimeMs,ino:s.ino,dev:s.dev});}
    if(entries.length>MAX_FILES||total>MAX_TOTAL)deny('QUOTA_EXCEEDED','World exceeds the bounded backup file count or 1 GiB source limit.');
   }await files.assertAnchor(a);
  }finally{await a.dir.close();}
 }
 const main=await files.openDirectory(root,[level]);try{const metadata=await fs.lstat(main.anchor+'/level.dat');if(!metadata.isFile()||metadata.isSymbolicLink()||metadata.nlink!==1)deny('PERMISSION_DENIED','Configured folder is not a regular Minecraft world.');}finally{await main.dir.close();}
 await walk([level],0);
 for(const suffix of ['_nether','_the_end']){
   let exists=false;const a=await files.openDirectory(root);try{const s=await fs.lstat(a.anchor+'/'+level+suffix);if(!s.isDirectory()||s.isSymbolicLink())deny('PERMISSION_DENIED','World dimension folder is not a regular directory.');exists=true;}catch(e){if(e.code!=='ENOENT')throw e;}finally{await a.dir.close();}
   if(exists)await walk([level+suffix],0);
 }
 return {entries,total};
}
async function openWorldFile(root,row){
 const a=await files.openDirectory(root,row.parts.slice(0,-1));let f;
 try{
  const name=row.parts.at(-1);f=await fs.open(a.anchor+'/'+name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const s=await f.stat();if(!s.isFile()||s.nlink!==1||s.size!==row.size||s.ino!==row.ino||s.dev!==row.dev||s.mtimeMs!==row.mtime)deny('CONFLICT','World file changed during backup.');
  await files.assertAnchor(a);if(await fs.realpath('/proc/self/fd/'+f.fd)!==path.join(a.wanted,name))deny('CONFLICT','World file moved during backup.');
  return {a,f};
 }catch(e){await f?.close().catch(()=>{});await a.dir.close();throw e;}
}
function fileStream(handle,size){
 return Readable.from((async function*(){let position=0;while(position<size){const b=Buffer.alloc(Math.min(64*1024,size-position)),{bytesRead}=await handle.read(b,0,b.length,position);if(!bytesRead)deny('CONFLICT','File changed while streaming.');position+=bytesRead;yield b.subarray(0,bytesRead);}})());
}
function writeStream(handle){
 let position=0;return new Writable({write(chunk,_encoding,callback){(async()=>{let offset=0;while(offset<chunk.length){const {bytesWritten}=await handle.write(chunk,offset,chunk.length-offset,position);if(!bytesWritten)throw Error('short write');offset+=bytesWritten;position+=bytesWritten;}})().then(()=>callback(),callback);}});
}
async function createWorldBackup(root,verify,progress=()=>{}){
 let a,f,temp,pack,job;const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),10*60*1000);timer.unref?.();
 try{
  await verify();const manifest=await worldManifest(root);a=await storage(root,true);
  const names=await fs.readdir(a.anchor);for(const n of names){if(!/^\.partial-[a-f0-9]{24}$/.test(n))continue;const s=await fs.lstat(a.anchor+'/'+n);if(s.isFile()&&s.nlink===1&&Date.now()-s.mtimeMs>20*60*1000)await fs.unlink(a.anchor+'/'+n);}if(names.filter(n=>ARCHIVE.test(n)).length>=MAX_BACKUPS)deny('QUOTA_EXCEEDED','Keep at most five backups. Delete an old backup before creating another.');
  // The actual compressed output is capped; avoid filling the Pi's system disk.
  const space=await fs.statfs(a.anchor);if(Number(space.bavail)*Number(space.bsize)<Math.min(manifest.total,MAX_ARCHIVE)+128*1024**2)deny('QUOTA_EXCEEDED','Not enough free storage for a safe backup.');
  const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,''),id='world-'+stamp+'-'+crypto.randomBytes(8).toString('hex')+'.tar.gz';
  temp='.partial-'+crypto.randomBytes(12).toString('hex');f=await fs.open(a.anchor+'/'+temp,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  pack=tar.pack();let written=0;
  const cap=new Transform({transform(chunk,_enc,cb){written+=chunk.length;if(written>MAX_ARCHIVE)cb(Error('archive limit'));else cb(null,chunk);}});
  job=pipeline(pack,zlib.createGzip({level:1}),cap,writeStream(f),{signal:abort.signal});job.catch(()=>{});
  let done=0,lastVerification=Date.now();
  for(const row of manifest.entries){
    if(abort.signal.aborted)deny('CONFLICT','Backup timed out.');
    if(Date.now()-lastVerification>=5000){await verify();lastVerification=Date.now();}if(done%100===0)progress({files:done,total:manifest.entries.length});
    if(row.type==='directory')await new Promise((resolve,reject)=>pack.entry({name:row.name+'/',type:'directory',size:0,mode:0o700},e=>e?reject(e):resolve()));
    else{
      const current=await openWorldFile(root,row);try{
        const entry=pack.entry({name:row.name,size:row.size,mode:0o600,mtime:new Date(row.mtime)});
        await pipeline(fileStream(current.f,row.size),entry,{signal:abort.signal});
        const s=await current.f.stat();if(s.size!==row.size||s.mtimeMs!==row.mtime)deny('CONFLICT','World changed during backup.');
        await files.assertAnchor(current.a);
      }finally{await current.f.close().catch(()=>{});await current.a.dir.close();}
    }
    done++;
  }
  pack.finalize();await job;await verify();await files.assertAnchor(a);await f.sync();await f.close();f=null;
  await fs.link(a.anchor+'/'+temp,a.anchor+'/'+id);await fs.unlink(a.anchor+'/'+temp);temp=null;await a.dir.sync();return {id,size:written,createdAt:new Date().toISOString()};
 }catch(e){pack?.destroy();abort.abort();await job?.catch(()=>{});if(e?.code&&['CONFLICT','NOT_FOUND','VALIDATION_ERROR','PERMISSION_DENIED','QUOTA_EXCEEDED','FEATURE_DISABLED'].includes(e.code))throw e;deny('CONFLICT','World backup failed or exceeded its time/size limit. No partial archive was published.');}
 finally{clearTimeout(timer);await f?.close().catch(()=>{});if(temp&&a)await fs.unlink(a.anchor+'/'+temp).catch(()=>{});await a?.dir.close().catch(()=>{});}
}
async function openBackup(root,id){
 if(typeof id!=='string'||!ARCHIVE.test(id))deny('VALIDATION_ERROR','Invalid backup ID.');
 const a=await storage(root);let f;try{
  f=await fs.open(a.anchor+'/'+id,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);const s=await f.stat();
  if(!s.isFile()||s.nlink!==1||s.size>MAX_ARCHIVE)deny('PERMISSION_DENIED','Backup is not a bounded regular archive.');
  await files.assertAnchor(a);if(await fs.realpath('/proc/self/fd/'+f.fd)!==path.join(a.wanted,id))deny('CONFLICT','Backup changed.');
  return {a,f,size:s.size};
 }catch(e){await f?.close().catch(()=>{});await a.dir.close();if(e.code==='ENOENT')deny('NOT_FOUND','Backup not found.');if(e.code==='ELOOP')deny('PERMISSION_DENIED','Linked backups are not supported.');throw e;}
}
async function deleteBackup(root,id){
 const {a,f}=await openBackup(root,id);try{const before=await f.stat(),now=await fs.lstat(a.anchor+'/'+id);if(before.ino!==now.ino||before.dev!==now.dev)deny('CONFLICT','Backup changed.');await files.assertAnchor(a);await fs.unlink(a.anchor+'/'+id);await a.dir.sync();return {deleted:true};}finally{await f.close();await a.dir.close();}
}
module.exports={backupList,createWorldBackup,openBackup,deleteBackup,worldManifest,MAX_ARCHIVE,fileStream};
