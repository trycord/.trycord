const test = require('node:test');
const assert = require('node:assert/strict');
const html = require('../../src/services/customPageHtml');
const content = require('../../src/services/pageContent');
const {startInstance,registerUser} = require('../helpers/instance');
const block = {type:'custom-html', html:'<section class="grid"><h2>Support resources</h2><details><summary>FAQ</summary><p>Answers</p></details><a href="/app/support/tickets#support-appeals">Appeal</a><table><tr><th scope="col">Status</th></tr><tr><td>Open</td></tr></table></section>', css:'.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--tc-space-4)} @media (max-width:500px){.grid{grid-template-columns:1fr}}',height:480};
test('passive custom markup, responsive CSS and isolated document',()=>{
  assert.deepEqual(html.normalise(block),block);
  const doc = html.documentFor(block);
  assert.match(doc,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(doc,/<details><summary>FAQ/);
  assert.match(doc,/target="_blank" rel="noopener noreferrer"/);
  assert.match(doc,/default-src 'none'/);
  assert.match(html.render(block),/sandbox="allow-popups allow-popups-to-escape-sandbox"/);
  assert.match(content.toHtml([{type:'code',language:'html',text:'<h2>Not rendered</h2>'}]),/&lt;h2&gt;Not rendered/);
});
test('rejects executable markup, unsafe links, external CSS resources and disruptive properties',()=>{
  for (const payload of ['<script>alert(1)</script>', '<p onclick="alert(1)">X</p>', '<form><input name="password"></form>', '<svg><script>1</script></svg>', '<iframe src="https://evil.test"></iframe>', '<a href="java&#x09;script:alert(1)">X</a>', '<a href="//evil.test">X</a>', '<img src="https://evil.test">', '<meta http-equiv="refresh" content="0;url=https://evil.test">']) {
    assert.throws(()=>html.normalise({...block,html:payload}), /Custom HTML/);
  }
  for(const css of ['p{background:url(https://evil.test)}','@import "https://evil.test";','p{position:fixed}','p{width:expression(alert(1))}','</style><script>1</script>','p{--a:url(https://evil.test);background:var(--a)}','p{color:red!important}']) {
    assert.throws(()=>html.normalise({...block,css}), /Custom HTML/);
  }
});
test('administrator draft, preview, publication and anonymous public read are distinct',async t=>{
  const instance=await startInstance({env:{ADMIN_USERNAMES:'canvas_owner'}});
  t.after(()=>instance.stop());
  const owner=await registerUser(instance,'canvas_owner'), member=await registerUser(instance,'canvas_member');
  const route='/api/admin/pages/support', published=instance.baseUrl+'/api/pages/published/support';
  const base=(await owner.get(route)).data;
  const preview=await owner.put(route,{preview:true,body:[block]});
  assert.equal(preview.status,200);
  assert.match(preview.data.html,/page-custom-html/);
  assert.deepEqual((await owner.get(route)).data.draft,base.draft);
  assert.equal((await member.put(route,{body:[block]})).status,403);
  const rejected=await owner.put(route,{body:[{...block,html:'<script>1</script>'}]});
  assert.equal(rejected.status,400);
  assert.equal((await owner.put(route,{body:[block,{type:'code',text:'<h2>Source only</h2>',language:'html'}]})).status,200);
  assert.deepEqual(await (await fetch(published)).json(),{html:null});
  assert.equal((await owner.post(route+'/publish',{confirm:'support'})).status,200);
  const result=await (await fetch(published)).json();
  assert.match(result.html,/page-custom-html/);
  assert.match(result.html,/&lt;h2&gt;Source only/);
  assert.equal((await owner.put(route,{body:[{...block,html:'<p>Private changed draft</p>'}]})).status,200);
  assert.deepEqual(await (await fetch(published)).json(),result);
  assert.deepEqual((await owner.get(route)).data.published[0],block);
});
