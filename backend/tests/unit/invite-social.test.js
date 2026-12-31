const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fake={row:null, media:null, sql:[], args:[]};
function stub(module,exports){const id=require.resolve(module);require.cache[id]={id,filename:id,loaded:true,exports};}
stub('../../src/db',{get:async(sql,args)=>{fake.sql.push(sql);fake.args.push(args);return fake.row;}});
stub('../../src/services/memberships',{});
stub('../../src/util',{now:()=>'',uuid:()=>''});
stub('../../src/services/uploads',{MAX_SIZE:8*1024*1024,serverMedia:async id=>{assert.equal(id,'sv-a123');return fake.media;},openServerMedia:row=>row});
const social=require('../../src/services/inviteSocial');
const html=require('../../src/services/inviteSocialHtml');
const valid={id:'a',name:'Trycord test',description:'The community',member_count:3,uses:0,revoked:0,max_uses:null,expires_at:null,icon_url:'/api/servers/media/sv-a123',banner_url:'/api/servers/media/sv-b456'};
test('public metadata minimal, only exact valid invite code and eligible discovery rows',async()=>{
 fake.row=valid;fake.sql=[];fake.args=[];
 assert.deepEqual(await social.metadata('abc'),{name:'Trycord test',description:'The community',memberCount:3,icon:true,banner:true});
 assert.match(fake.sql[0],/is_public = 1 AND s.is_discoverable = 1 AND s.enforcement_state IS NULL/);
 assert.deepEqual(fake.args,[['ABC']]);
 assert.equal(await social.metadata('a/b'),null);assert.equal(fake.sql.length,1);
 for(const row of [null,{...valid,revoked:1},{...valid,expires_at:'2000-01-01'},{...valid,max_uses:1,uses:1}]){fake.row=row;assert.equal(await social.metadata('abc'),null);}
});
test('public media resolves only the current invite-scoped image, checks owner, MIME, kind and size',async()=>{
 fake.row=valid;fake.media={server_id:'a',kind:'icon',mime:'image/png',size:128};
 assert.equal((await social.image('abc','icon')).open(),fake.media);
 assert.equal(await social.image('abc','sv-a123'),null);
 for(const patch of [{server_id:'other'},{kind:'emoji'},{mime:'text/html'},{size:9*1024*1024}]){
   fake.media={server_id:'a',kind:'icon',mime:'image/png',size:128,...patch};
   assert.equal(await social.image('abc','icon'),null);
 }
 fake.media={server_id:'a',kind:'icon',mime:'image/png',size:128};
 fake.row={...valid,icon_url:'https://example.com/sv-a123'};
 assert.equal(await social.image('abc','icon'),null);
 fake.row={...valid,revoked:1};assert.equal(await social.image('abc','icon'),null);
});
const shell='<html><head><title>Old</title><meta property="og:title" content="old"><meta name="twitter:image" content="old"></head><body><script src="/app/app.js"></script></body></html>';
const args={origin:'https://trycord.dev',path:'/app/invite/abc',apiBase:'https://api.trycord.dev',code:'ABC'};
test('server HTML carries real name, description, member count, both identity images and intact app shell',()=>{
 const rendered=html.injectInviteMeta(shell,{...args,info:{name:'A & B "<script>$&',description:'<img> $&',memberCount:37,icon:true,banner:true}});
 assert.match(rendered,/Join A &amp; B &quot;&lt;script&gt;\$&amp; on Trycord/);
 assert.match(rendered,/37 members · &lt;img&gt; \$&amp;/);
 assert.equal((rendered.match(/property="og:title"/g)||[]).length,1);
 assert.equal((rendered.match(/name="twitter:image"/g)||[]).length,1);
 assert.match(rendered,/https:\/\/api.trycord.dev\/api\/invites\/ABC\/social\/banner/);
 assert.match(rendered,/https:\/\/api.trycord.dev\/api\/invites\/ABC\/social\/icon/);
 assert.match(rendered,/<script src="\/app\/app.js"><\/script>/);
 assert.doesNotMatch(rendered,/<img>|<script>\$&/);
 assert.equal(html.codeFromPath('/invite/abc'), 'ABC');
 assert.equal(html.codeFromPath('/invite/abc/nope'),null);
});
test('unavailable preview contains no server identity and missing banner selects icon',()=>{
 let h=html.injectInviteMeta(shell,{...args,info:null});
 assert.match(h,/You’re invited to Trycord/);assert.doesNotMatch(h,/\/social\/|\/invite\/abc/);
 h=html.injectInviteMeta(shell,{...args,info:{name:'Only icon',banner:false,icon:true}});
 assert.match(h,/twitter:card" content="summary"/);assert.match(h,/\/social\/icon/);assert.doesNotMatch(h,/\/social\/banner/);
});
