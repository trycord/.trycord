#!/usr/bin/env node
'use strict';

// Online backups and offline recovery to a NEW file. This tool deliberately
// cannot overwrite, activate, or remove an existing instance database.
const fs = require('node:fs/promises');
const path = require('node:path');
const { realpathSync } = require('node:fs');
const { parseArgs } = require('node:util');
const Database = require('better-sqlite3');

function verify(file, { expectedSchema } = {}) {
  if (expectedSchema !== undefined && (!Number.isSafeInteger(expectedSchema) || expectedSchema < 1)) {
    throw new Error('Expected schema version must be a positive integer.');
  }
  const snapshot = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const results = snapshot.pragma('integrity_check');
    if (results.length !== 1 || results[0].integrity_check !== 'ok') {
      throw new Error('SQLite integrity check failed; no verified file was published.');
    }
    const tableCount = snapshot.prepare(
      "SELECT count(*) AS total FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).get().total;
    if (!tableCount) throw new Error('The SQLite database has no application tables.');
    if (expectedSchema === undefined) return { integrity: 'ok', tableCount };

    const core = snapshot.prepare(
      "SELECT count(*) AS total FROM sqlite_schema WHERE type = 'table' "
      + "AND name IN ('users', 'channels', 'messages', 'schema_migrations')"
    ).get().total;
    if (core !== 4) throw new Error('The SQLite file is missing required Trycord tables.');
    const ledger = snapshot.prepare(
      "SELECT count(*) AS total, min(version) AS first, max(version) AS last, "
      + "count(DISTINCT version) AS distinctVersions, "
      + "sum(CASE WHEN status = 'applied' AND typeof(version) = 'integer' THEN 0 ELSE 1 END) AS invalid "
      + "FROM schema_migrations"
    ).get();
    if (ledger.total !== expectedSchema || ledger.first !== 1 || ledger.last !== expectedSchema ||
        ledger.distinctVersions !== expectedSchema || ledger.invalid !== 0) {
      throw new Error('The Trycord migration ledger does not match the expected fully applied schema.');
    }
    return { integrity: 'ok', tableCount, schemaVersion: expectedSchema };
  } finally { snapshot.close(); }
}

async function makeVerifiedCopy(sourceFile, destinationFile, verification) {
  const source = realpathSync(sourceFile);
  if (!(await fs.stat(source)).isFile()) throw new Error('Source must be a regular SQLite file.');
  const destination = path.resolve(destinationFile);
  const targetDir = await fs.realpath(path.dirname(destination));
  const target = path.join(targetDir, path.basename(destination));
  const staging = await fs.mkdtemp(path.join(targetDir, '.trycord-recovery-'));
  const tempFile = path.join(staging, 'snapshot.sqlite');
  let db;
  try {
    await fs.chmod(staging, 0o700);
    // The source is not opened immutable: live databases can have WAL pages
    // that must be included in the snapshot.
    db = new Database(source, { readonly: true, fileMustExist: true, timeout: 5000 });
    await db.backup(tempFile);
    db.close();
    db = null;
    await fs.chmod(tempFile, 0o600);
    const result = verify(tempFile, verification);
    const bytes = (await fs.stat(tempFile)).size;
    const file = await fs.open(tempFile, 'r');
    try { await file.sync(); } finally { await file.close(); }
    // Same filesystem, atomic no-clobber publication even if another
    // administrator creates the target after this operation starts.
    await fs.link(tempFile, target);
    return { ...result, bytes };
  } finally {
    try { if (db?.open) db.close(); }
    finally { await fs.rm(staging, { recursive: true, force: true }); }
  }
}

async function main(args) {
  const { positionals, values } = parseArgs({
    args, allowPositionals: true, options: { 'expected-schema': { type: 'string' } },
  });
  const [action, source, target] = positionals;
  const verification = values['expected-schema'] === undefined ? undefined : {
    expectedSchema: /^\d+$/.test(values['expected-schema']) ? Number(values['expected-schema']) : NaN,
  };
  if (action === 'verify' && positionals.length === 2) {
    if (!(await fs.stat(source)).isFile()) throw new Error('Source must be a regular SQLite file.');
    console.log(JSON.stringify({ operation: action, ...verify(source, verification) }));
    return;
  }
  if (!['backup', 'restore-to-new'].includes(action) || positionals.length !== 3) {
    throw new Error('Use: node scripts/sqlite-recovery.js verify <sqlite> | backup <sqlite> <new-file> | restore-to-new <snapshot> <new-file>');
  }
  console.log(JSON.stringify({ operation: action, ...(await makeVerifiedCopy(source, target, verification)) }));
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  // Avoid printing filesystem paths or arbitrary DB contents in diagnostics.
  console.error(error.code ? 'SQLite recovery failed (' + error.code + '). No existing file was overwritten.' : error.message);
  process.exitCode = 1;
});
module.exports = { makeVerifiedCopy, verify };
