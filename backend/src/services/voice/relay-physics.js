const os = require('node:os');

const ENHANCED_MIN_BYTES = 4 * 1024 ** 3;
function physicsFor(policy, hostBytes = os.totalmem(), limitBytes = process.constrainedMemory?.()) {
  if (policy === 'lightweight') return 'lightweight';
  if (policy === 'enhanced') return 'enhanced';
  const bounds = [hostBytes, limitBytes].filter(n => Number.isFinite(n) && n > 0);
  return bounds.length && Math.min(...bounds) >= ENHANCED_MIN_BYTES ? 'enhanced' : 'lightweight';
}

module.exports = { physicsFor, ENHANCED_MIN_BYTES };
