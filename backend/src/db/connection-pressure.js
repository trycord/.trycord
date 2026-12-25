'use strict';

const PRESSURE = new Set(['ER_TOO_MANY_USER_CONNECTIONS', 'ER_USER_LIMIT_REACHED', 'ER_CON_COUNT_ERROR']);

function isConnectionPressure(error) {
  return !!error && (PRESSURE.has(error.code) ||
    [1040, 1203, 1226].includes(error.errno) ||
    error.message === 'Queue limit reached.');
}

function effectivePoolLimit(requested, globalLimit, grants) {
  const configured = Math.max(1, Number(requested) || 1);
  // A positive account-level limit overrides the global setting. Use the
  // conservative lower bound if both are visible, keeping room for standby
  // processes sharing this account. Zero means no explicit limit.
  const accountLimits = (grants || []).flatMap(row => Object.values(row))
    .flatMap(value => [...String(value).matchAll(/\bMAX_USER_CONNECTIONS\s+(\d+)/gi)].map(match => Number(match[1])))
    .filter(n => Number.isSafeInteger(n) && n > 0);
  const limits = [Number(globalLimit), ...accountLimits].filter(n => Number.isSafeInteger(n) && n > 0);
  return limits.length
    ? Math.max(1, Math.min(configured, Math.floor(Math.min(...limits) / 2)))
    : Math.min(configured, 4); // Managed providers may hide their account cap.
}

module.exports = { isConnectionPressure, effectivePoolLimit };
