'use strict';

// These are account-authored interests, never evidence of authority or trust.
const MAX_PROFILE_TAGS = 3;
const ALLOWED = new Set(['builder', 'artist', 'music', 'gaming', 'reader', 'explorer']);

function validate(value) {
  if (!Array.isArray(value) || value.length > MAX_PROFILE_TAGS) {
    throw { code: 'VALIDATION_ERROR', message: 'Choose up to three profile tags.' };
  }
  if (value.some(id => typeof id !== 'string' || !ALLOWED.has(id)) || new Set(value).size !== value.length) {
    throw { code: 'VALIDATION_ERROR', message: 'Profile tags must be distinct interests from the tag palette.' };
  }
  return value.slice();
}

// Treat old/unsupported/corrupt stored values as no tags. Never render
// arbitrary database text or reinterpret a formerly invalid interest tag as a role.
function read(value) {
  if (!value) return [];
  try { return validate(JSON.parse(value)); }
  catch { return []; }
}

module.exports = { validate, read };
