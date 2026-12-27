'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const f=require('../../src/services/smp-files');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'smp-files-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.mkdir(path.join(root,'plugins','CoreProtect'),{recursive:true});await fs.writeFile(path.join(root,'server.properties'),'# Test\r\nmotd=Trycord\r\nmax-players=10\r\nonline-mode=true\r\nrcon.password=private\r\n');return root;}
test('structured properties omit credentials and protect host-managed settings; preserve unchanged contents',async t=>{
 const root=await fixture(t),read=await f.readProperties(root);
 assert.equal(JSON.stringify(read).includes('private'),false);
 assert.equal(read.fields.find(x=>x.key==='online-mode').editable,false);
 await assert.rejects(f.writeProperties(root,{version:read.version,changes:{'online-mode':'false'}}),{code:'VALIDATION_ERROR'});
 await assert.rejects(f.writeProperties(root,{version:read.version,changes:{'max-players':'99999'}}),{code:'VALIDATION_ERROR'});
 const next=await f.writeProperties(root,{version:read.version,changes:{'max-players':'20'}});
 assert.equal(next.changed,true);assert.match(await fs.readFile(path.join(root,'server.properties'),'utf8'),/max-players=20\r\nonline-mode=true\r\nrcon.password=private/);
 await assert.rejects(f.writeProperties(root,{version:read.version,changes:{motd:'stale'}}),{code:'CONFLICT'});
});
test('raw config editing rejects credentials, invalid YAML, path traversal and symlink targets',async t=>{
 const root=await fixture(t),id='plugins/CoreProtect/config.yml',file=path.join(root,id);
 await fs.writeFile(file,'enabled: true\nrate: 5\n');
 const read=await f.readRaw(root,id);
 await assert.rejects(f.writeRaw(root,{id,version:read.version,text:'password: abc\n'}),{code:'PERMISSION_DENIED'});
 await assert.rejects(f.writeRaw(root,{id,version:read.version,text:'a: [\n'}),{code:'VALIDATION_ERROR'});
 await assert.rejects(f.readRaw(root,'../secret.yml'),{code:'VALIDATION_ERROR'});
 await assert.rejects(f.readRaw(root,'plugins/CoreProtect/../../server.properties'),{code:'VALIDATION_ERROR'});
 await f.writeRaw(root,{id,version:read.version,text:'enabled: false\nrate: 6\n'});
 assert.equal((await f.readRaw(root,id)).text,'enabled: false\nrate: 6\n');
 await fs.symlink(path.join(root,'server.properties'),path.join(root,'plugins/CoreProtect/link.yml'));
 await assert.rejects(f.readRaw(root,'plugins/CoreProtect/link.yml'),{code:'PERMISSION_DENIED'});
 await fs.writeFile(path.join(root,'plugins/CoreProtect/secret.yml'),'access-token: example\n');
 await assert.rejects(f.readRaw(root,'plugins/CoreProtect/secret.yml'),{code:'PERMISSION_DENIED'});
});
test('plugin inventory and player lists expose names only and ignore linked plugin files',async t=>{
 const root=await fixture(t);
 await fs.writeFile(path.join(root,'plugins/example.jar'),'fake');
 await fs.symlink(path.join(root,'server.properties'),path.join(root,'plugins/link.jar'));
 await fs.writeFile(path.join(root,'whitelist.json'),JSON.stringify([{name:'Player',uuid:'hidden',ip:'hidden'}]));
 assert.deepEqual(await f.pluginInventory(root),[{name:'example.jar',installed:true}]);
 assert.deepEqual(await f.playerLists(root),{whitelist:[{name:'Player'}],banned:[],operators:[]});
});
