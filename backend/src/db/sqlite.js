// SQLite adapter (local development profile) over better-sqlite3.
// The sync driver is wrapped in an async interface shared with MySQL.
// Transactions are serialized through a queue: one connection, no interleaving.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { AsyncLocalStorage } = require('node:async_hooks');

// Prepared statements are reusable across calls with different bindings,
// so preparing the same SQL text on every request is pure overhead.
// Cache them (bounded, oldest-first eviction). Safe because the schema is
// fully applied at boot before any traffic, and DDL afterwards never runs.
const STMT_CACHE_MAX = 500;

function wrap(raw) {
  const cache = new Map();
  function stmt(sql) {
    let s = cache.get(sql);
    if (!s) {
      s = raw.prepare(sql);
      if (cache.size >= STMT_CACHE_MAX) {
        cache.delete(cache.keys().next().value);
      }
      cache.set(sql, s);
    }
    return s;
  }
  return {
    dialect: 'sqlite',
    async get(sql, params = []) {
      return stmt(sql).get(...params) || undefined;
    },
    async all(sql, params = []) {
      return stmt(sql).all(...params);
    },
    async run(sql, params = []) {
      const info = stmt(sql).run(...params);
      return { changes: info.changes, lastID: info.lastInsertRowid };
    },
    async exec(sql) {
      raw.exec(sql);
    },
  };
}

async function connect(file, { readOnly = false } = {}) {
  const dbPath = path.isAbsolute(file) ? file : path.join(__dirname, '..', '..', file);
  if (!readOnly) fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const raw = new Database(dbPath, readOnly ? { readonly: true, fileMustExist: true } : {});
  if (!readOnly) raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  // Verify the file is a usable database.
  raw.prepare('SELECT 1').get();

  // Ordinary queries and transactions share the queue. Otherwise unrelated
  // requests can read uncommitted state or have their writes rolled back by
  // an async transaction that happens to be suspended on this connection.
  const context = new AsyncLocalStorage();
  const direct = wrap(raw);
  let tail = Promise.resolve();
  function enqueue(fn) {
    const result = tail.then(fn);
    // A rejected operation must not poison later independent work.
    tail = result.then(() => undefined, () => undefined);
    return result;
  }
  function call(method, args) {
    if (context.getStore()?.active) return direct[method](...args);
    return enqueue(() => direct[method](...args));
  }
  const conn = {
    dialect: 'sqlite',
    get: (...args) => call('get', args),
    all: (...args) => call('all', args),
    run: (...args) => call('run', args),
    exec: (...args) => call('exec', args),
    async transaction(fn) {
      if (context.getStore()?.active) throw new Error('Nested SQLite transactions are not supported.');
      return enqueue(async () => {
        raw.exec('BEGIN');
        const scope = { active: true };
        const tx = { dialect: 'sqlite' };
        for (const method of ['get', 'all', 'run', 'exec']) {
          tx[method] = async (...args) => {
            if (!scope.active || context.getStore() !== scope) {
              throw new Error('SQLite transaction is no longer active in this context.');
            }
            return direct[method](...args);
          };
        }
        try {
          const out = await context.run(scope, () => fn(tx));
          scope.active = false;
          raw.exec('COMMIT');
          return out;
        } catch (e) {
          scope.active = false;
          try { raw.exec('ROLLBACK'); } catch { /* already rolled back */ }
          throw e;
        }
      });
    },
    async close() {
      if (context.getStore()?.active) throw new Error('Cannot close SQLite during a transaction.');
      return enqueue(() => raw.close());
    },
  };
  return conn;
}

module.exports = { connect };
