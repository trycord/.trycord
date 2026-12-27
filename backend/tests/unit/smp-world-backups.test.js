'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib'),tar=require('tar-stream');
const test=require('node:test'),assert=require('node:assert/strict');
const {backupList,createWorldBackup,openBackup,deleteBackup,worldManifest}=require('../../src/services/smp-world-backups');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'smp-world-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(path.join(root,'world','region'),{recursive:true});await fs.writeFile(path.join(root,'server.properties'),'level-name=world\nrcon.password=secret\n');await fs.writeFile(path.join(root,'world','level.dat'),'level data');await fs.writeFile(path.join(root,'world','region','r.0.0.mca'),'chunk data');await fs.writeFile(path.join(root,'world','session.lock'),'not copied');await fs.mkdir(path.join(root,'plugins'));await fs.writeFile(path.join(root,'plugins','secrets.yml'),'secret');return root;}
async function unpack(buffer){return new Promise((resolve,reject)=>{const reader=tar.extract(),entries=new Map();reader.on('entry',(header,stream,next)=>{const parts=[];stream.on('data',p=>parts.push(p));stream.on('end',()=>{entries.set(header.name,Buffer.concat(parts).toString());next();});stream.resume();});reader.on('finish',()=>resolve(entries));reader.on('error',reject);reader.end(zlib.gunzipSync(buffer));});}
test('world-only archive contains level and chunks, excludes credentials and lock; download and delete are scoped',async t=>{
 const root=await fixture(t);assert.deepEqual(await backupList(root),[]);
 const result=await createWorldBackup(root,async()=>{});assert.match(result.id,/^world-/);assert.equal((await backupList(root)).length,1);
 const {a,f}=await openBackup(root,result.id);const bytes=await f.readFile();await f.close();await a.dir.close();const entries=await unpack(bytes);
 assert.equal(entries.get('world/level.dat'),'level data');assert.equal(entries.get('world/region/r.0.0.mca'),'chunk data');assert.equal(entries.has('world/session.lock'),false);assert.equal(entries.has('server.properties'),false);assert.equal(entries.has('plugins/secrets.yml'),false);
 await assert.rejects(openBackup(root,'../../server.properties'),{code:'VALIDATION_ERROR'});
 await deleteBackup(root,result.id);assert.deepEqual(await backupList(root),[]);
});
test('world manifest rejects symlinks, non-world directory and service changing during backup',async t=>{
 const root=await fixture(t);await fs.symlink(path.join(root,'server.properties'),path.join(root,'world','link.dat'));await assert.rejects(worldManifest(root),{code:'PERMISSION_DENIED'});await fs.unlink(path.join(root,'world','link.dat'));
 let checks=0;await assert.rejects(createWorldBackup(root,async()=>{if(++checks>1)throw {code:'CONFLICT',message:'running'};}),{code:'CONFLICT'});assert.deepEqual(await backupList(root),[]);
 await fs.writeFile(path.join(root,'server.properties'),'level-name=plugins\n');await assert.rejects(worldManifest(root),{code:'VALIDATION_ERROR'});
});
