'use strict';

const DEFAULT_BOT_DIFFICULTY = 'regular';

// AI knobs only: no extra integrity, damage, range, movement speed or bypass of cover.
// Errors are radians; on every shot the error changes deterministically.
const profiles = Object.freeze(Object.fromEntries(Object.entries({
  recruit: { reaction: 900, cycle: 1360, turn: .18, error: .43, view: 155, cone: .46, memory: 850, plan: 1050, spacing: .10 },
  regular: { reaction: 450, cycle: 960, turn: .32, error: .10, view: 240, cone: .57, memory: 1400, plan: 650, spacing: .17 },
  veteran: { reaction: 355, cycle: 820, turn: .37, error: .075, view: 270, cone: .60, memory: 1650, plan: 575, spacing: .19 },
  elite:   { reaction: 270, cycle: 740, turn: .42, error: .048, view: 292, cone: .64, memory: 1950, plan: 530, spacing: .22 },
  master:  { reaction: 195, cycle: 665, turn: .47, error: .025, view: 315, cone: .67, memory: 2150, plan: 475, spacing: .25 },
}).map(([id, profile])=>[id,Object.freeze(profile)])));
const allowedDifficulties = Object.freeze([...Object.keys(profiles), 'adaptive']);
const isBotDifficulty = id => typeof id==='string' && allowedDifficulties.includes(id);

const ADAPT_STEP_MS = 12_000;
function blend(a, b, t) {
  return Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+(b[k]-a[k])*t]));
}

// Personal elimination/defeat deltas come from the authoritative simulation.
// Opponent bots do not enter the sample. Ties and inactivity do not change it.
function createAdaptiveProfile(botIds) {
  let team = null, level = 0, sampledAt = 0, before = 0, profile = profiles.regular;
  return (match, bot, now) => {
    let net = 0;
    for (const p of match.players.values()) {
      if (p.team !== bot.team && !botIds.has(p.id)) net += (p.eliminations??0)-(p.defeats??0);
    }
    if (team !== match) {
      team = match;
      sampledAt = now;
      before = net;
      level = 0;
      profile = profiles.regular;
    } else if (now-sampledAt>=ADAPT_STEP_MS) {
      const next = Math.max(-1,Math.min(1,level+Math.sign(net-before)*.2));
      if (next !== level) {
        level = next;
        profile = blend(profiles.regular,level < 0 ? profiles.recruit : profiles.veteran,Math.abs(level));
      }
      before = net;
      sampledAt = now;
    }
    return profile;
  };
}

module.exports={ DEFAULT_BOT_DIFFICULTY, allowedDifficulties, profiles, isBotDifficulty, createAdaptiveProfile };
