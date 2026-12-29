#!/usr/bin/env node
'use strict';
const { checkDependencies, formatFailure, checkNative } = require('../src/dependency-preflight');
const result = checkDependencies();
if (!result.ok) {
  console.error(formatFailure(result));
  process.exitCode = 1;
} else {
  const failed = checkNative();
  if (failed.length) {
    console.error('[doctor] Native dependency check failed: ' + failed.join(', '));
    console.error('Use the same Node.js version and architecture as the server. In backend, run npm ci --omit=dev, then run this check again.');
    process.exitCode = 1;
  } else console.log('[doctor] Runtime dependencies resolve; SQLite and bcrypt native checks passed. No live database was opened.');
}
