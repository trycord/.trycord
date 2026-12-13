'use strict';

const https = require('node:https');
const { guardedLookup } = require('../../netguard');

const TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 16 * 1024;
const ADDRESS = /^[^@\s<>,]+@[^@\s<>.,]+(?:\.[^@\s<>.,]+)+$/;

// DeoMail documents these status/code pairs. Only this fixed wording may
// leave the adapter; provider messages may contain customer data or secrets.
const DEOMAIL_FAILURES = new Map([
  ['401:UNAUTHORIZED', 'DeoMail rejected the API key. Check that the DeoMail API key is active and saved in Trycord.'],
  ['401:INVALID_KEY', 'DeoMail did not recognize the API key. Replace it with an active DeoMail key that has send access.'],
  ['401:KEY_INACTIVE', 'The DeoMail API key is inactive. Enable or replace it in DeoMail.'],
  ['401:KEY_EXPIRED', 'The DeoMail API key expired. Replace it with a new send-scoped DeoMail key.'],
  ['403:PERMISSION_DENIED', 'The DeoMail API key lacks send access. Use a DeoMail key with the send permission.'],
  ['403:SENDER_NOT_AUTHORIZED', 'DeoMail does not authorize the configured sender. Verify the sender in DeoMail and set Trycord’s From address to it.'],
  ['403:RISK_BLOCKED', 'DeoMail blocked this send. Review the restriction in DeoMail before retrying.'],
  ['429:RATE_LIMITED', 'DeoMail’s hourly API limit was reached. Wait before retrying.'],
  ['429:QUOTA_EXCEEDED', 'DeoMail’s daily sending quota was reached. Check the quota or wait for it to reset.'],
  ['500:DELIVERY_FAILED', 'DeoMail could not deliver the message. Check the provider’s activity before retrying.'],
]);

function deoMailFailure(status, result) {
  if (!result || typeof result.code !== 'string') return undefined;
  return DEOMAIL_FAILURES.get(status + ':' + result.code);
}

function senderAddress(value) {
  const clean = String(value || '').trim();
  if (/[\u0000-\u001f\u007f]/.test(clean) || clean.length > 254) return null;
  const named = /^[^<>,]+ <([^<>]+)>$/.exec(clean);
  const address = named ? named[1] : clean;
  return ADDRESS.test(address) ? address : null;
}

function request(endpoint, headers, payload, explainFailure) {
  const body = Buffer.from(JSON.stringify(payload));
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const failed = () => reject(new Error(signal.aborted ? 'the provider request timed out' : 'the provider could not be reached'));
    const req = https.request(endpoint, {
      method: 'POST',
      signal,
      lookup: guardedLookup,
      autoSelectFamily: false,
      headers: { ...headers, 'Content-Type': 'application/json', 'Content-Length': body.length, Accept: 'application/json', 'User-Agent': 'Trycord' },
    }, (res) => {
      res.on('error', failed);
      const status = res.statusCode || 0;
      const refused = status < 200 || status >= 300;
      const fallback = () => new Error('the provider refused the message (HTTP ' + status + ')');
      if (refused && (!explainFailure || status < 400)) {
        res.destroy();
        reject(fallback());
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          res.destroy();
          reject(refused ? fallback() : new Error('the provider response was too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        try {
          const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (refused) reject(new Error(explainFailure(status, result) || fallback().message));
          else resolve(result);
        } catch {
          reject(refused ? fallback() : new Error('the provider returned an invalid response'));
        }
      });
    });
    req.on('error', failed);
    req.end(body);
  });
}

function transactional({ id, label, endpoint, secret, env, auth, from, extra, accepted, explainFailure }) {
  const validateConfig = (cfg) => {
    const problems = [];
    if (!senderAddress(cfg.get('mail.from'))) problems.push('a verified sender address is required');
    const key = cfg.getSecret(secret);
    if (!key || !/^[!-~]{1,4096}$/.test(key)) problems.push(label + ' requires a valid API key');
    return { ok: !problems.length, problems };
  };

  const sendMessage = async (cfg, message) => {
    const validation = validateConfig(cfg);
    if (!validation.ok) throw new Error(validation.problems.join('; '));
    if (typeof message.to !== 'string' || !ADDRESS.test(message.to)) throw new Error('one valid recipient is required');
    if (!message.subject || (!message.text && !message.html)) throw new Error('a subject and message body are required');
    const result = await request(endpoint, auth(cfg.getSecret(secret)), {
      from: from(cfg.from()),
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...extra,
    }, explainFailure);
    if (!accepted(result)) throw new Error('the provider did not confirm acceptance');
    return { delivered: true };
  };

  return {
    id, label,
    summary: 'Send transactional email with a sending API key and a verified sender.',
    settings: [
      { key: 'mail.from', env: 'MAIL_FROM', label: 'Verified sender', placeholder: 'no-reply@example.com' },
      { key: secret, env, label: label + ' API key', secret: true },
    ],
    secrets: [secret],
    validateConfig,
    sendMessage,
    async checkConnection(cfg) {
      const validation = validateConfig(cfg);
      if (!validation.ok) return { ok: false, detail: validation.problems.join('; ') };
      try {
        await sendMessage(cfg, {
          to: cfg.pending('testRecipient'),
          subject: 'Trycord configuration check',
          text: 'This message verifies that the Trycord instance can submit email to its configured provider.',
        });
        return { ok: true, detail: label + ' accepted the message' };
      } catch (error) {
        return { ok: false, detail: error.message };
      }
    },
  };
}

module.exports = [
  transactional({
    id: 'deomail', label: 'DeoMail', endpoint: 'https://api.deomail.com/v1/send',
    secret: 'mail.deomailApiKey', env: 'MAIL_DEOMAIL_API_KEY', auth: (key) => ({ 'X-API-Key': key }),
    from: senderAddress, extra: { fingerprint: false }, accepted: (result) => result?.success === true, explainFailure: deoMailFailure,
  }),
  transactional({
    id: 'resend', label: 'Resend', endpoint: 'https://api.resend.com/emails',
    secret: 'mail.resendApiKey', env: 'MAIL_RESEND_API_KEY', auth: (key) => ({ Authorization: 'Bearer ' + key }),
    from: (value) => value, accepted: (result) => typeof result?.id === 'string' && !!result.id,
  }),
];
