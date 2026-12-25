// MySQL adapter (production profile) over mysql2 with connection pooling.
// One pooled connection per transaction; plain pool queries otherwise.
const mysql = require('mysql2/promise');
const { effectivePoolLimit } = require('./connection-pressure');

function wrap(executor) {
  return {
    dialect: 'mysql',
    async get(sql, params = []) {
      const [rows] = await executor.execute(sql, params);
      return rows[0] || undefined;
    },
    async all(sql, params = []) {
      const [rows] = await executor.execute(sql, params);
      return rows;
    },
    async run(sql, params = []) {
      const [res] = await executor.execute(sql, params);
      return { changes: res.affectedRows, lastID: res.insertId };
    },
    async exec(sql) {
      await executor.query(sql);
    },
  };
}

async function connect(cfg) {
  const options = {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.name,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined,
    dateStrings: true,
  };
  // Discover the account budget with exactly one connection, before any worker
  // can cause mysql2 to grow the pool. Lack of permission is not a boot failure.
  const probe = await mysql.createConnection(options);
  let globalLimit, grants = [];
  try {
    await probe.query('SELECT 1');
    try {
      const [rows] = await probe.query("SHOW VARIABLES LIKE 'max_user_connections'");
      globalLimit = rows[0]?.Value;
    } catch { /* managed server may hide variables */ }
    try { [grants] = await probe.query('SHOW GRANTS'); } catch { /* same */ }
  } finally { await probe.end(); }
  const connectionLimit = effectivePoolLimit(cfg.connectionLimit, globalLimit, grants);
  const pool = mysql.createPool({
    ...options,
    waitForConnections: true,
    connectionLimit,
    maxIdle: Math.min(1, connectionLimit),
    idleTimeout: 30000,
    queueLimit: 128,
  });
  // Verify the actual pool, and close it if the account became unavailable.
  try { await pool.query('SELECT 1'); }
  catch (error) { await pool.end(); throw error; }
  console.log('[info] MySQL pool: ' + connectionLimit + ' effective / ' + cfg.connectionLimit + ' requested connections');

  return {
    dialect: 'mysql',
    ...wrap(pool),
    connectionLimit,
    async transaction(fn) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const out = await fn(wrap(conn));
        await conn.commit();
        return out;
      } catch (e) {
        try { await conn.rollback(); } catch { /* already rolled back */ }
        throw e;
      } finally {
        conn.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

module.exports = { connect };
