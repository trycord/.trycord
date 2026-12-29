'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkDependencies, formatFailure, checkNative } = require('../../src/dependency-preflight');
const backend = path.resolve(__dirname, '../..');
test('valid runtime resolves all declared dependencies, not development dependencies', () => {
  const called = [];
  const result = checkDependencies({ resolve: name => called.push(name), nodeVersion: '24.0.0' });
  assert.equal(result.ok, true);
  assert.deepEqual(called, Object.keys(require('../../package.json').dependencies).sort());
});
test('reports missing YAML and other resolver errors in one pass; no raw exception or secret', () => {
  const result = checkDependencies({ resolve(name) { throw Object.assign(new Error('private data'), { code: name === 'yaml' ? 'MODULE_NOT_FOUND' : 'ERR_PACKAGE_PATH_NOT_EXPORTED' }); }, packages: ['yaml', 'express'], nodeVersion: '24.0.0' });
  assert.deepEqual(result.unavailable, [{name:'express',code:'unresolvable'},{name:'yaml',code:'missing'}]);
  assert.match(formatFailure(result), /npm ci --omit=dev/);
  assert.doesNotMatch(formatFailure(result), /private data/);
});
test('older Node versions are rejected', () => {
  assert.equal(checkDependencies({resolve(){}, packages:[], nodeVersion:'20.9.0'}).ok, false);
  assert.equal(checkDependencies({resolve(){}, packages:[], nodeVersion:'22.0.0'}).ok, true);
});
test('native failures are collected without leaking exception messages', () => {
  assert.deepEqual(checkNative({load(){throw Error('private data');}}), ['better-sqlite3','bcrypt']);
});
test('API entry point exits before configuration or DB when dependencies are absent', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trycord-preflight-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'src'));
  for(const name of ['server.js','dependency-preflight.js']) fs.copyFileSync(path.join(backend,'src',name),path.join(dir,'src',name));
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({engines:{node:'>=22'},dependencies:{'trycord-fixture-missing-package':'1','yaml':'2'}}));
  const result=spawnSync(process.execPath,[path.join(dir,'src/server.js')],{encoding:'utf8',env:{...process.env,NODE_PATH:''}});
  assert.equal(result.status,1);
  assert.match(result.stderr,/trycord-fixture-missing-package \(missing\)/);
  assert.match(result.stderr,/No database changes were attempted/);
  assert.doesNotMatch(result.stderr,/Require stack/);
});
