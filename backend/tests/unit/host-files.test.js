'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {createHostFiles}=require('../../src/services/host-files');
async function fixture(t){const home=await fs.mkdtemp(path.join(os.tmpdir(),'host-files-'));t.after(()=>fs.rm(home,{recursive:true,force:true}));const wiki=path.join(home,'wiki');await fs.mkdir(wiki);await fs.writeFile(path.join(wiki,'index.html'),'<h1>Wiki</h1>');await fs.writeFile(path.join(wiki,'guide.md'),'Public guide');await fs.writeFile(path.join(wiki,'secret.txt'),'password=hidden');await fs.writeFile(path.join(home,'outside.txt'),'outside');await fs.symlink(path.join(home,'outside.txt'),path.join(wiki,'link.txt'));
 const env={TRYCORD_HOST_FILES_ENABLED:'true',TRYCORD_HOST_FILES_ROOTS:JSON.stringify([{id:'wiki',label:'Wiki',kind:'wiki',mode:'write',path:wiki,allowHtml:true}])};return {home,wiki,env,svc:createHostFiles({home,env})};}
test('host roots require opt-in and explicit mode, lists omit absolute path, unsafe roots and secrets',async t=>{
 const {home,wiki,env,svc}=await fixture(t);assert.equal(JSON.stringify(await svc.roots()).includes(wiki),false);
 await assert.rejects(createHostFiles({home,env:{}}).roots(),{code:'FEATURE_DISABLED'});
 const list=await svc.list('wiki');assert.equal(list.entries.some(e=>e.name==='link.txt'),false);
 await assert.rejects(svc.read('wiki','../outside.txt'),{code:'PERMISSION_DENIED'});
 await assert.rejects(svc.read('wiki','link.txt'),{code:'PERMISSION_DENIED'});
 await assert.rejects(svc.read('wiki','secret.txt'),{code:'PERMISSION_DENIED'});
 env.TRYCORD_HOST_FILES_ROOTS=JSON.stringify([{id:'bad',label:'Bad',kind:'wiki',mode:'write',path:home}]);await assert.rejects(svc.roots(),{code:'FEATURE_DISABLED'});
});
test('wiki writes are versioned, atomic, audited and bounded; upload never overwrites; deletion requires exact revision',async t=>{
 const {wiki,svc}=await fixture(t),audits=[],audit=async d=>audits.push(d);
 const file=await svc.read('wiki','index.html');
 await assert.rejects(svc.save('wiki','index.html',{confirmation:'save-file',version:'a'.repeat(64),text:'new'},audit),{code:'CONFLICT'});
 await svc.save('wiki','index.html',{confirmation:'save-file',version:file.version,text:'<h1>Changed</h1>'},audit);
 assert.equal(await fs.readFile(path.join(wiki,'index.html'),'utf8'),'<h1>Changed</h1>');
 await svc.mkdir('wiki','',{confirmation:'create-directory',name:'images'},audit);
 await svc.upload('wiki','images','readme.txt',Buffer.from('Public'), 'upload-file',audit);
 await assert.rejects(svc.upload('wiki','images','readme.txt',Buffer.from('Overwrite'),'upload-file',audit),{code:'CONFLICT'});
 await assert.rejects(svc.upload('wiki','images','evil.sh',Buffer.from('echo bad'),'upload-file',audit),{code:'PERMISSION_DENIED'});
 await assert.rejects(svc.upload('wiki','images','fake.png',Buffer.from('<script>'),'upload-file',audit),{code:'VALIDATION_ERROR'});
 const next=await svc.read('wiki','images/readme.txt');assert.equal(next.text,'Public');assert.equal((await svc.download('wiki','images/readme.txt')).bytes.toString(),'Public');
 await svc.remove('wiki','images/readme.txt',{confirmation:'delete-file',version:next.version},audit);
 assert.equal((await svc.list('wiki','images')).entries.length,0);assert.ok(audits.length>=4);
});
test('deployment roots cannot write, code is excluded and unsafe wiki root markers prevent editing',async t=>{
 const {home,wiki,env,svc}=await fixture(t);env.TRYCORD_HOST_FILES_ROOTS=JSON.stringify([{id:'wiki',label:'Read',kind:'deployment',mode:'read',path:wiki}]);
 const file=await svc.read('wiki','index.html');assert.equal(file.editable,false);await assert.rejects(svc.save('wiki','index.html',{confirmation:'save-file',version:file.version,text:'new'},async()=>{}),{code:'PERMISSION_DENIED'});
 await fs.writeFile(path.join(wiki,'package.json'),'{}');env.TRYCORD_HOST_FILES_ROOTS=JSON.stringify([{id:'wiki',label:'Wiki',kind:'wiki',mode:'write',path:wiki}]);await assert.rejects(svc.list('wiki'),{code:'PERMISSION_DENIED'});
 assert.equal(JSON.stringify(await svc.roots()).includes(home),false);
});
