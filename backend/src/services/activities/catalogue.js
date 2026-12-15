'use strict';

// Register only activities that have a working entry point. The registry does
// not start games, import simulators, or allocate session state.
function activity(id, name, enableSetting, modes) {
  return Object.freeze({ id, name, enableSetting,
    modes: Object.freeze(modes.map(mode => Object.freeze({ ...mode, enableSetting }))) });
}

const catalogue = Object.freeze([
  activity('sketch', 'Sketch Together', 'activities.sketch', [
    { id: 'draw', legacyFlag: 'sketch', setting: 'activities.sketch', surface: 'voice', kind: 'multiplayer' },
  ]),
  activity('relay', 'Relay', 'activities.relayEnabled', [
    { id: 'practice', legacyFlag: 'relayPractice', setting: 'activities.relayPractice', surface: 'voice', kind: 'solo' },
    { id: 'versus', legacyFlag: 'relayVersus', setting: 'activities.relayVersus', surface: 'voice', kind: 'multiplayer' },
    { id: 'quick-play', legacyFlag: 'relayQuickPlay', setting: 'activities.relayQuickPlay', surface: 'directory', kind: 'multiplayer', omitWhenDisabled: true },
  ]),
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

function modeAvailable(mode, read, voiceEnabled) {
  if (read('activities.enabled', true) !== true) return false;
  const category = mode.kind === 'solo' ? 'activities.soloEnabled' : 'activities.multiplayerEnabled';
  if (read(category, true) !== true) return false;
  if (mode.enableSetting !== mode.setting && read(mode.enableSetting, true) !== true) return false;
  return (mode.surface !== 'voice' || Boolean(voiceEnabled)) && read(mode.setting, false) === true;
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
module.exports = { catalogue, availability, modeAvailable, quickPlayMode, standaloneMode };
