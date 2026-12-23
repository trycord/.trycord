'use strict';
// Verify the existing PM2 daemon, never start one or execute a shell. Only
// inspect the supervisor's own record for this exact API process.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const EXIT = 75;

function eligible(record, pid, id, script, now = Date.now()) {
  const p = record?.pm2_env;
  if (!p || Number(record.pid) !== pid || Number(p.pm_id) !== id ||
      p.pm_exec_path !== script || p.exec_mode !== 'fork_mode' || p.status !== 'online') return false;
  if (p.autorestart !== true && p.autorestart !== 'true') return false;
  const stops = p.stop_exit_codes == null ? [] : [].concat(p.stop_exit_codes);
  if (stops.some(code => Number(code) === EXIT)) return false;
  const max = Number(p.max_restarts ?? 16), unstable = Number(p.unstable_restarts ?? 0);
  const min = Number(p.min_uptime ?? 1000), uptime = Number(p.pm_uptime);
  return Number.isFinite(max) && max > 0 && Number.isFinite(unstable) && unstable < max &&
    Number.isFinite(min) && Number.isFinite(uptime) && now - uptime >= min;
}

function readRecord(socketPath, wrapper, id, pid) {
  // Load the installed supervisor's existing transport, not a second daemon.
  // Never log or return the daemon's process list (it contains environment data).
  return new Promise(resolve => {
    let socket, timer, settled = false;
    function done(value) {
      if (settled) return; settled = true; clearTimeout(timer);
      try { socket?.close(); } catch {}
      resolve(value);
    }
    try {
      const requirePM2 = createRequire(wrapper);
      const pm2Root = path.dirname(path.dirname(wrapper));
      if (requirePM2(path.join(pm2Root,'package.json')).name !== 'pm2') return done(null);
      const axon = requirePM2(path.join(pm2Root,'modules/pm2-axon'));
      const Rpc = requirePM2(path.join(pm2Root,'modules/pm2-axon-rpc'));
      socket = axon.socket('req');
      const client = new Rpc.Client(socket);
      socket.on('error', () => done(null));
      socket.once('connect', () => {
        if (settled) return;
        try { client.call('getMonitorData', {}, (err, rows) => {
          if (settled) return;
          const row = !err && Array.isArray(rows) ? rows.find(r => Number(r.pid) === pid && Number(r.pm2_env?.pm_id) === id) : null;
          done(row || null);
        }); } catch { done(null); }
      });
      timer = setTimeout(() => done(null), 2000);
      socket.connect(socketPath);
    } catch { done(null); }
  });
}

async function verifyPm2(script, { env = process.env, proc = process, io = fs, query = readRecord } = {}) {
  try {
    if (proc.platform !== 'linux' || !proc.connected || !env.PM2_HOME ||
        !/^\d+$/.test(env.pm_id || '') || !env.pm_exec_path) return false;
    if (io.realpathSync(env.pm_exec_path) !== io.realpathSync(script)) return false;
    const wrapper = io.realpathSync(proc.argv[1]);
    if (path.basename(wrapper) !== 'ProcessContainerFork.js' || path.basename(path.dirname(wrapper)) !== 'lib') return false;
    const home = io.realpathSync(env.PM2_HOME);
    const daemonPid = Number(io.readFileSync(path.join(home,'pm2.pid'),'utf8').trim());
    if (!Number.isSafeInteger(daemonPid) || daemonPid <= 1 || daemonPid !== proc.ppid) return false;
    const parent = io.readFileSync('/proc/'+daemonPid+'/cmdline','utf8').replace(/\0/g,'').trim();
    if (!/^PM2 v[^:]+: God Daemon \(/.test(parent) || !parent.endsWith('('+env.PM2_HOME+')') && !parent.endsWith('('+home+')')) return false;
    const socketPath = path.join(home,'rpc.sock');
    const stat = io.statSync(socketPath);
    if (!stat.isSocket() || stat.uid !== proc.getuid()) return false;
    const id = Number(env.pm_id);
    const row = await query(socketPath, wrapper, id, proc.pid);
    return proc.connected && proc.ppid === daemonPid && eligible(row, proc.pid, id, env.pm_exec_path);
  } catch { return false; }
}
module.exports = { verifyPm2, eligible };
