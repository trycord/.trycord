// The address the voice relay is published at.
//
// One place, so the two that need it cannot disagree: the configuration
// that hands the ICE servers to a client, and the relay that answers the
// binding requests. A relay published at one address and a client given
// another is a call that cannot be made, and it looks like a network
// problem.
//
// The order is:
//
//   the voice address   TRYCORD_VOICE_PUBLIC_URL, or the instance's own
//                       setting, which is the address the operator gives
//                       the voice stack - a hostname that points straight
//                       at this instance, DNS only and not proxied;
//   the named address   TRYCORD_TURN_HOST, when the operator named one;
//   the instance        TRYCORD_PUBLIC_URL, which is usually the address
//                       of a proxy that terminates TLS.
//
// The last one is last on purpose. A proxy carries HTTP and not the
// arbitrary UDP a TURN service needs, so a relay published at the site's
// address is a relay nobody can reach - and the instance says so in its
// diagnostics rather than handing out an address that cannot work.

'use strict';

const { isIP } = require('node:net');
const WILDCARDS = ['0.0.0.0', '::', '[::]'];

function unbracket(address) {
  return String(address || '').trim().replace(/^\[(.*)\]$/, '$1');
}

// The advertised hosts are independent of where the UDP listener binds.
function explicitHosts() {
  const primary = hostOf(readSetting('voice.mesh.publicUrl', process.env.TRYCORD_VOICE_PUBLIC_URL || '')
    || readSetting('voice.publicUrl', ''));
  const v4 = hostOf(process.env.TRYCORD_VOICE_PUBLIC_URL_V4);
  const v6 = hostOf(process.env.TRYCORD_VOICE_PUBLIC_URL_V6);
  return [...new Set([primary, familyOf(v4) !== 6 && v4, familyOf(v6) !== 4 && v6]
    .filter(host => host && !WILDCARDS.includes(host)))];
}

function publicHosts(bindHost) {
  const explicit = explicitHosts();
  if (explicit.length) return explicit;
  const named = hostOf(bindHost || readSetting('voice.mesh.turnHost', process.env.TRYCORD_TURN_HOST));
  if (named && !WILDCARDS.includes(named)) return [named];
  const webHost = hostOf(process.env.TRYCORD_PUBLIC_URL);
  return webHost && !WILDCARDS.includes(webHost) ? [webHost] : ['127.0.0.1'];
}

function publicHost(family, bindHost) {
  const hosts = publicHosts(bindHost);
  if (family !== 4 && family !== 6) return hosts[0] || '';
  // Prefer a literal of the requested family, then a DNS name capable of
  // resolving for that family. The other family's literal is never suitable.
  return hosts.find(host => familyOf(host) === family) || hosts.find(host => !familyOf(host)) || '';
}

function familyOf(address) {
  return isIP(unbracket(address));
}

function iceAddress(host, port) {
  const name = unbracket(host);
  return (familyOf(name) === 6 ? '[' + name + ']' : name) + ':' + port;
}

function localBindAddress(host) {
  const name = unbracket(host);
  if (name === '::') return '::1';
  return name === '0.0.0.0' || !name ? '127.0.0.1' : name;
}

// Classification only: an API process cannot certify reachability from the
// internet or distinguish a broken mapping from a router without hairpin NAT.
function addressScope(address) {
  const text = unbracket(address).toLowerCase();
  if (!text || text === '0.0.0.0' || text === '::') return 'unspecified';
  if (/^::ffff:\d+\./.test(text)) return addressScope(text.slice(7));
  if (text === 'localhost' || text === '::1' || text.startsWith('127.')) return 'loopback';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(text)
    || /^(fe[89ab]|f[cd])[0-9a-f]*:/i.test(text) || text.endsWith('.local')) return 'private';
  return 'public';
}

function addressIsReachable(address) {
  return addressScope(address) === 'public';
}

// The hostname of an address, or nothing when it is not one.
function hostOf(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (isIP(unbracket(text)) === 6) return '[' + unbracket(text) + ']';
  try {
    // A bare address is not a URL, so it is given a scheme to be read.
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text).hostname;
  } catch {
    return '';
  }
}

// The instance's own saved address, read lazily.
//
// The settings are read inside the function and not at the top, because the
// settings service and the voice configuration require each other in places
// and a cycle at load time is a failure to start.
//
// The path is the settings service in the parent directory. It used to ask for
// './settings', which is this directory, where there is no such file - and
// the catch swallowed the error, so the saved address was never read and the
// relay was published at an address nobody had chosen. A wrong path that fails
// quietly is worse than no path at all: the setting was in the console, it
// saved, and it did nothing.
function readSetting(key, fallback) {
  try {
    const settings = require('../settings');
    const value = settings.read(key, fallback);
    return value === undefined || value === null ? fallback : value;
  } catch (e) {
    console.warn('[voice] the saved address could not be read: ' + (e && e.message ? e.message : e));
    return fallback;
  }
}

module.exports = { publicHost, publicHosts, explicitHosts, addressIsReachable, addressScope, familyOf, iceAddress, localBindAddress, unbracket };
