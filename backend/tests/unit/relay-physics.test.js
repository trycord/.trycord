const { test } = require('node:test');
const assert = require('node:assert/strict');
const { physicsFor } = require('../../src/services/voice/relay-physics');

test('Auto honors the smaller of host and container RAM, and overrides are explicit', () => {
  const GiB=1024**3;
  assert.equal(physicsFor('auto',16*GiB,GiB),'lightweight');
  assert.equal(physicsFor('auto',16*GiB,4*GiB-1),'lightweight');
  assert.equal(physicsFor('auto',16*GiB,4*GiB),'enhanced');
  assert.equal(physicsFor('auto',2*GiB,4*GiB),'lightweight');
  assert.equal(physicsFor('auto',8*GiB,0),'enhanced');
  assert.equal(physicsFor('auto',NaN,0),'lightweight');
  assert.equal(physicsFor('lightweight',16*GiB,8*GiB),'lightweight');
  assert.equal(physicsFor('enhanced',16*GiB,GiB),'enhanced');
});
