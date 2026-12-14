const { BlockList, isIP } = require('node:net');

const MAX_RANGES = 128;
const MAX_INPUT = 8192;
let cachedInput;
let cachedList;
let invalid = false;

function parse(input) {
  if (input.length > MAX_INPUT) throw new Error('Review range configuration is too long.');
  const entries = input.trim().split(/[\s,]+/).filter(Boolean);
  if (!entries.length) return null;
  if (entries.length > MAX_RANGES) throw new Error('Too many review ranges.');
  const ranges = new BlockList();
  for (const entry of entries) {
    const match = /^([^/]+)\/(\d{1,3})$/.exec(entry);
    const family = match ? isIP(match[1]) : 0;
    const prefix = match ? Number(match[2]) : 0;
    if (!family || match[1].includes('%') || prefix < 1 || prefix > (family === 4 ? 32 : 128)) {
      throw new Error('Invalid review range.');
    }
    ranges.addSubnet(match[1], prefix, family === 4 ? 'ipv4' : 'ipv6');
  }
  return ranges;
}

function loadRanges() {
  const input = process.env.REGISTRATION_REVIEW_CIDRS || '';
  if (input !== cachedInput) {
    cachedInput = input;
    invalid = false;
    try { cachedList = parse(input); }
    catch {
      cachedList = null;
      invalid = true;
      console.warn('[registration] REGISTRATION_REVIEW_CIDRS is invalid; connection review is not active.');
    }
  }
  return cachedList;
}

function connectionReviewState() {
  const ranges = loadRanges();
  return ranges ? 'active' : invalid ? 'invalid' : 'off';
}

function requiresConnectionReview(ip) {
  const ranges = loadRanges();
  const family = isIP(ip);
  return !!ranges && family !== 0 && ranges.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

module.exports = { connectionReviewState, requiresConnectionReview };
