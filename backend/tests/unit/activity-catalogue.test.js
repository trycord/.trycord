'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogue, availability, modeAvailable, quickPlayMode } = require('../../src/services/activities/catalogue');
const config = require('../../src/services/settings');

const reader = (values = {}) => (key, fallback) => values[key] ?? fallback;

test('only registered playable modes have unique flag and real configuration keys', () => {
  const registeredModes = catalogue.flatMap(activity => activity.modes);
  assert.deepEqual(catalogue.map(activity => activity.id), ['sketch', 'relay', 'bridge', 'containment', 'blackout', 'sovereign', 'velocity', 'andromeda']);
  assert.equal(new Set(registeredModes.map(mode => mode.legacyFlag)).size, registeredModes.length);
  for (const entry of catalogue) {
    assert.equal(config.SCHEMA.find(setting=>setting.key===entry.enableSetting)?.type,'boolean');
    assert.ok(entry.modes.every(mode=>mode.enableSetting===entry.enableSetting));
  }
  for (const mode of registeredModes) {
    assert.equal(config.SCHEMA.find(entry => entry.key === mode.setting)?.type, 'boolean');
  }
});

test('legacy flags keep their existing shape and independently respect voice availability', () => {
  const off = { sketch: false, relayPractice: false, relayVersus: false };
  assert.deepEqual(availability(reader(), true), off);
  const read = reader({
    'activities.sketch': true,
    'activities.relayPractice': true,
    'activities.relayVersus': true,
    'activities.relayQuickPlay': true,
  });
  assert.deepEqual(availability(read, false), { ...off, relayQuickPlay: true });
  assert.deepEqual(availability(read, true), { sketch: true, relayPractice: true, relayVersus: true, relayQuickPlay: true });
  assert.equal(modeAvailable(quickPlayMode, read, false), true);
  assert.equal(modeAvailable(quickPlayMode, reader(), false), false);
});

test('Sovereign and Blackout are independent and do not require voice', () => {
  const off = { sketch: false, relayPractice: false, relayVersus: false };
  assert.deepEqual(availability(reader({'activities.sovereignSolo':true}),false), {...off,sovereignSolo:true});
  assert.deepEqual(availability(reader({'activities.blackoutSolo':true}),false), {...off,blackoutSolo:true});
});

test('global and mode-class switches never grant an otherwise disabled activity', () => {
  const values = {
    'activities.relayQuickPlay':true,'activities.bridgeMultiplayer':true,
    'activities.relayPractice':true,'activities.sovereignSolo':true,
  };
  const off = { sketch:false,relayPractice:false,relayVersus:false };
  assert.deepEqual(availability(reader({...values,'activities.enabled':false}),true),off);
  assert.deepEqual(availability(reader({...values,'activities.soloEnabled':false}),true),
    {...off,relayQuickPlay:true,bridgeMultiplayer:true});
  assert.deepEqual(availability(reader({...values,'activities.multiplayerEnabled':false}),true),
    {...off,relayPractice:true,sovereignSolo:true});
});

test('missing, hidden, restart-only, default-on and reused mode switches fail the dashboard contract',()=>{
  const {dashboardSwitches}=require('../../src/services/activities/catalogue');
  const key='activities.relayPractice';
  for(const mutation of [
    () => null,
    s=>({...s,showIf:{key:'activities.enabled',value:true}}),
    s=>({...s,category:'general'}),
    s=>({...s,live:false}),
    s=>({...s,default:true}),
    s=>({...s,type:'string'}),
  ]){
    const changed=config.SCHEMA.map(s=>s.key===key?mutation(s):s).filter(Boolean);
    assert.throws(()=>dashboardSwitches(changed),/dashboard Activity switch: activities.relayPractice/);
  }
  const relay=catalogue.find(x=>x.id==='relay');
  const bad={...relay,modes:[...relay.modes,{...relay.modes[0],id:'duplicate',legacyFlag:'duplicate'}]};
  assert.throws(()=>dashboardSwitches(config.SCHEMA,[bad]),/duplicate dashboard Activity switch/);
  assert.equal(modeAvailable({...quickPlayMode},reader({'activities.relayQuickPlay':true}),false),false);
});
