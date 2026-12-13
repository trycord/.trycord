// Resolve and describe the built-in mail adapters.
'use strict';

// Registration order is the order the dashboard lists them in, which is why
// disabled comes last: it is the mode an operator picks deliberately, not the
// one they land on.
const REGISTRY = [
  require('./providers/smtp'),
  require('./providers/api'),
  ...require('./providers/transactional'),
  require('./providers/disabled'),
];

const BY_ID = new Map(REGISTRY.map((p) => [p.id, p]));

const MODES = REGISTRY.map((provider) => provider.id);

function isMode(value) {
  return MODES.includes(String(value || '').trim().toLowerCase());
}

function normaliseMode(value) {
  return String(value || '').trim().toLowerCase();
}

// null when the mode is unknown, which callers must treat as a refusal.
function providerFor(mode) {
  const m = normaliseMode(mode);
  if (!isMode(m)) return null;
  return BY_ID.get(m) || null;
}

// What the dashboard renders: every registered provider and the keys it reads.
// Derived from the registry, so a provider added here appears without a screen
// being written for it, and one that is not registered cannot be chosen.
function catalogue() {
  return REGISTRY.map((p) => ({
    mode: p.id,
    label: p.label,
    summary: p.summary,
    settings: p.settings,
    secrets: p.secrets,
    defaults: p.defaults || {},
  }));
}

module.exports = { MODES, REGISTRY, catalogue, providerFor, isMode, normaliseMode };
