#!/usr/bin/env node
'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawn } = require('node:child_process');
const mysql = require('mysql2/promise');
const { candidates } = require('../src/db/config');
const migrations = require('../src/db/migrations');

function parse(argv) {
  const keys = new Map();
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!['--apply', '--writers-stopped', '--database', '--backup-dir', '--to', '--ca-file'].includes(key) || keys.has(key)) {
      throw new Error('Unknown or repeated argument.');
    }
    const value = ['--apply', '--writers-stopped'].includes(key) ? true : argv[++i];
    if (!value || String(value).startsWith('--')) throw new Error('Missing argument value.');
    keys.set(key, value);
  }
  const to = keys.get('--to') || String(migrations.LATEST_VERSION);
  if (!['21', '24'].includes(to)) throw new Error('Target must be 21 or 24.');
  if (![21, 24].includes(migrations.LATEST_VERSION) || Number(to) > migrations.LATEST_VERSION) {
    throw new Error('This build supports schema ' + migrations.LATEST_VERSION
      + '. The requested schema requires the matching Trycord release.');
  }
  const apply = keys.has('--apply');
  if (!keys.has('--database')) throw new Error('--database is required to pin the existing database name.');
  if (apply && (!keys.has('--writers-stopped') || !keys.has('--backup-dir'))) {
    throw new Error('Apply requires --backup-dir and --writers-stopped.');
  }
  return { apply, to: Number(to), name: keys.get('--database'), dir: keys.get('--backup-dir'), ca: keys.get('--ca-file') };
}

function adapter(raw) {
  const exec = async (q, p = []) => (await raw.execute(q, p))[0];
  return {
    dialect: 'mysql',
    get: async (q, p) => (await exec(q, p))[0],
    all: exec,
    run: exec,
    exec: async (q) => { await raw.query(q); },
    async transaction(fn) {
      await raw.beginTransaction();
      try {
        const result = await fn(this);
        await raw.commit();
        return result;
      } catch (error) {
        try { await raw.rollback(); } catch { /* connection may be closed */ }
        throw error;
      }
    },
  };
}

function inspect(ledger, to) {
  if (ledger.some(row => row.version > to)) throw new Error('Database is ahead of the requested target. No downgrade.');
  const known = new Map(migrations.MIGRATIONS.map(m => [m.version, m.name]));
  let current = 0;
  for (const row of ledger) {
    if (row.version !== current + 1 || row.name !== known.get(row.version) || row.status !== 'applied') {
      throw new Error('Migration ledger has a gap, failed entry, or conflicting migration name. Stopping.');
    }
    current = row.version;
  }
  if (current < 20) throw new Error('This upgrade expects existing schema 20 or newer. Use the matching older release first.');
  return current;
}

function opt(value) {
  return '"' + String(value).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r') + '"';
}

async function dump(cfg, outputDir, caFile) {
  const dir = await fs.mkdtemp(join(resolve(outputDir), 'trycord-before-migration-'));
  const temp = await fs.mkdtemp(join(tmpdir(), 'trycord-dump-auth-'));
  const config = join(temp, 'client.cnf');
  const staged = join(dir, 'database.sql.partial');
  const final = join(dir, 'database.sql');
  try {
    await fs.writeFile(config, '[client]\n' + Object.entries({
      host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
      protocol: 'TCP', 'ssl-mode': cfg.ssl ? 'VERIFY_IDENTITY' : 'DISABLED',
      ...(caFile ? { 'ssl-ca': caFile } : {}),
    }).map(([k, v]) => k + '=' + opt(v)).join('\n') + '\n', { mode: 0o600, flag: 'wx' });
    const output = await fs.open(staged, 'wx', 0o600);
    try {
      await new Promise((ok, fail) => {
        const s = spawn('mysqldump', [
          '--defaults-file=' + config, '--no-login-paths', '--single-transaction',
          '--skip-lock-tables', '--no-tablespaces', '--set-gtid-purged=OFF',
          '--column-statistics=0', '--', cfg.name,
        ], { stdio: ['ignore', output.fd, 'ignore'] });
        s.once('error', () => fail(new Error('Cannot start Oracle MySQL mysqldump.')));
        s.once('close', (code) => code === 0 ? ok() : fail(new Error('MySQL backup failed; migration did not start.')));
      });
      if (!(await output.stat()).size) throw new Error('MySQL backup is empty; migration did not start.');
      await output.sync();
    } finally { await output.close(); }
    await fs.rename(staged, final);
    const handle = await fs.open(dir, 'r');
    try { await handle.sync(); } finally { await handle.close(); }
    return final;
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
    await fs.rm(staged, { force: true });
  }
}

async function applyStage(db, target) {
  try {
    await migrations.run(db, { target, log: console.log });
  } catch {
    throw new Error('Migration toward schema ' + target + ' stopped. Keep writers stopped and inspect the local migration ledger.');
  }
}

async function main() {
  const opts = parse(process.argv.slice(2));
  require('dotenv').config({ path: join(__dirname, '../.env'), quiet: true });
  const cfg = candidates()[0]?.config;
  if (cfg?.client !== 'mysql' || cfg.name !== opts.name) {
    throw new Error('The primary Trycord configuration is not the requested MySQL database. No fallback is allowed.');
  }
  if (!cfg.ssl && !/^(?:localhost|127(?:\.\d{1,3}){3}|::1)$/.test(cfg.host)) {
    throw new Error('Remote MySQL requires verified TLS for this tool.');
  }
  if (cfg.ssl && !opts.ca) throw new Error('Configured MySQL TLS requires --ca-file for both the migration and backup connections.');
  if (!cfg.ssl && opts.ca) throw new Error('The active Trycord configuration does not use MySQL TLS.');
  const caFile = opts.ca ? resolve(opts.ca) : null;
  const ca = caFile ? await fs.readFile(caFile) : null;
  const raw = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: cfg.name,
    dateStrings: true, connectTimeout: 8_000, ssl: cfg.ssl ? { ca, rejectUnauthorized: true, verifyIdentity: true } : undefined,
  });
  const db = adapter(raw);
  const lock = 'trycord-migrate:' + createHash('sha256').update(cfg.name).digest('hex').slice(0, 40);
  let held = false;
  try {
    if (opts.apply) {
      held = Number((await db.get('SELECT GET_LOCK(?, 0) AS held', [lock])).held) === 1;
      if (!held) throw new Error('Another staged migrator holds the database lock.');
    }
    const ledger = () => migrations.readLedger(db);
    const check = () => ledger().then(rows => inspect(rows, opts.to));
    let current = await check();
    console.log('MySQL schema ' + current + '; target ' + opts.to + '.');
    const milestones = migrations.MIGRATIONS.filter(m => [21, 22, 23, 24].includes(m.version));
    for (const m of milestones.filter(m => m.version <= current)) await m.verify(db);
    if (!opts.apply || current === opts.to) {
      console.log(opts.apply ? 'Already at requested schema; no changes.' : 'Read-only plan; no changes.');
      return;
    }
    console.log('Backup: ' + await dump(cfg, opts.dir, caFile));
    if (await check() !== current) throw new Error('Migration ledger changed during backup. Stopping.');
    if (current < 21) {
      await applyStage(db, 21);
      if (await check() !== 21) throw new Error('Schema 21 checkpoint failed.');
      current = 21;
    }
    await milestones[0].verify(db);
    console.log('Verified schema 21 checkpoint.');
    if (opts.to === 21) return;
    if (current < 24) await applyStage(db, 24);
    if (await check() !== 24) throw new Error('Schema 24 checkpoint failed.');
    for (const m of milestones) await m.verify(db);
    console.log('Verified schema 24.');
  } finally {
    try { if (held) await db.get('SELECT RELEASE_LOCK(?)', [lock]); }
    finally { await raw.end(); }
  }
}

if (require.main === module) main().catch(error => {
  // Never print MySQL driver messages (which can include query/connection details).
  console.error(error.code ? 'MySQL migration stopped (' + error.code + ').' : error.message);
  process.exitCode = 1;
});
module.exports = { parse, inspect };
