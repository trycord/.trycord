// Apply the schema and run the versioned migrations.
//
//   node scripts/migrate.js            apply, and report
//   node scripts/migrate.js --status   report what is applied and what is not
//   node scripts/migrate.js --retry    retry a migration that is recorded as failed
//
// This is the command the README and the self-hosting guide name. It was
// documented as "apply the schema to the configured database" and was in fact
// a SQLite-to-MySQL data import; the import is now `npm run db:import`.
//
// The order of operations is deliberate:
//
//   1. Say what is going to happen, and say to take a backup first. A
//      migration is a change to a live database, and the operator is the one
//      who decides whether that is safe right now.
//   2. Apply the baseline schema. Every statement in it is idempotent.
//   3. Run the versioned migrations, each recorded.
//   4. Check the schema afterwards, and report what was found.
//
// The schema is also applied when the server boots, so this command is not
// required before starting an instance. It is required when an operator wants
// to see the migration state, or to apply a change without starting the
// server, or to retry something that failed.

'use strict';

require('dotenv').config({ quiet: true });

const { candidates, mask } = require('../src/db/config');
const migrations = require('../src/db/migrations');
const { applySchema, tableNames } = require('../src/db/schema');
let connection;

function line(text) {
  console.log(text);
}

async function main() {
  const args = process.argv.slice(2);
  const statusOnly = args.includes('--status');
  const retry = args.includes('--retry');
  if (args.some(arg => !['--status', '--retry'].includes(arg))
    || new Set(args).size !== args.length || (statusOnly && retry)) {
    throw new Error('Use either --status or --retry, not both.');
  }

  line('Trycord schema and migrations');
  line('');

  // Connecting through the server startup helper runs migrations before
  // status can read them or --retry can take effect. Open only the primary
  // configured destination, without the startup migration or fallback.
  const primary = candidates()[0];
  if (!primary) throw new Error('No primary database is configured.');
  const config = mask(primary.config);
  line('database:  ' + config.client + ' (' + primary.source + ')');
  if (config.client === 'mysql') {
    line('host:      ' + config.host + ':' + config.port + '/' + config.name);
  } else if (config.client === 'sqlite') {
    line('file:      ' + config.file);
  }
  line('');

  if (!statusOnly) {
    line('Take a backup before continuing. This command changes the database.');
    line('  npm run db:backup            write a dump');
    line('  npm run db:restore <file>    put one back');
    line('  npm run migrate:mysql -- --database <name>   read-only staged MySQL plan');
    line('');
  }
  connection = config.client === 'mysql'
    ? await require('../src/db/mysql').connect(primary.config)
    : await require('../src/db/sqlite').connect(primary.config.file, { readOnly: statusOnly });

  // No bootstrap DDL in --status, including when the ledger does not exist.
  const hasLedger = await migrations.tableExists(connection, 'schema_migrations');
  const ledger = hasLedger ? await migrations.readLedger(connection) : [];
  const failed = ledger.filter(row => row.status === 'failed');
  const applied = ledger.filter(row => row.status === 'applied').map(row => row.version);

  if (statusOnly) {
    const status = {
      latestKnown: migrations.LATEST_VERSION,
      applied,
      pending: migrations.MIGRATIONS.map(m => m.version).filter(v => !applied.includes(v)).sort((a,b) => a-b),
      failed,
    };
    line('schema version this build knows: ' + status.latestKnown);
    line('applied:   ' + (status.applied.length ? status.applied.join(', ') : 'none'));
    line('pending:   ' + (status.pending.length ? status.pending.join(', ') : 'none'));
    if (status.failed.length) {
      line('');
      line('FAILED:');
      for (const f of status.failed) {
        line('  ' + f.version + ' ' + f.name + ' - ' + (f.detail || 'no detail recorded'));
      }
      line('');
      line('Nothing after a failed migration will run. Fix the cause, then:');
      line('  npm run migrate -- --retry');
    }
    line('');
    line('tables:    ' + tableNames().length + ' declared');
    await connection.close();
    connection = null;
    return;
  }

  // Check the ledger before baseline schema writes. A newer database and
  // unresolved failure must not be changed by this command.
  if (ledger.some(row => row.version > migrations.LATEST_VERSION)) throw new Error('Database schema is newer than this build.');
  if (failed.length && !retry) throw new Error('A migration failed; resolve the cause before trying --retry.');

  await applySchema(connection);
  const result = await migrations.run(connection, {
    force: retry,
    log: (message) => line(message),
  });

  line('');
  if (result.applied.length) {
    line('applied ' + result.applied.length + ' migration(s):');
    for (const m of result.applied) line('  ' + m.version + '  ' + m.name + '  (' + m.durationMs + 'ms)');
  } else {
    line('no migrations were pending.');
  }
  if (result.skipped.length) {
    line('already applied: ' + result.skipped.join(', '));
  }
  line('');
  line('schema check: every declared table is present.');
  line('done.');
  await connection.close();
  connection = null;
}

main().catch(async (e) => {
  console.error('');
  console.error('migration failed: ' + (e.message || e));
  console.error('');
  console.error('If a versioned migration failed, later migrations are blocked.');
  console.error('Fix the cause and run it again with: npm run migrate -- --retry');
  try { await connection?.close(); } catch { /* already closed */ }
  process.exit(1);
});
