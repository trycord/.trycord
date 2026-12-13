'use strict';

const express = require('express');
const adminGuard = require('../middleware/adminGuard');
const rateLimit = require('../middleware/ratelimit');
const { fail, wrap } = require('../errors');
const settings = require('../services/settings');

const router = express.Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.use(adminGuard);

// Explicitly expose only current, instance-scoped runtime credential slots.
// Account, bot, session and database credentials have their own authority.
const KEYS = [
  'mail.smtpPassword',
  'mail.apiKey',
  'mail.deomailApiKey',
  'mail.resendApiKey',
  'storage.s3SecretKey',
  'voice.mesh.stunkey',
  'voice.cloudflare.appSecret',
  'voice.sfu.token',
  'voice.sfu.turnCredential',
];

const definitions = new Map(KEYS.map((key) => {
  const entry = settings.SCHEMA.find((item) => item.key === key);
  if (!entry || !settings.SECRETS.has(key)) throw new Error('Missing credential definition: ' + key);
  return [key, entry];
}));

function describe(entry) {
  const key = entry.key;
  const environment = settings.credentialEnvironmentKey(key);
  const set = environment || !!settings.secretStored(key);
  const inUse = settings.credentialInUse(key);
  const status = settings.status();
  return {
    key,
    label: entry.label,
    category: entry.category,
    description: entry.description,
    env: environment || entry.env,
    source: environment ? 'environment' : (set ? 'instance' : 'none'),
    set,
    readable: environment ? true : (set ? !!settings.secretValue(key) : null),
    canWrite: !environment,
    canClear: !environment && set && !inUse,
    inUse,
    restartRequired: !entry.live,
    pendingRestart: status.pendingRestart.includes(key),
  };
}

router.get('/', wrap(async (_req, res) => {
  await settings.load();
  res.json({ credentials: [...definitions.values()].map(describe) });
}));

const writes = rateLimit({ windowMs: 60000, max: 30 });
async function update(req, res, remove) {
  const entry = definitions.get(req.params.key);
  if (!entry) return fail(res, 'NOT_FOUND', 'that credential is not managed here');
  const body = req.body || {};
  if (remove) {
    if (body.confirm !== true) return fail(res, 'CONFIRMATION_REQUIRED', 'confirm removal of the stored credential', 400);
  } else if (typeof body.value !== 'string' || body.value.length > 4096 ||
      !body.value.trim() || /[\u0000-\u001f\u007f]/.test(body.value)) {
    return fail(res, 'VALIDATION_ERROR', 'provide a nonempty credential of at most 4096 characters without line breaks or control characters');
  }

  await settings.load();
  if (settings.credentialEnvironmentKey(entry.key)) {
    return fail(res, 'PERMISSION_DENIED', 'this credential is managed by the deployment environment');
  }
  if (remove && settings.credentialInUse(entry.key)) {
    return fail(res, 'CONFLICT', 'switch away from the active service or rotate this credential instead');
  }

  try {
    const result = await settings.save({ [entry.key]: remove ? null : body.value }, req.user.id, { credentialAudit: true });
    if (!result.ok) {
      return fail(res, remove ? 'CONFLICT' : 'VALIDATION_ERROR', result.problems.join('; '));
    }
  } catch (error) {
    if (error?.code === 'CONFLICT') {
      return fail(res, 'CONFLICT', 'this credential changed; refresh its status and try again');
    }
    throw error;
  }
  res.json({ credential: describe(entry) });
}

router.put('/:key', writes, wrap((req, res) => update(req, res, false)));
router.delete('/:key', writes, wrap((req, res) => update(req, res, true)));

module.exports = router;
