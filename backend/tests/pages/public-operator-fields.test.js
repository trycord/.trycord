const test = require('node:test');
const assert = require('node:assert/strict');
const {startInstance,registerUser} = require('../helpers/instance');

test('published policy neutralizes explicit private draft prompts, not configured text', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'policy_owner'}});
  t.after(() => instance.stop());
  const owner = await registerUser(instance,'policy_owner');
  const blocks = [
    {type:'paragraph',text:'OPERATOR: configure recovery contact'},
    {type:'paragraph',text:'Registered operator: Pine Studio. Support hours: [OPERATOR: enter support schedule]'},
    {type:'paragraph',text:'Operator: Example Real Name'},
    {type:'code',text:'OPERATOR: this is literal code'},
  ];
  const url='/api/admin/pages/privacy';
  assert.equal((await owner.put(url,{title:'Privacy Policy',body:blocks})).status,200);
  assert.equal((await owner.post(url+'/publish',{confirm:'privacy'})).status,200);
  const html=await (await fetch(instance.baseUrl+'/privacy')).text();
  assert.match(html,/Not published for this instance/);
  assert.match(html,/Registered operator: Pine Studio\. Support hours: Not published for this instance/);
  assert.match(html,/Operator: Example Real Name/);
  assert.match(html,/OPERATOR: this is literal code/);
  assert.doesNotMatch(html,/configure recovery contact|enter support schedule/);
  const stored=await owner.get(url);
  assert.equal(stored.data.published[0].text,blocks[0].text);
  const preview=await owner.put(url,{preview:true,body:blocks});
  assert.match(preview.data.html,/OPERATOR: configure recovery contact/);
});

test('split public site reads only published content, including after a new draft and unpublish', async t => {
  const instance = await startInstance({env:{ADMIN_USERNAMES:'policy_owner'}});
  t.after(() => instance.stop());
  const owner = await registerUser(instance,'policy_owner');
  const admin = '/api/admin/pages/privacy';
  const publicUrl = instance.baseUrl + '/api/pages/published/privacy';
  const read = async () => (await fetch(publicUrl)).json();
  assert.deepEqual(await read(), {html:null});
  await owner.put(admin, {body:[{type:'paragraph',text:'Approved policy.'}]});
  assert.deepEqual(await read(), {html:null});
  await owner.post(admin + '/publish', {confirm:'privacy'});
  assert.match((await read()).html, /Approved policy/);
  await owner.put(admin, {body:[{type:'paragraph',text:'PRIVATE UNPUBLISHED DRAFT'}]});
  assert.doesNotMatch((await read()).html, /PRIVATE UNPUBLISHED DRAFT/);
  assert.match((await read()).html, /Approved policy/);
  await owner.post(admin + '/unpublish');
  assert.deepEqual(await read(), {html:null});
  assert.equal((await fetch(instance.baseUrl+'/api/pages/published/unknown')).status, 404);
});
