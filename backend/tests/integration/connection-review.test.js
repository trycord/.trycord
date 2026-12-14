const assert = require('node:assert/strict');
const test = require('node:test');
const {startInstance,apiClient,registerUser} = require('../helpers/instance');

async function signup(instance, username, forwarded) {
  const response = await fetch(instance.baseUrl + '/api/auth/register', {
    method:'POST', headers:{'Content-Type':'application/json','X-Forwarded-For':forwarded},
    body:JSON.stringify({username,password:'correct-horse-battery',termsVersion:'1.0',privacyVersion:'1.0'}),
  });
  assert.equal(response.status,200);
  return response.json();
}

test('direct-mode clients cannot opt into connection review using a forged forwarding header', async t => {
  const instance = await startInstance({env:{TRUST_PROXY:'',REGISTRATION_REVIEW_CIDRS:'203.0.113.0/24, 2001:db8::/32'}});
  t.after(() => instance.stop());
  const accepted = await signup(instance,'review_nonmatch','203.0.113.5');
  assert.ok(accepted.token);
});

test('matching connection holds signup without a session and remains subject to ordinary explicit approval', async t => {
  const instance = await startInstance({env:{TRUST_PROXY:'',REGISTRATION_REVIEW_CIDRS:'',ADMIN_USERNAMES:'review_owner'}});
  t.after(() => instance.stop());
  const owner = await registerUser(instance,'review_owner');
  process.env.REGISTRATION_REVIEW_CIDRS='127.0.0.0/8, ::1/128';
  const accepted = await signup(instance,'review_pending','203.0.113.5');
  assert.deepEqual(accepted,{pendingApproval:true});
  const guest = apiClient(instance.baseUrl);
  const credentials = {username:'review_pending',password:'correct-horse-battery'};
  assert.equal((await guest.post('/api/auth/login',credentials)).data.error.code,'ACCOUNT_PENDING');
  assert.equal((await owner.get('/api/admin/me')).status,200);
  const pending = (await owner.get('/api/admin/approvals')).data.pending;
  assert.equal(pending.length,1);
  assert.equal(pending[0].reviewReason,'Connection policy');
  assert.equal(JSON.stringify(pending).includes('127.0.0.0'),false);
  assert.equal(JSON.stringify(pending).includes('203.0.113.5'),false);
  assert.equal((await guest.get('/api/admin/approvals')).status,401);
  assert.equal((await owner.post('/api/admin/users/'+pending[0].id+'/approve',{})).status,200);
  assert.ok((await guest.post('/api/auth/login',credentials)).data.token);
});
