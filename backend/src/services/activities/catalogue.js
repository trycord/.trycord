'use strict';

// Register only activities that have a working entry point. The registry does
// not start games, import simulators, or allocate session state.
function activity(id, name, enableSetting, modes, options = []) {
  return Object.freeze({ id, name, enableSetting, options: Object.freeze(options),
    modes: Object.freeze(modes.map(mode => Object.freeze({ ...mode, enableSetting }))) });
}

const catalogue = Object.freeze([
  activity('sketch', 'Sketch Together', 'activities.sketch', [
    { id: 'draw', legacyFlag: 'sketch', setting: 'activities.sketch', surface: 'voice', kind: 'multiplayer' },
  ]),
  activity('relay', 'Relay', 'activities.relayEnabled', [
    { id: 'defense', legacyFlag: 'relayDefense', setting: 'activities.relayDefense', surface: 'voice', kind: 'multiplayer', omitWhenDisabled: true },
    { id: 'signal-recovery', legacyFlag: 'relayMissions', setting: 'activities.relayMissions', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
    { id: 'practice', legacyFlag: 'relayPractice', setting: 'activities.relayPractice', surface: 'voice', kind: 'solo' },
    { id: 'versus', legacyFlag: 'relayVersus', setting: 'activities.relayVersus', surface: 'voice', kind: 'multiplayer' },
    { id: 'quick-play', legacyFlag: 'relayQuickPlay', setting: 'activities.relayQuickPlay', surface: 'directory', kind: 'multiplayer', omitWhenDisabled: true },
  ], ['activities.relayMaxTeamSize', 'activities.relayPhysics', 'activities.relayElevatedArenas',
    'activities.relayLoadoutStats', 'activities.relayBotFallback', 'activities.relayLobbyBots', 'activities.relayRounds']),
  activity('bridge', 'Bridge', 'activities.bridgeEnabled', [
    { id: 'rescue', legacyFlag: 'bridgeSolo', setting: 'activities.bridgeSolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
    { id: 'crew', legacyFlag: 'bridgeMultiplayer', setting: 'activities.bridgeMultiplayer', surface: 'voice', kind: 'multiplayer', omitWhenDisabled: true },
  ]),
  activity('containment', 'Containment', 'activities.containmentEnabled', [
    { id: 'scenario', legacyFlag: 'containmentSolo', setting: 'activities.containmentSolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
  ]),
  activity('blackout', 'Blackout', 'activities.blackoutEnabled', [
    { id: 'scenario', legacyFlag: 'blackoutSolo', setting: 'activities.blackoutSolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
  ]),
  activity('sovereign', 'Sovereign', 'activities.sovereignEnabled', [
    { id: 'scenario', legacyFlag: 'sovereignSolo', setting: 'activities.sovereignSolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
  ]),
  activity('velocity', 'Velocity', 'activities.velocityEnabled', [
    { id: 'race', legacyFlag: 'velocitySolo', setting: 'activities.velocitySolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
  ]),
  activity('andromeda', 'Andromeda', 'activities.andromedaEnabled', [
    { id: 'campaign', legacyFlag: 'andromedaSolo', setting: 'activities.andromedaSolo', surface: 'directory', kind: 'solo', omitWhenDisabled: true },
  ]),
]);

const globalSwitches = ['activities.enabled', 'activities.soloEnabled', 'activities.multiplayerEnabled'];
const registeredModes = new Set(catalogue.flatMap(entry => entry.modes));

// One contract drives both server admission and administrative discovery.
// Refuse to boot or pass CI if a new entry cannot be switched off live.
function dashboardSwitches(schema, entries = catalogue) {
  const keys = new Map(), ids = new Set(), flags = new Set();
  function add(key, kind) {
    const matches = schema.filter(setting => setting.key === key);
    const setting = matches[0];
    const valid = typeof key === 'string' && /^activities\.[A-Za-z][A-Za-z0-9]*$/.test(key)
      && matches.length === 1 && setting.category === 'activities' && setting.type === 'boolean'
      && setting.live === true && !setting.showIf && typeof setting.label === 'string' && setting.label.trim()
      && typeof setting.default === 'boolean' && (kind !== 'mode' || setting.default === false);
    if (!valid || keys.has(key)) throw new Error('Invalid or duplicate dashboard Activity switch: ' + key);
    keys.set(key, kind);
  }
  for (const key of globalSwitches) add(key, 'global');
  for (const entry of entries) {
    if (!/^[a-z][a-z0-9-]*$/.test(entry.id || '') || typeof entry.name !== 'string' || !entry.name.trim() || ids.has(entry.id) || !entry.modes.length) throw new Error('Invalid Activity registration: ' + entry.id);
    ids.add(entry.id);
    add(entry.enableSetting, 'activity');
    const modeIds = new Set();
    for (const mode of entry.modes) {
      if (!mode.id || modeIds.has(mode.id) || !mode.legacyFlag || flags.has(mode.legacyFlag)
          || mode.enableSetting !== entry.enableSetting || !['directory','voice'].includes(mode.surface)
          || !['solo','multiplayer'].includes(mode.kind)) throw new Error('Invalid Activity mode: ' + entry.id + '/' + mode.id);
      modeIds.add(mode.id);
      flags.add(mode.legacyFlag);
      // Preserve the deployed Sketch flag that serves both its single mode and master.
      if (entry.id === 'sketch' && mode.id === 'draw' && mode.setting === entry.enableSetting) continue;
      add(mode.setting, 'mode');
    }
  }
  return keys;
}

function modeBlockReason(mode, read, voiceEnabled) {
  if (!registeredModes.has(mode)) return 'unregistered';
  if (read('activities.enabled', true) !== true) return 'activities-off';
  if (mode.enableSetting !== mode.setting && read(mode.enableSetting, true) !== true) return 'game-off';
  if (read(mode.setting, false) !== true) return 'mode-off';
  const category = mode.kind === 'solo' ? 'activities.soloEnabled' : 'activities.multiplayerEnabled';
  if (read(category, true) !== true) return mode.kind === 'solo' ? 'solo-off' : 'multiplayer-off';
  if (mode.surface === 'voice' && !voiceEnabled) return 'voice-off';
  return null;
}

function modeAvailable(mode, read, voiceEnabled) {
  return modeBlockReason(mode, read, voiceEnabled) === null;
}

// Explain instance policy, not whether an account is eligible or a lobby has room.
function dashboardAvailability(read, voiceEnabled) {
  const policies = new Map();
  for (const entry of catalogue) {
    const reasons = entry.modes.map(mode => modeBlockReason(mode, read, voiceEnabled));
    const active = reasons.filter(reason => reason === null).length;
    policies.set(entry.enableSetting, {
      active, total: reasons.length, reasons: [...new Set(reasons.filter(Boolean))],
    });
    for (const [index, mode] of entry.modes.entries()) {
      if (mode.setting === entry.enableSetting) continue;
      const reason = reasons[index];
      policies.set(mode.setting, { active: reason === null ? 1 : 0, total: 1, reasons: reason ? [reason] : [] });
    }
  }
  return policies;
}

function availability(read, voiceEnabled) {
  const flags = {};
  for (const entry of catalogue) {
    for (const mode of entry.modes) {
      const enabled = modeAvailable(mode, read, voiceEnabled);
      if (enabled || !mode.omitWhenDisabled) flags[mode.legacyFlag] = enabled;
    }
  }
  return flags;
}

const quickPlayMode = catalogue.find(entry => entry.id === 'relay').modes.find(mode => mode.id === 'quick-play');
function standaloneMode(activityId, modeId) {
  return catalogue.find(entry => entry.id === activityId)?.modes
    .find(mode => mode.id === modeId && mode.surface === 'directory' && mode.kind === 'solo');
}
const dashboardGroups = new Map(catalogue.flatMap(({ id, name, enableSetting, modes, options }) => {
  const group = Object.freeze({ id, name });
  return [...new Set([enableSetting, ...modes.map(mode => mode.setting), ...options])]
    .map(key => [key, group]);
}));
module.exports = { catalogue, dashboardSwitches, dashboardGroups, dashboardAvailability, availability, modeAvailable, quickPlayMode, standaloneMode };
