/**
 * Containment: an abstract signal-stabilisation puzzle, not a model of
 * physical machinery. All values are fictional lattice units (0–100).
 */
export const SCENARIO_VERSION = 1;
export const SCENARIO_ID = 'shattered-refrain';
export const SCENARIO_CHOICES = Object.freeze({
  [SCENARIO_ID]: Object.freeze({ name: 'Shattered Refrain', chamber: '04', description: 'Recover a hot, noisy lattice.' }),
  'quiet-crossing': Object.freeze({ name: 'Quiet Crossing', chamber: '09', description: 'Start in band, but brace for a Glow surge every fourth round.' }),
});
export const ROUND_LIMIT = 40;
export const STATION_ACTIONS = Object.freeze({
  prism: Object.freeze(['shade', 'focus', 'weave', 'wait']),
  echo: Object.freeze(['hush', 'align', 'listen', 'wait']),
});
const STATIONS = Object.keys(STATION_ACTIONS);

const effects = {
  prism: {
    shade: { glow: -14, dissonance: 3, text: 'Shade softened Glow but sent a ripple to Echo.' },
    focus: { glow: -6, dissonance: 0, text: 'Focus kept Glow from drifting.' },
    weave: { glow: 1, dissonance: 2, text: 'Weave pushed energy into the Lattice.' },
    wait: { glow: 0, dissonance: 0, text: 'Prism held its input.' },
  },
  echo: {
    hush: { glow: 1, dissonance: -13, text: 'Hush quieted Dissonance but added a point of Glow.' },
    align: { glow: 2, dissonance: -7, text: 'Align quieted Dissonance and prepared the Lattice for Weave.' },
    listen: { glow: 0, dissonance: -3, text: 'Listen eased Dissonance without adding Glow.' },
    wait: { glow: 0, dissonance: 0, text: 'Echo held its input.' },
  },
};
export const ACTION_DESCRIPTIONS = Object.freeze(Object.fromEntries(STATIONS.map(station =>
  [station, Object.freeze(Object.fromEntries(Object.entries(effects[station]).map(([action, detail]) => [action, detail.text])))]
)));

const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const reject = code => ({ ok: false, code });
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const inBand = (glow, dissonance) => glow >= 32 && glow <= 65 && dissonance <= 42;

export function createScenario({ seed, staffed = ['prism'], scenario = SCENARIO_ID } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Containment seed must be uint32.');
  if (!Array.isArray(staffed) || staffed.length > STATIONS.length || new Set(staffed).size !== staffed.length
    || [...staffed].some(station => !STATIONS.includes(station))) throw new RangeError('Invalid Containment stations.');
  if (!Object.hasOwn(SCENARIO_CHOICES, scenario)) throw new RangeError('Unknown Containment scenario.');
  const crossing = scenario === 'quiet-crossing';
  return {
    version: SCENARIO_VERSION,
    scenario,
    seed: seed === 0 ? 0 : seed,
    staffed: STATIONS.filter(station => staffed.includes(station)),
    round: 0,
    phase: 'balance',
    result: 'running',
    failure: null,
    glow: crossing ? 48 : 73,
    dissonance: crossing ? 26 : 54,
    lattice: crossing ? 15 : 24,
    fracture: crossing ? 18 : 6,
    streak: 0,
    report: [],
    log: [],
  };
}

function disturbanceAt(seed, round, scenario) {
  // Indexed rather than stateful so a saved scenario needs no hidden RNG
  // cursor, and the same round has identical forcing for every staffing mode.
  let number = (seed ^ Math.imul(round, 0x9e3779b9)) >>> 0;
  number = Math.imul(number ^ (number >>> 16), 0x7feb352d) >>> 0;
  number = Math.imul(number ^ (number >>> 15), 0x846ca68b) >>> 0;
  number = (number ^ (number >>> 16)) >>> 0;
  if (scenario === 'quiet-crossing') {
    return { glow: (round % 4 === 0 ? 13 : 3) + number % 4, dissonance: 3 + (number >>> 9) % 4 };
  }
  return { glow: 4 + number % 5, dissonance: 2 + (number >>> 9) % 4 };
}

function prismAssist(state, forecast, echoHint) {
  const values = effects.echo[echoHint] || effects.echo.align;
  const glow = state.glow + forecast.glow + values.glow;
  if (glow > 62) return 'shade';
  if (state.phase !== 'balance' && state.lattice < 89
    && inBand(glow + 1, state.dissonance + forecast.dissonance + values.dissonance + 2)) return 'weave';
  if (glow - 6 < 32) return 'wait';
  return 'focus';
}

function echoAssist(state, forecast, prism) {
  const values = effects.prism[prism];
  const glow = state.glow + forecast.glow + values.glow;
  const dissonance = state.dissonance + forecast.dissonance + values.dissonance;
  if (dissonance > 45) return 'hush';
  if (prism === 'weave' && glow + 2 <= 65) return 'align';
  if (dissonance > 35 && glow + 2 <= 65) return 'align';
  return 'listen';
}

function resolveControls(state, submitted, forecast) {
  const order = {};
  if (!isObject(submitted) || Object.keys(submitted).some(station => !state.staffed.includes(station))) {
    return reject('INVALID_STATION');
  }
  for (const station of state.staffed) {
    if (!Object.hasOwn(submitted, station) || !STATION_ACTIONS[station].includes(submitted[station])) {
      return reject('INVALID_ACTION');
    }
    order[station] = submitted[station];
  }
  // With two vacant seats, Prism proposes against a conservative Echo action
  // then Echo reacts to that proposal. Neither changes a staffed input.
  const prism = order.prism ?? prismAssist(state, forecast, order.echo);
  const echo = order.echo ?? echoAssist(state, forecast, prism);
  return { ok: true, order, prism, echo };
}

export function advanceScenario(state, submitted = {}) {
  if (state.result !== 'running') return reject('SCENARIO_COMPLETE');
  const round = state.round + 1;
  const forecast = disturbanceAt(state.seed, round, state.scenario);
  const controls = resolveControls(state, submitted, forecast);
  if (!controls.ok) return controls;
  const { prism, echo, order } = controls;
  const a = effects.prism[prism], b = effects.echo[echo];
  const report = [
    { code: 'disturbance', text: 'The disturbance added ' + forecast.glow + ' Glow and ' + forecast.dissonance + ' Dissonance.' },
    { code: 'prism', text: a.text, action: prism, assistant: !state.staffed.includes('prism') },
    { code: 'echo', text: b.text, action: echo, assistant: !state.staffed.includes('echo') },
  ];

  const glow = clamp(state.glow + forecast.glow + a.glow + b.glow);
  const spill = glow > 69 ? 5 : 0;
  const dissonance = clamp(state.dissonance + forecast.dissonance + a.dissonance + b.dissonance + spill);
  if (spill) report.push({ code: 'spill', text: 'High Glow fed a 5-point Dissonance echo.' });

  const safe = inBand(glow, dissonance);
  const latticeDelta = prism === 'weave' ? (safe ? echo === 'align' ? 14 : 8 : -7)
    : safe ? prism === 'focus' ? 3 : 1 : -2;
  const lattice = clamp(state.lattice + latticeDelta);
  if (prism === 'weave') {
    report.push({ code: safe ? 'woven' : 'misweave', text: !safe
      ? 'Weave landed outside the balance band: the Lattice lost 7.'
      : echo === 'align' ? 'Alignment carried the Weave: the Lattice gained 14.' : 'The Lattice gained 8 from Weave.' });
  }

  const overload = glow >= 86 || glow <= 18 || dissonance >= 67;
  const fractureDelta = overload ? 16 : safe ? -5 : 2;
  const fracture = clamp(state.fracture + fractureDelta);
  if (overload) report.push({ code: 'fracture', text: 'The unstable signal added 16 Fracture.' });

  let phase = state.phase;
  let result = 'running';
  let failure = null;
  let streak = state.streak;
  if (fracture >= 100) {
    result = 'lost';
    failure = 'fractured';
    report.push({ code: 'lost', text: 'The Lattice fractured before you could contain the signal.' });
  } else if (phase === 'balance') {
    streak = safe ? streak + 1 : 0;
    if (streak >= 2) {
      phase = 'weave';
      streak = 0;
      report.push({ code: 'weaveUnlocked', text: 'Balance held for two rounds. Raise the Lattice to 68 or more.' });
    }
  } else if (phase === 'weave') {
    if (safe && lattice >= 68) {
      phase = 'hold';
      streak = 0;
      report.push({ code: 'holdUnlocked', text: 'The pattern is woven. Hold balance and Lattice 68+ for four rounds.' });
    }
  } else {
    streak = safe && lattice >= 68 ? streak + 1 : 0;
    if (streak >= 4) {
      result = 'won';
      report.push({ code: 'won', text: 'The pattern held for four rounds. The signal is contained.' });
    }
  }
  if (result === 'running' && round >= ROUND_LIMIT) {
    result = 'lost';
    failure = 'outOfRounds';
    report.push({ code: 'lost', text: 'The final round ended before the pattern held.' });
  }
  return { ok: true, state: {
    ...state, round, phase, result, failure, glow, dissonance, lattice, fracture, streak, report,
    log: [...state.log, order],
  } };
}

export function projectScenario(state) {
  const { log: _private, ...publicState } = state;
  return {
    ...publicState,
    staffed: [...state.staffed],
    report: state.report.map(entry => ({ ...entry })),
    remainingRounds: ROUND_LIMIT - state.round,
    forecast: state.result === 'running' ? disturbanceAt(state.seed, state.round + 1, state.scenario) : null,
    goal: state.phase === 'balance' ? { measure: 'streak', target: 2, current: state.streak }
      : state.phase === 'weave' ? { measure: 'lattice', target: 68, current: state.lattice }
        : { measure: 'streak', target: 4, current: state.streak },
    balanceBand: { glowMin: 32, glowMax: 65, dissonanceMax: 42, holdLatticeMin: 68 },
  };
}

export function saveScenario(state) {
  return {
    version: SCENARIO_VERSION, scenario: state.scenario,
    seed: state.seed, staffed: [...state.staffed], orders: state.log.map(order => ({ ...order })),
  };
}

export function loadScenario(save) {
  if (!isObject(save) || save.version !== SCENARIO_VERSION || !Object.hasOwn(SCENARIO_CHOICES, save.scenario)
    || !Array.isArray(save.orders) || save.orders.length > ROUND_LIMIT || !Array.isArray(save.staffed)) {
    throw new RangeError('Invalid Containment save.');
  }
  let state = createScenario({ seed: save.seed, staffed: save.staffed, scenario: save.scenario });
  for (const order of save.orders) {
    if (!isObject(order)) throw new RangeError('Invalid Containment order in save.');
    const next = advanceScenario(state, order);
    if (!next.ok) throw new RangeError('Invalid Containment order in save: ' + next.code);
    state = next.state;
  }
  return state;
}
