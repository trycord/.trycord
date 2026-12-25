'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { effectivePoolLimit, isConnectionPressure } = require('../../src/db/connection-pressure');
const { serviceError } = require('../../src/errors');
test('large requested pools respect managed account budgets', () => {
  assert.equal(effectivePoolLimit(48, 0, [{ grant: 'GRANT USAGE ON *.* TO user WITH MAX_USER_CONNECTIONS 5' }]), 2);
  assert.equal(effectivePoolLimit(48, 1, []), 1);
  assert.equal(effectivePoolLimit(48, 16, []), 8);
  assert.equal(effectivePoolLimit(2, 0, []), 2);
  assert.equal(effectivePoolLimit(48, 0, []), 4);
});
test('connection exhaustion is temporary, never session expiry', () => {
  assert.equal(isConnectionPressure({ errno: 1203 }), true);
  assert.equal(isConnectionPressure({ code: 'ER_ACCESS_DENIED_ERROR' }), false);
  const output = {};
  const res = { set(k,v) { output[k]=v; return this; }, status(s) { output.status=s; return this; }, json(b) { output.body=b; return this; } };
  serviceError(res,{code:'ER_TOO_MANY_USER_CONNECTIONS'});
  assert.equal(output.status,503);
  assert.equal(output.body.error.code,'DATABASE_BUSY');
  assert.equal(output['Retry-After'],'3');
});
test('the mysql adapter creates an effective pool below an account grant', async () => {
  const mysql = require('mysql2/promise');
  const saved = [mysql.createConnection,mysql.createPool];
  let closed = false, options;
  mysql.createConnection = async () => ({
    async query(sql) {
      if(sql.startsWith('SHOW VARIABLES')) return [[{Value:'0'}]];
      if(sql==='SHOW GRANTS') return [[{grants:'GRANT USAGE ON *.* TO user WITH MAX_USER_CONNECTIONS 3'}]];
      return [[]];
    },
    async end(){closed=true;}
  });
  mysql.createPool = config => { assert.equal(closed,true); options=config;return {async query(){return [[]]},async end(){}}; };
  try {
    const conn = await require('../../src/db/mysql').connect({connectionLimit:48});
    assert.equal(conn.connectionLimit,1);
    assert.equal(options.connectionLimit,1);
    assert.equal(options.queueLimit,128);
    await conn.close();
  } finally { [mysql.createConnection,mysql.createPool]=saved; }
});
test('48 requested background workers preserve capacity for interactive requests', () => {
  const db = require('../../src/db');
  const jobs = require('../../src/services/jobs');
  const old = db.connectionLimit;
  const oldEnv = process.env.JOBS_WORKERS;
  process.env.JOBS_WORKERS = '48';
  db.connectionLimit = () => 4;
  try {
    const config = jobs.configureRuntime();
    assert.equal(config.requestedWorkers,48);
    assert.equal(config.policy.workers,2);
    assert.equal(config.policy.perKind,2);
    assert.ok(config.policy.claimRate<=40);
  } finally {
    db.connectionLimit=old;
    if(oldEnv===undefined)delete process.env.JOBS_WORKERS;else process.env.JOBS_WORKERS=oldEnv;
    jobs.configureRuntime();
  }
});
