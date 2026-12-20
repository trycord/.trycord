'use strict';

const DEFAULT_APP_MOUNT = '/app';

function normalizeAppMount(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

// Undefined means the stock mount; explicit blank or "/" opts out.
function environmentAppMount(value = process.env.TRYCORD_APP_MOUNT) {
  return value === undefined ? DEFAULT_APP_MOUNT : normalizeAppMount(value);
}

function requestAppMount(mount, pathname) {
  return mount && (pathname === mount || pathname.startsWith(mount + '/')) ? mount : '';
}

module.exports = { DEFAULT_APP_MOUNT, normalizeAppMount, environmentAppMount, requestAppMount };
