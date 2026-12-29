'use strict';

// Keep this module entirely on Node built-ins so it can explain a broken
// installation before dotenv, routes, or the database are loaded.
const { createRequire } = require('node:module');
const path = require('node:path');
const { dependencies, engines } = require('../package.json');
const localRequire = createRequire(path.join(__dirname, '../package.json'));

function checkDependencies({ resolve = name => localRequire.resolve(name),
  packages = Object.keys(dependencies), nodeVersion = process.versions.node } = {}) {
  const minimum = Number(engines.node.match(/^>=(\d+)$/)?.[1]);
  const major = Number(nodeVersion.split('.')[0]);
  const unsupportedNode = !Number.isInteger(major) || major < minimum;
  const unavailable = [];
  for (const name of [...packages].sort()) {
    try { resolve(name); }
    catch (error) {
      unavailable.push({ name, code: error.code === 'MODULE_NOT_FOUND' ? 'missing' : 'unresolvable' });
    }
  }
  return { ok: !unsupportedNode && unavailable.length === 0, unsupportedNode, minimum, unavailable };
}

function formatFailure(result) {
  const lines = ['[startup] Trycord dependencies are not ready. No database changes were attempted.'];
  if (result.unsupportedNode) lines.push(`Install Node.js ${result.minimum} or newer.`);
  if (result.unavailable.length) {
    lines.push('Unavailable runtime packages: ' + result.unavailable.map(p => `${p.name} (${p.code})`).join(', '));
    lines.push('In the backend directory of this checkout, run: npm ci --omit=dev');
    lines.push('Then run: npm run doctor:dependencies');
  }
  return lines.join('\n');
}

// An explicit doctor check can exercise native addons without opening a real
// database or loading operator configuration. The regular start only checks
// resolution; a MySQL-only host need not open SQLite on every restart.
function checkNative({ load = localRequire } = {}) {
  const problems = [];
  try {
    const db = new (load('better-sqlite3'))(':memory:');
    try { if (db.prepare('SELECT 1 AS ok').get().ok !== 1) throw Error('query failed'); }
    finally { db.close(); }
  } catch { problems.push('better-sqlite3'); }
  try {
    const bcrypt = load('bcrypt');
    const hash = bcrypt.hashSync('trycord-dependency-check', 4);
    if (!bcrypt.compareSync('trycord-dependency-check', hash)) throw Error('hash failed');
  } catch { problems.push('bcrypt'); }
  return problems;
}

module.exports = { checkDependencies, formatFailure, checkNative };
