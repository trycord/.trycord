'use strict';
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),yauzl=require('yauzl'),{parseDocument}=require('yaml');
const {openDirectory,assertAnchor}=require('./smp-files');
const LIMIT=16*1024*1024,MAX_FILES=8,MAX_AGE=60*60*1000;
const STAGE='.trycord-plugin-stage',BACKUP='.trycord-plugin-backup';
const deny=(code,message)=>{throw {code,message};};
const idPattern=/^[a-f0-9]{32}$/;
const jarPattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.jar$/i;
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function inspect(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<32||bytes.length>LIMIT)deny('VALIDATION_ERROR','Upload a JAR no larger than 16 MiB.');
  return new Promise((resolve,reject)=>{
    yauzl.fromBuffer(bytes,{lazyEntries:true,strictFileNames:true,validateEntrySizes:true},(error,zip)=>{
      if(error)return reject({code:'VALIDATION_ERROR',message:'Invalid JAR archive.'});
      let settled=false,entries=0,total=0,descriptor=null,hasClass=false;const names=new Set();
      function fail(message){if(!settled){settled=true;zip.close();reject({code:'VALIDATION_ERROR',message});}}
      zip.on('error',()=>fail('Invalid JAR archive.'));
      zip.on('entry',entry=>{
        const name=entry.fileName;
        if(++entries>12000||(total+=entry.uncompressedSize)>512*1024*1024||name.length>500||name.startsWith('/')||name.includes('\\')||name.split('/').includes('..')||names.has(name)||entry.generalPurposeBitFlag&1)return fail('Archive has unsafe, duplicate, encrypted or oversized entries.');
        // Unix symlinks are not useful in Paper plugins.
        if(((entry.externalFileAttributes>>>16)&0o170000)===0o120000)return fail('Archive contains a symbolic link.');
        names.add(name);hasClass||=name.endsWith('.class');
        if(!['plugin.yml','paper-plugin.yml'].includes(name)){zip.readEntry();return;}
        if(entry.uncompressedSize>64*1024)return fail('Plugin descriptor is oversized.');
        zip.openReadStream(entry,(err,stream)=>{
          if(err)return fail('Plugin descriptor is unreadable.');let n=0,parts=[];
          stream.on('data',chunk=>{n+=chunk.length;if(n>64*1024){stream.destroy();fail('Plugin descriptor is oversized.');}else parts.push(chunk);});
          stream.on('error',()=>fail('Invalid plugin descriptor.'));
          stream.on('end',()=>{if(settled)return;try{
            const doc=parseDocument(Buffer.concat(parts).toString('utf8'),{uniqueKeys:true,strict:true});
            if(doc.errors.length||doc.warnings.length)throw Error();
            const value=doc.toJS({maxAliasCount:10});
            if(!value||typeof value.name!=='string'||!/^[A-Za-z0-9_. -]{1,80}$/.test(value.name)||typeof value.main!=='string'||!/^[A-Za-z_$][A-Za-z0-9_$.]{2,180}$/.test(value.main))throw Error();
            const version=String(value.version||'unknown');if(!/^[A-Za-z0-9_.+ -]{1,80}$/.test(version))throw Error();
            if(descriptor&&descriptor.name!==value.name)throw Error();descriptor={name:value.name,version,descriptor:name};
          }catch{return fail('Invalid Paper plugin metadata.');}zip.readEntry();});
        });
      });
      zip.on('end',()=>{if(settled)return;if(!descriptor||!hasClass)return fail('JAR does not contain a Paper plugin descriptor and Java class.');settled=true;resolve({...descriptor,entries,size:bytes.length,sha256:digest(bytes)});});
      zip.readEntry();
    });
  });
}
async function privateDir(root,name){
  const a=await openDirectory(root);
  try{await fs.mkdir(a.anchor+'/'+name,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});await assertAnchor(a);}finally{await a.dir.close();}
  const opened=await openDirectory(root,[name]);const s=await opened.dir.stat();
  if(s.uid!==process.getuid()||(s.mode&0o077)!==0){await opened.dir.close();deny('PERMISSION_DENIED','Private plugin staging storage has unsafe permissions.');}
  return opened;
}
async function readBinary(a,name,cap=LIMIT){
 let f;try{await assertAnchor(a);f=await fs.open(a.anchor+'/'+name,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 const s=await f.stat();if(!s.isFile()||s.nlink!==1||s.size>cap)deny('PERMISSION_DENIED','Plugin file is not a bounded regular file.');
 const b=Buffer.alloc(s.size+1),{bytesRead}=await f.read(b,0,b.length,0);if(bytesRead!==s.size)deny('CONFLICT','Plugin file changed while reading.');
 await assertAnchor(a);if(await fs.realpath('/proc/self/fd/'+f.fd)!==path.join(a.wanted,name))deny('CONFLICT','Plugin file changed while reading.');return b.subarray(0,bytesRead);
 }finally{await f?.close().catch(()=>{});}
}
async function create(a,name,b){let f;try{await assertAnchor(a);f=await fs.open(a.anchor+'/'+name,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);await f.writeFile(b);await f.sync();await assertAnchor(a);}catch(e){if(f)await fs.unlink(a.anchor+'/'+name).catch(()=>{});throw e;}finally{await f?.close().catch(()=>{});}}
function createPluginStaging({clock=()=>Date.now()}={}){
 const staged=new Map();let busy=false;
 function prune(){for(const [id,item] of staged)if(clock()-item.at>MAX_AGE)staged.delete(id);}
 function list(){prune();return [...staged.values()].map(({root,actor,...safe})=>safe);}
 async function stage(root,filename,bytes,actor){
   if(busy)deny('CONFLICT','Another plugin operation is already in progress.');
   if(typeof filename!=='string'||!jarPattern.test(filename))deny('VALIDATION_ERROR','Use a simple .jar filename.');
   busy=true;let a;try{
     prune();const metadata=await inspect(bytes);a=await privateDir(root,STAGE);
     const items=await fs.readdir(a.anchor);for(const n of items){if(!/^[a-f0-9]{32}\.jar$/.test(n))continue;const s=await fs.lstat(a.anchor+'/'+n);if(s.isFile()&&clock()-s.mtimeMs>MAX_AGE)await fs.unlink(a.anchor+'/'+n);}
     const remaining=(await fs.readdir(a.anchor)).filter(n=>/^[a-f0-9]{32}\.jar$/.test(n));
     if(remaining.length>=MAX_FILES)deny('QUOTA_EXCEEDED','Staging is full. Remove or let old uploads expire.');
     const id=crypto.randomBytes(16).toString('hex');await create(a,id+'.jar',bytes);await a.dir.sync();
     const entry={id,filename,...metadata,at:clock(),root,actor};staged.set(id,entry);const {root:_,actor:__,...safe}=entry;return safe;
   }finally{await a?.dir.close().catch(()=>{});busy=false;}
 }
 async function install(root,body,verify){
   if(busy)deny('CONFLICT','Another plugin operation is already in progress.');
   if(body?.confirmation!=='install-plugin'||!idPattern.test(body?.id||'')||!/^[a-f0-9]{64}$/.test(body?.sha256||''))deny('VALIDATION_ERROR','Confirm the staged plugin and its SHA-256 digest.');
   prune();const entry=staged.get(body.id);if(!entry||entry.root!==root||entry.sha256!==body.sha256)deny('NOT_FOUND','Staged plugin or digest is no longer available.');
   busy=true;let a,p,b,temp;try{
     a=await privateDir(root,STAGE);p=await openDirectory(root,['plugins']);const filename=entry.filename;
     const bytes=await readBinary(a,entry.id+'.jar');if(digest(bytes)!==entry.sha256)deny('CONFLICT','Staged JAR changed.');
     const names=await fs.readdir(p.anchor);const match=names.find(n=>n.toLowerCase()===filename.toLowerCase());
     if(match&&match!==filename)deny('CONFLICT','Another plugin uses a case-insensitive matching filename.');
     let backup=null,old=null;
     if(match){
       if(body.replace!==true)deny('CONFLICT','Plugin filename exists. Explicitly confirm replacement.');
       old=await readBinary(p,filename);b=await privateDir(root,BACKUP);
       const files=await fs.readdir(b.anchor);if(files.length>=16)deny('QUOTA_EXCEEDED','Plugin backup limit reached; clean old backups locally.');
       backup=entry.id+'-'+filename;await create(b,backup,old);await b.dir.sync();
     }
     await verify();temp='.trycord-install-'+entry.id;await create(p,temp,bytes);
     await verify();await assertAnchor(p);
     if(match){const current=await readBinary(p,filename);if(digest(current)!==digest(old))deny('CONFLICT','Installed plugin changed during replacement.');await fs.rename(p.anchor+'/'+temp,p.anchor+'/'+filename);}
     else{await fs.link(p.anchor+'/'+temp,p.anchor+'/'+filename);}
     await p.dir.sync();await fs.unlink(p.anchor+'/'+temp).catch(()=>{});temp=null;
     await fs.unlink(a.anchor+'/'+entry.id+'.jar').catch(()=>{});staged.delete(entry.id);
     return {installed:true,filename,sha256:entry.sha256,backupCreated:!!backup,restartRequired:true};
   }catch(e){if(e?.code==='EEXIST')deny('CONFLICT','Plugin file appeared during install.');if(e?.code&&['VALIDATION_ERROR','CONFLICT','PERMISSION_DENIED','NOT_FOUND','QUOTA_EXCEEDED','FEATURE_DISABLED'].includes(e.code))throw e;deny('CONFLICT','Plugin installation could not be completed safely. Check local storage.');}
   finally{if(temp&&p)await fs.unlink(p.anchor+'/'+temp).catch(()=>{});await Promise.all([a,p,b].map(x=>x?.dir.close().catch(()=>{})));busy=false;}
 }
 return {list,stage,install};
}
module.exports={LIMIT,inspect,createPluginStaging};
