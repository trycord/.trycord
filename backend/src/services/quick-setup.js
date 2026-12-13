// The guided first-run setup.
//
// One pass that sets the handful of things an instance cannot run without, in
// the order an operator thinks about them. Off by default: the toggle lives in
// the configuration centre as instance.quickSetup, and with it off the boot
// sequence says nothing.

const settings = require('./settings');
const mail = require('./mail');

// What a fresh install actually needs. Not every setting, only the ones a member
// notices immediately.
const ESSENTIALS = [
  { key: 'instance.name', label: 'what this instance is called' },
  { key: 'instance.publicUrl', label: 'the address people reach it at' },
  { key: 'registration.enabled', label: 'whether anyone may create an account' },
  { key: 'mail.mode', label: 'how to send verification and recovery mail' },
];

// Current state of each one, so the UI can show what is left rather than making
// an operator open every category to find out.
function essentials() {
  return ESSENTIALS.map((e) => {
    const value = settings.get(e.key);
    if (e.key === 'mail.mode') {
      const current = mail.describe();
      return { key: e.key, label: e.label, value: current.mode, done: current.mode !== 'disabled' && current.ready };
    }
    return {
      key: e.key,
      label: e.label,
      value,
      done: value !== '' && value !== null && value !== undefined,
    };
  });
}

// Applies a batch in one transaction, so a half-finished setup is not a state
// anyone can end up in.
//
// The same validation and the same audit trail as the ordinary save path. This
// is a convenience over the settings service, not a second way to write config
// that could skip a rule.
async function apply(values, adminId) {
  await settings.load();
  // Keep the older SMTP host input compatible; provider secrets are configured
  // separately with the dedicated administrator editor.
  const allowed = new Set([...ESSENTIALS.filter((e) => e.key !== 'mail.mode').map((e) => e.key), 'mail.smtpHost']);
  const entries = {};
  for (const [key, value] of Object.entries(values || {})) {
    if (!allowed.has(key)) continue;
    entries[key] = value;
  }
  if (!Object.keys(entries).length) {
    return { ok: false, problems: ['nothing to set'] };
  }
  const result = await settings.save(entries, adminId);
  if (!result.ok) return result;
  return { ok: true, changed: result.changed, essentials: essentials() };
}

// A test mail, backed by the real sender. Returns what actually happened rather
// than whether the call returned.
async function testMail(to) {
  const address = String(to || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return { ok: false, error: 'A valid recipient address is required' };
  try {
    await settings.load();
    const described = mail.describe();
    if (described.mode === 'disabled') return { ok: false, error: 'Choose a mail provider before sending a test' };
    if (!described.ready) return { ok: false, error: 'The selected mail provider is not configured' };
    const result = await mail.send({
      to: address,
      subject: 'Trycord test message', kind: 'test',
      text: 'This is a test from your Trycord instance.',
    });
    return result.delivered ? { ok: true, mode: result.mode }
      : { ok: false, error: 'The selected provider did not accept the test message' };
  } catch (e) {
    return { ok: false, error: 'The selected provider did not accept the test message' };
  }
}

module.exports = { essentials, apply, testMail };
