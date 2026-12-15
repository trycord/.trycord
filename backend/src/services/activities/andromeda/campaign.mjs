import { generateGalaxy, GALAXY_LIMITS, GALAXY_VERSION } from './galaxy.mjs';

export const CAMPAIGN_VERSION = 1;
export const CAMPAIGN_LIMITS = Object.freeze({ maxRounds: 800, maxRivals: 4, maxBalance: 100000 });
export const CAMPAIGN_RULES = deepFreeze({
  production: {
    surveyor: { alloy: 24, science: 0, rounds: 2 },
    colonyVessel: { alloy: 52, science: 0, rounds: 3 },
    foundry: { alloy: 50, science: 8, rounds: 3, technology: 'industrialEcology' },
  },
  technology: {
    surveyNetwork: { alloy: 12, science: 24, rounds: 3 },
    industrialEcology: { alloy: 28, science: 35, rounds: 4, requires: 'surveyNetwork' },
  },
  exploration: { alloy: 5, science: 0, rounds: 2 },
  colonization: { alloy: 20, science: 0, rounds: 3 },
  income: { colony: { alloy: 8, science: 3 }, foundry: { alloy: 8, science: 0 } },
});

function deepFreeze(value) {
  for (const part of Object.values(value)) if (part && typeof part === 'object') deepFreeze(part);
  return Object.freeze(value);
}
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => typeof key === 'string' && Object.hasOwn(value, key);
const reject = code => ({ ok: false, code });

function neighboursOf(galaxy) {
  const adjacency = galaxy.systems.map(() => []);
  for (const { from, to } of galaxy.lanes) {
    adjacency[from].push(to);
    adjacency[to].push(from);
  }
  return adjacency.map(row => row.sort((a, b) => a - b));
}

function hopDistances(adjacency, start) {
  const distances = new Int16Array(adjacency.length).fill(-1);
  const pending = [start];
  distances[start] = 0;
  for (let cursor = 0; cursor < pending.length; cursor++) {
    for (const next of adjacency[pending[cursor]]) {
      if (distances[next] !== -1) continue;
      distances[next] = distances[pending[cursor]] + 1;
      pending.push(next);
    }
  }
  return distances;
}

function homesFor(adjacency, count) {
  // Seed the first home from the existing deterministic layout order, then
  // maximise the nearest-home distance for each additional faction.
  const homes = [0];
  const nearest = hopDistances(adjacency, homes[0]);
  while (homes.length < count) {
    let candidate = 0;
    for (let id = 1; id < nearest.length; id++) if (nearest[id] > nearest[candidate]) candidate = id;
    homes.push(candidate);
    const distances = hopDistances(adjacency, candidate);
    for (let id = 0; id < nearest.length; id++) nearest[id] = Math.min(nearest[id], distances[id]);
  }
  return homes;
}

export function createCampaign(options) {
  if (!isObject(options)) throw new TypeError('Expected campaign options.');
  const { rivals = 2 } = options;
  if (!Number.isInteger(rivals) || rivals < 0 || rivals > CAMPAIGN_LIMITS.maxRivals) {
    throw new RangeError('Andromeda requires zero to four rival factions.');
  }
  const galaxy = generateGalaxy(options);
  const adjacency = neighboursOf(galaxy);
  const homes = homesFor(adjacency, rivals + 1);
  const factions = homes.map((home, index) => ({
    id: index === 0 ? 'player' : 'rival-' + index,
    home,
    alloy: 90,
    science: 24,
    ships: { surveyor: 1, colonyVessel: 1 },
    foundries: 0,
    technology: [],
    revealed: [home],
    jobs: { industry: null, science: null, mission: null, survey: null },
  }));
  const owners = galaxy.systems.map(system => factions.find(faction => faction.home === system.id)?.id ?? null);
  return {
    version: CAMPAIGN_VERSION, galaxy, adjacency,
    options: { seed: galaxy.seed, shape: galaxy.shape, systemCount: galaxy.systemCount, rivals },
    round: 0, factions, owners, messages: [], playerLog: [],
  };
}

function copyForUpdate(state) {
  return {
    ...state,
    factions: state.factions.map(faction => ({
      ...faction,
      jobs: { ...faction.jobs },
      ships: { ...faction.ships },
      technology: [...faction.technology],
      revealed: [...faction.revealed],
    })),
    owners: [...state.owners],
    messages: [...state.messages],
  };
}

function orderDetails(state, faction, order) {
  if (state.round >= CAMPAIGN_LIMITS.maxRounds || state.owners.every(Boolean)) return reject('CAMPAIGN_COMPLETE');
  if (!isObject(order)) return reject('INVALID_ORDER');
  let slot, cost, command, ship;
  switch (order.type) {
    case 'produce':
      if (!own(CAMPAIGN_RULES.production, order.item)) return reject('UNKNOWN_PRODUCTION');
      cost = CAMPAIGN_RULES.production[order.item];
      if (cost.technology && !faction.technology.includes(cost.technology)) return reject('TECHNOLOGY_REQUIRED');
      slot = 'industry';
      command = { type: 'produce', item: order.item };
      break;
    case 'research':
      if (!own(CAMPAIGN_RULES.technology, order.technology)) return reject('UNKNOWN_TECHNOLOGY');
      if (faction.technology.includes(order.technology)) return reject('ALREADY_RESEARCHED');
      cost = CAMPAIGN_RULES.technology[order.technology];
      if (cost.requires && !faction.technology.includes(cost.requires)) return reject('TECHNOLOGY_REQUIRED');
      slot = 'science';
      command = { type: 'research', technology: order.technology };
      break;
    case 'explore':
    case 'colonize': {
      const id = order.systemId;
      if (!Number.isInteger(id) || id < 0 || id >= state.galaxy.systemCount) return reject('INVALID_SYSTEM');
      const explored = faction.revealed.includes(id);
      if (order.type === 'explore') {
        if (explored || !state.adjacency[id].some(next => faction.revealed.includes(next))) return reject('NOT_ON_FRONTIER');
        if ([faction.jobs.mission, faction.jobs.survey].some(job =>
          job?.order.type === 'explore' && job.order.systemId === id)) return reject('SURVEY_IN_PROGRESS');
        ship = 'surveyor';
        cost = CAMPAIGN_RULES.exploration;
      } else {
        const adjacentColony = state.adjacency[id].some(next => state.owners[next] === faction.id);
        // Reject out-of-range/unexplored targets before checking the actual
        // occupation, so a failed order can't disclose an unseen rival.
        if (!explored || !adjacentColony) return reject('NOT_COLONIZABLE');
        if (state.owners[id] !== null) return reject('SYSTEM_OCCUPIED');
        ship = 'colonyVessel';
        cost = CAMPAIGN_RULES.colonization;
      }
      if (!faction.ships[ship]) return reject('SHIP_REQUIRED');
      // Keep old saves and rival initiative unchanged. Only the player can
      // launch a reserve surveyor while the main mission is underway.
      slot = order.type === 'explore' && faction.id === 'player' && faction.jobs.mission ? 'survey' : 'mission';
      command = { type: order.type, systemId: id };
      break;
    }
    default:
      return reject('INVALID_ORDER');
  }
  if (faction.jobs[slot]) return reject('QUEUE_BUSY');
  if (faction.alloy < cost.alloy || faction.science < cost.science) return reject('INSUFFICIENT_RESOURCES');
  const expedited = command.type === 'explore' && faction.technology.includes('surveyNetwork');
  const finishesAt = state.round + cost.rounds - Number(expedited);
  if (finishesAt > CAMPAIGN_LIMITS.maxRounds) return reject('TOO_LATE');
  // Normalise all inputs to the minimal order shape for durable replay.
  return { ok: true, slot, cost, command, ship, finishesAt };
}

function applyOrder(state, faction, details) {
  const { slot, cost, ship, command, finishesAt } = details;
  faction.alloy -= cost.alloy;
  faction.science -= cost.science;
  if (ship) faction.ships[ship]--;
  faction.jobs[slot] = { order: command, finishesAt };
}

export function submitOrder(state, command) {
  const details = orderDetails(state, state.factions[0], command);
  if (!details.ok) return details;
  const next = copyForUpdate(state);
  applyOrder(next, next.factions[0], details);
  next.playerLog = [...state.playerLog, { round: state.round, order: details.command }];
  return { ok: true, state: next };
}

function message(state, faction, kind, value) {
  state.messages.push({ factionId: faction.id, round: state.round, kind, value });
}

function resolveJob(state, faction, slot) {
  const job = faction.jobs[slot];
  if (!job || job.finishesAt > state.round) return;
  faction.jobs[slot] = null;
  const order = job.order;
  if (order.type === 'produce') {
    if (order.item === 'foundry') faction.foundries++;
    else faction.ships[order.item]++;
    message(state, faction, 'produced', order.item);
  } else if (order.type === 'research') {
    faction.technology.push(order.technology);
    message(state, faction, 'researched', order.technology);
  } else if (order.type === 'explore') {
    faction.ships.surveyor++;
    if (!faction.revealed.includes(order.systemId)) faction.revealed.push(order.systemId);
    message(state, faction, 'explored', order.systemId);
  } else if (state.owners[order.systemId] === null) {
    state.owners[order.systemId] = faction.id;
    message(state, faction, 'colonized', order.systemId);
  } else {
    faction.ships.colonyVessel++;
    message(state, faction, 'colonizationConflict', order.systemId);
  }
}

function nearby(state, faction) {
  const visible = new Set();
  for (const [id, owner] of state.owners.entries()) {
    if (owner !== faction.id) continue;
    visible.add(id);
    for (const next of state.adjacency[id]) visible.add(next);
  }
  return visible;
}

function chooseRivalActions(state, faction) {
  const actions = [];
  if (!faction.jobs.science) {
    const next = ['surveyNetwork', 'industrialEcology'].find(technology => !faction.technology.includes(technology));
    if (next) actions.push({ type: 'research', technology: next });
  }
  if (!faction.jobs.mission) {
    const local = nearby(state, faction);
    const known = new Set(faction.revealed);
    const candidates = [...local].filter(id => known.has(id) && state.owners[id] === null).sort((a, b) => a - b);
    if (candidates.length) actions.push({ type: 'colonize', systemId: candidates[0] });
    const explore = [...local].filter(id => !known.has(id)).sort((a, b) => a - b);
    if (explore.length) actions.push({ type: 'explore', systemId: explore[0] });
  }
  if (!faction.jobs.industry) {
    const hasColonyMission = faction.jobs.mission?.order.type === 'colonize';
    if (!hasColonyMission && !faction.ships.colonyVessel) actions.push({ type: 'produce', item: 'colonyVessel' });
    else if (!faction.foundries) actions.push({ type: 'produce', item: 'foundry' });
  }
  return actions;
}

export function advanceCampaign(state) {
  if (state.round >= CAMPAIGN_LIMITS.maxRounds || state.owners.every(Boolean)) return state;
  const next = copyForUpdate(state);
  next.round++;

  // Contested colonies that complete on the same round use a rotating,
  // deterministic initiative, not arrival order or a permanent first seat.
  for (let i = 0; i < next.factions.length; i++) {
    const faction = next.factions[(next.round + i) % next.factions.length];
    for (const slot of ['industry', 'science', 'mission', 'survey']) resolveJob(next, faction, slot);
  }
  const colonies = new Map(next.factions.map(faction => [faction.id, 0]));
  for (const owner of next.owners) if (owner) colonies.set(owner, colonies.get(owner) + 1);
  for (const faction of next.factions) {
    const count = colonies.get(faction.id);
    faction.alloy = Math.min(CAMPAIGN_LIMITS.maxBalance, faction.alloy + count * CAMPAIGN_RULES.income.colony.alloy
      + faction.foundries * CAMPAIGN_RULES.income.foundry.alloy);
    faction.science = Math.min(CAMPAIGN_LIMITS.maxBalance, faction.science + count * CAMPAIGN_RULES.income.colony.science);
    if (faction.id === 'player') continue;
    for (const order of chooseRivalActions(next, faction)) {
      const details = orderDetails(next, faction, order);
      if (details.ok) applyOrder(next, faction, details);
    }
  }
  // The outcome log is private and bounded; durable replays retain actions
  // rather than duplicating these derived notifications in storage.
  if (next.messages.length > 200) next.messages = next.messages.slice(-200);
  return next;
}

export function projectCampaign(state, factionId = 'player') {
  const faction = state.factions.find(entry => entry.id === factionId);
  if (!faction) throw new RangeError('Unknown Andromeda faction.');
  const known = new Set(faction.revealed);
  const local = nearby(state, faction);
  const frontier = new Set();
  for (const id of known) for (const next of state.adjacency[id]) if (!known.has(next)) frontier.add(next);
  const visible = state.galaxy.systems.filter(system => known.has(system.id) || frontier.has(system.id));
  const systems = visible.map(system => {
    const { id } = system;
    if (!known.has(id)) return { ...system, visibility: 'frontier' };
    return local.has(id) ? { ...system, visibility: 'observed', owner: state.owners[id] } : { ...system, visibility: 'charted' };
  });
  const lanes = state.galaxy.lanes
    .filter(({ from, to }) => (known.has(from) && (known.has(to) || frontier.has(to))) || (known.has(to) && frontier.has(from)))
    .map(lane => ({ ...lane }));
  return {
    round: state.round, complete: state.round >= CAMPAIGN_LIMITS.maxRounds || state.owners.every(Boolean),
    factionId, extent: GALAXY_LIMITS.extent,
    alloy: faction.alloy, science: faction.science, foundries: faction.foundries,
    technology: [...faction.technology], ships: { ...faction.ships },
    jobs: Object.fromEntries(Object.entries(faction.jobs).map(([slot, job]) =>
      [slot, job ? { ...job, order: { ...job.order } } : null])),
    systems, lanes,
    messages: state.messages.filter(notice => notice.factionId === factionId).map(({ factionId: _omit, ...notice }) => notice),
  };
}

export function saveCampaign(state) {
  return {
    version: CAMPAIGN_VERSION,
    galaxyVersion: GALAXY_VERSION,
    options: { ...state.options },
    round: state.round,
    orders: state.playerLog.map(({ round, order }) => ({ round, order: { ...order } })),
  };
}

export function loadCampaign(save) {
  if (!isObject(save) || save.version !== CAMPAIGN_VERSION || save.galaxyVersion !== GALAXY_VERSION
    || !Number.isInteger(save.round) || save.round < 0 || save.round > CAMPAIGN_LIMITS.maxRounds
    || !Array.isArray(save.orders) || save.orders.length > 4 * (save.round + 1)) {
    throw new RangeError('Invalid Andromeda save envelope.');
  }
  let state = createCampaign(save.options);
  for (const entry of save.orders) {
    if (!isObject(entry) || !Number.isInteger(entry.round) || entry.round < state.round || entry.round > save.round) {
      throw new RangeError('Invalid Andromeda order round.');
    }
    state = advanceTo(state, entry.round);
    const result = submitOrder(state, entry.order);
    if (!result.ok) throw new RangeError('Invalid Andromeda order in save: ' + result.code);
    state = result.state;
  }
  return advanceTo(state, save.round);
}

function advanceTo(state, round) {
  while (state.round < round) {
    const next = advanceCampaign(state);
    if (next === state) throw new RangeError('Andromeda save extends past the concluded campaign.');
    state = next;
  }
  return state;
}
