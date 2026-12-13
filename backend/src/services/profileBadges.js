'use strict';

// These are account-authored interests, never evidence of authority or trust.
const MAX_PROFILE_BADGES = 3;
const ALLOWED = new Set(['builder', 'artist', 'music', 'gaming', 'reader', 'explorer']);

function validate(value) {
  if (!Array.isArray(value) || value.length > MAX_PROFILE_BADGES) {
    throw { code: 'VALIDATION_ERROR', message: 'Choose up to three profile badges.' };
  }
  if (value.some(id => typeof id !== 'string' || !ALLOWED.has(id)) || new Set(value).size !== value.length) {
    throw { code: 'VALIDATION_ERROR', message: 'Profile badges must be distinct interests from the badge palette.' };
  }
  return value.slice();
}

// Treat old/unsupported/corrupt stored values as no badges. Never render
// arbitrary database text or reinterpret a formerly invalid badge as a role.
function read(value) {
  if (!value) return [];
  try { return validate(JSON.parse(value)); }
  catch { return []; }
}

module.exports = { validate, read };
