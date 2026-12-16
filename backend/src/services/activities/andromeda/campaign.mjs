import { generateGalaxy, GALAXY_LIMITS, GALAXY_VERSION } from './galaxy.mjs';

import { DISTRICTS, DISTRICT_LIMIT, establishColony, colonyMetrics, growColony } from './development.mjs';
export const CAMPAIGN_VERSION = 6;
export const CAMPAIGN_CALENDAR = Object.freeze({ startYear: 2120, midgameYear: 2400, lateGameYear: 2600, defaultVictoryYear: 2700, monthsPerYear: 12, daysPerMonth: 30 });
export function campaignDate(state) {
  const year = CAMPAIGN_CALENDAR.startYear + Math.floor(state.round / CAMPAIGN_CALENDAR.monthsPerYear);
  return {
    year, era: year >= state.options.endgameYear ? 'late' : year >= CAMPAIGN_CALENDAR.midgameYear ? 'midgame' : 'early',
    month: (state.round % CAMPAIGN_CALENDAR.monthsPerYear) + 1,
    day: state.dayOfMonth + 1,
  };
}
const LEGACY_MAX_ROUNDS = 800;
const CLASSIC_MAX_ROUNDS = 4160;
const maxVictoryYear = 3000;
const yearRound = year => (year - CAMPAIGN_CALENDAR.startYear) * CAMPAIGN_CALENDAR.monthsPerYear;
export const CAMPAIGN_LIMITS = Object.freeze({ maxRounds: yearRound(maxVictoryYear), maxVictoryYear, maxRivals: 4, maxBalance: 100000 });

function roundLimit(state) {
  return state.options.ruleset === 'classic' ? CLASSIC_MAX_ROUNDS
    : state.options.victoryYear ? yearRound(state.options.victoryYear) : CAMPAIGN_LIMITS.maxRounds;
}
function campaignComplete(state) {
  return state.round >= roundLimit(state) || (state.options.ruleset === 'classic' && state.owners.every(Boolean));
}

export const CAMPAIGN_RULES = deepFreeze({
  production: {
    surveyor: { alloy: 24, science: 0, minerals: 10, rounds: 2 },
    colonyVessel: { alloy: 52, science: 0, minerals: 20, rounds: 3 },
    foundry: { alloy: 50, science: 8, minerals: 22, energy: 8, rounds: 3, technology: 'industrialEcology' },
  },
  technology: {
    surveyNetwork: { alloy: 12, science: 24, energy: 10, rounds: 3 },
    industrialEcology: { alloy: 28, science: 35, energy: 18, rounds: 4, requires: 'surveyNetwork' },
  },
  exploration: { alloy: 5, science: 0, energy: 6, rounds: 2 },
  colonization: { alloy: 20, science: 0, energy: 12, minerals: 6, rounds: 3 },
  miningStation: { alloy: 30, science: 0, energy: 5, minerals: 10, rounds: 2, output: 12, upkeep: 4 },
  districts: DISTRICTS,
  districtLimit: DISTRICT_LIMIT,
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
  const { rivals = 2, ruleset = 'colonies', expandedEconomy = ruleset === 'colonies', orbitalMining = expandedEconomy && ruleset === 'colonies', endgameYear = CAMPAIGN_CALENDAR.lateGameYear,
    victoryYear = CAMPAIGN_CALENDAR.defaultVictoryYear } = options;
  if (typeof orbitalMining !== 'boolean' || (orbitalMining && (!expandedEconomy || ruleset!=='colonies')) || typeof expandedEconomy !== 'boolean' || !['classic','colonies'].includes(ruleset) ||
    !Number.isInteger(endgameYear) || endgameYear <= CAMPAIGN_CALENDAR.midgameYear || endgameYear > CAMPAIGN_LIMITS.maxVictoryYear ||
    !Number.isInteger(victoryYear) || (victoryYear !== 0 && (victoryYear < endgameYear || victoryYear > CAMPAIGN_LIMITS.maxVictoryYear))) {
    throw new RangeError('Invalid Andromeda campaign years or rules.');
  }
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
    energy: expandedEconomy ? 28 : 0,
    minerals: expandedEconomy ? 32 : 0,
    ships: { surveyor: 1, colonyVessel: 1 },
    foundries: 0,
    technology: [],
    revealed: [home],
    jobs: { industry: null, science: null, mission: null, survey: null },
  }));
  const owners = galaxy.systems.map(system => factions.find(faction => faction.home === system.id)?.id ?? null);
  return {
    version: CAMPAIGN_VERSION, galaxy, adjacency,
    options: { seed: galaxy.seed, shape: galaxy.shape, systemCount: galaxy.systemCount, rivals, ruleset, endgameYear, victoryYear, expandedEconomy, orbitalMining },
    round: 0, dayOfMonth: 0, factions, owners,
    development: owners.map(owner => owner && ruleset==='colonies' ? establishColony(true) : null),
    miningStations: owners.map(() => false),
    miningStationEnabled: owners.map(() => true),
    constructionShip: orbitalMining ? {id:CONSTRUCTION_SHIP,systemId:homes[0],assignment:null} : null,
    messages: [], playerLog: [],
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
    owners: [...state.owners], miningStations: [...state.miningStations], miningStationEnabled:[...state.miningStationEnabled],
    constructionShip: state.constructionShip ? {...state.constructionShip} : null,
    development: [...state.development],
    messages: [...state.messages],
  };
}

const CONSTRUCTION_SHIP='constructor-1';

function depositAt(state, id) {
  const {x,y}=state.galaxy.systems[id];
  const variation=((Math.imul(x,73856093)^Math.imul(y,19349663)^id)>>>0)%7;
  return {id:'belt-'+id+'-0',systemId:id,minerals:CAMPAIGN_RULES.miningStation.output-2+variation};
}

function constructionRoute(state, faction, from, to) {
  const known=new Set(faction.revealed), previous=new Map([[from,null]]), queue=[from];
  for(let i=0;i<queue.length && !previous.has(to);i++){
    for(const next of state.adjacency[queue[i]]) {
      if(previous.has(next)||!known.has(next)||(state.owners[next]!==null&&state.owners[next]!==faction.id))continue;
      previous.set(next,queue[i]);queue.push(next);
    }
  }
  if(!previous.has(to))return null;
  const route=[];
  for(let at=to;at!==null;at=previous.get(at))route.push(at);
  return route.reverse();
}

function orderDetails(state, faction, order) {
  if (campaignComplete(state)) return reject('CAMPAIGN_COMPLETE');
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
    case 'buildDistrict': {
      if (state.options.ruleset!=='colonies' || !own(DISTRICTS,order.district)) return reject('UNKNOWN_DISTRICT');
      const id=order.systemId;
      if (!Number.isInteger(id) || id<0 || id>=state.owners.length || state.owners[id]!==faction.id) return reject('COLONY_REQUIRED');
      const colony=state.development[id];
      if (!colony || colonyMetrics(colony).districtCount>=DISTRICT_LIMIT) return reject('DISTRICT_LIMIT');
      cost=DISTRICTS[order.district];
      if (cost.technology&&!faction.technology.includes(cost.technology)) return reject('TECHNOLOGY_REQUIRED');
      slot='industry';command={type:'buildDistrict',systemId:id,district:order.district};break;
    }
    case 'constructMiningStation': {
      if(!state.options.orbitalMining || faction.id!=='player')return reject('MINING_UNAVAILABLE');
      const id=order.systemId, vessel=state.constructionShip;
      if(!Number.isInteger(id)||id<0||id>=state.owners.length||state.owners[id]!==faction.id||!state.development[id])return reject('COLONY_REQUIRED');
      if (!faction.revealed.includes(id)||order.depositId!==depositAt(state,id).id)return reject('DEPOSIT_REQUIRED');
      if (state.miningStations[id])return reject('MINING_STATION_EXISTS');
      if (!vessel||order.shipId!==vessel.id)return reject('CONSTRUCTION_SHIP_REQUIRED');
      if (vessel.assignment)return reject('QUEUE_BUSY');
      const route=constructionRoute(state,faction,vessel.systemId,id);
      if(!route)return reject('CONSTRUCTION_ROUTE_REQUIRED');
      cost={...CAMPAIGN_RULES.miningStation,rounds:CAMPAIGN_RULES.miningStation.rounds+route.length};
      slot='industry';command={type:'constructMiningStation',systemId:id,shipId:vessel.id,depositId:order.depositId};break;
    }
    case 'buildMiningStation': {
      if(state.options.orbitalMining)return reject('CONSTRUCTION_SHIP_REQUIRED');
      if (!state.options.expandedEconomy || state.options.ruleset!=='colonies') return reject('MINING_UNAVAILABLE');
      const id=order.systemId;
      if (!Number.isInteger(id) || id<0 || id>=state.owners.length || state.owners[id]!==faction.id || !state.development[id]) return reject('COLONY_REQUIRED');
      if (state.miningStations[id]) return reject('MINING_STATION_EXISTS');
      cost=CAMPAIGN_RULES.miningStation;
      slot='industry';command={type:'buildMiningStation',systemId:id};break;
    }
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
  cost = { ...cost, energy: state.options.expandedEconomy ? cost.energy ?? 0 : 0, minerals: state.options.expandedEconomy ? cost.minerals ?? 0 : 0 };
  if (faction.alloy < cost.alloy || faction.science < cost.science || faction.energy < cost.energy || faction.minerals < cost.minerals) return reject('INSUFFICIENT_RESOURCES');
  const expedited = command.type === 'explore' && faction.technology.includes('surveyNetwork');
  const finishesAt = state.round + cost.rounds - Number(expedited);
  if (finishesAt > roundLimit(state)) return reject('TOO_LATE');
  // Normalise all inputs to the minimal order shape for durable replay.
  return { ok: true, slot, cost, command, ship, finishesAt };
}

function applyOrder(state, faction, details) {
  const { slot, cost, ship, command, finishesAt } = details;
  faction.alloy -= cost.alloy;
  faction.science -= cost.science;
  faction.energy -= cost.energy;
  faction.minerals -= cost.minerals;
  if (ship) faction.ships[ship]--;
  faction.jobs[slot] = { order: command, finishesAt };
  if(command.type==='constructMiningStation'){
    const vessel=state.constructionShip;
    const route=constructionRoute(state,faction,vessel.systemId,command.systemId);
    vessel.assignment={systemId:command.systemId,depositId:command.depositId,route,departedAt:state.round,arrivesAt:state.round+route.length,finishesAt};
  }
}

export function submitOrder(state, command) {
  if(command?.type==='setMiningStationEnabled'){
    if(campaignComplete(state))return reject('CAMPAIGN_COMPLETE');
    const {systemId,enabled}=command;
    if(!state.options.orbitalMining)return reject('MINING_UNAVAILABLE');
    if(!Number.isInteger(systemId)||state.owners[systemId]!==state.factions[0].id||!state.miningStations[systemId])return reject('MINING_STATION_REQUIRED');
    if(typeof enabled!=='boolean'||enabled===state.miningStationEnabled[systemId])return reject('INVALID_ORDER');
    // Keep replay logs bounded even if a player toggles station power repeatedly.
    for(let i=state.playerLog.length-1;i>=0&&state.playerLog[i].round===state.round;i--){
      if(state.playerLog[i].order.type==='setMiningStationEnabled')return reject('STATION_POWER_CHANGED');
    }
    const next=copyForUpdate(state);
    next.miningStationEnabled[systemId]=enabled;
    next.playerLog=[...state.playerLog,{round:state.round,order:{type:'setMiningStationEnabled',systemId,enabled}}];
    return {ok:true,state:next};
  }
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
  } else if (order.type === 'buildDistrict') {
    const colony=state.development[order.systemId];
    if (colony && state.owners[order.systemId]===faction.id) {
      state.development[order.systemId]={...colony,districts:{...colony.districts,[order.district]:colony.districts[order.district]+1}};
      message(state,faction,'districtBuilt',order.systemId);
    }
  } else if (order.type === 'buildMiningStation'||order.type==='constructMiningStation') {
    if(order.type==='constructMiningStation')state.constructionShip.assignment=null;
    if (state.owners[order.systemId]===faction.id && state.development[order.systemId]) {
      state.miningStations[order.systemId]=true;
      message(state,faction,'miningStationBuilt',order.systemId);
    }
  } else if (order.type === 'explore') {
    faction.ships.surveyor++;
    if (!faction.revealed.includes(order.systemId)) faction.revealed.push(order.systemId);
    message(state, faction, 'explored', order.systemId);
  } else if (state.owners[order.systemId] === null) {
    state.owners[order.systemId] = faction.id;
    if (state.options.ruleset==='colonies') state.development[order.systemId]=establishColony();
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
    else {
      if (!faction.foundries) actions.push({ type:'produce',item:'foundry' });
      if (state.options.ruleset==='colonies') {
        const developed=state.development[faction.home];
        const stats=colonyMetrics(developed);
        if (stats.districtCount<DISTRICT_LIMIT) {
          const district=stats.foodBalance<=1?'agriculture'
            : developed.population>=stats.housing?'housing'
            : developed.districts.industry<2?'industry':null;
          if(district) actions.push({type:'buildDistrict',systemId:faction.home,district});
        }
      }
    }
  }
  return actions;
}

export function advanceCampaignDay(state) {
  if (campaignComplete(state)) return state;
  return state.dayOfMonth + 1 === CAMPAIGN_CALENDAR.daysPerMonth
    ? advanceCampaign(state)
    : { ...state, dayOfMonth: state.dayOfMonth + 1 };
}

// The existing deterministic economy, AI, and job solver runs once per month.
// Use the same allocation for monthly resolution and the player forecast.
function applyMining(state, faction, income, stationIds, projected) {
  const { output, upkeep }=CAMPAIGN_RULES.miningStation;
  for (const id of stationIds) {
    if (!state.miningStations[id] || state.owners[id]!==faction.id) continue;
    const enabled=state.miningStationEnabled[id];
    const deposit=state.options.orbitalMining?depositAt(state,id):null;
    const minerals=deposit?.minerals??output;
    const online=enabled&&faction.energy+income.energy>=upkeep;
    if (online) {
      income.energy-=upkeep;
      income.minerals+=minerals;
    }
    projected?.push({systemId:id,minerals,energy:upkeep,online,enabled,depositId:deposit?.id??null});
  }
}

export function advanceCampaign(state) {
  if (campaignComplete(state)) return state;
  const next = copyForUpdate(state);
  next.round++;
  next.dayOfMonth = 0;
  const vessel=next.constructionShip, assignment=vessel?.assignment;
  if(assignment)vessel.systemId=assignment.route[Math.min(assignment.route.length-1,next.round-assignment.departedAt)];

  // Contested colonies that complete on the same round use a rotating,
  // deterministic initiative, not arrival order or a permanent first seat.
  for (let i = 0; i < next.factions.length; i++) {
    const faction = next.factions[(next.round + i) % next.factions.length];
    for (const slot of ['industry', 'science', 'mission', 'survey']) resolveJob(next, faction, slot);
  }
  const incomes = new Map(next.factions.map(faction=>[faction.id,{alloy:faction.foundries*CAMPAIGN_RULES.income.foundry.alloy,science:0,energy:0,minerals:0}]));
  const stationIds=new Map(next.factions.map(faction=>[faction.id,[]]));
  for(let id=0;id<next.owners.length;id++){
    const owner=next.owners[id];
    if(!owner)continue;
    if(next.miningStations[id])stationIds.get(owner).push(id);
    const colony=next.development[id];
    const output=colony?colonyMetrics(colony):CAMPAIGN_RULES.income.colony;
    const balance=incomes.get(owner);
    balance.alloy+=output.alloy;balance.science+=output.science;
    if(next.options.expandedEconomy){balance.energy+=output.energy??5;balance.minerals+=output.minerals??5;}
    if(colony)next.development[id]=growColony(colony);
  }
  for(const faction of next.factions){
    const income=incomes.get(faction.id);
    applyMining(next,faction,income,stationIds.get(faction.id));
    faction.alloy=Math.min(CAMPAIGN_LIMITS.maxBalance,faction.alloy+income.alloy);
    faction.science=Math.min(CAMPAIGN_LIMITS.maxBalance,faction.science+income.science);
    faction.energy=Math.min(CAMPAIGN_LIMITS.maxBalance,faction.energy+income.energy);
    faction.minerals=Math.min(CAMPAIGN_LIMITS.maxBalance,faction.minerals+income.minerals);
    if(faction.id==='player')continue;
    for(const order of chooseRivalActions(next,faction)){
      const details=orderDetails(next,faction,order);
      if(details.ok)applyOrder(next,faction,details);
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
  const colonies=[], miningStations=[], stationIds=[];
  const income={alloy:faction.foundries*CAMPAIGN_RULES.income.foundry.alloy,science:0,energy:0,minerals:0};
  state.owners.forEach((owner,id)=>{
    if(owner!==factionId)return;
    if(state.miningStations[id])stationIds.push(id);
    const record=state.development[id];
    const output=record?colonyMetrics(record):CAMPAIGN_RULES.income.colony;
    income.alloy+=output.alloy;income.science+=output.science;
    if(state.options.expandedEconomy){income.energy+=output.energy??5;income.minerals+=output.minerals??5;}
    if(record)colonies.push({systemId:id,...output,districts:{...record.districts}});
  });
  applyMining(state,faction,income,stationIds,miningStations);
  const complete=campaignComplete(state);
  let result=null;
  if(complete&&state.options.ruleset==='colonies'){
    const counts=new Map();
    state.owners.forEach((owner,id)=>{
      if(owner)counts.set(owner,(counts.get(owner)??0)+20+state.development[id].population);
    });
    const standings=state.factions.map(entry=>({factionId:entry.id,score:(counts.get(entry.id)??0)+4*entry.technology.length}))
      .sort((a,b)=>b.score-a.score||(a.factionId<b.factionId?-1:1));
    result={reason:state.options.victoryYear?'victoryYear':'simulationLimit',standings,
      winner:state.options.victoryYear&&standings[0].score!==standings[1]?.score?standings[0].factionId:null};
  }
  return {
    income, colonies, miningStations, result,
    orbitalMining:state.options.orbitalMining,
    miningDeposits:state.options.orbitalMining?faction.revealed.map(id=>depositAt(state,id)):[],
    constructionShip:projectConstructionShip(state,faction), round:state.round, complete,
    factionId, extent: GALAXY_LIMITS.extent,
    alloy: faction.alloy, science: faction.science, energy:faction.energy, minerals:faction.minerals, expandedEconomy:state.options.expandedEconomy, foundries: faction.foundries,
    technology: [...faction.technology], ships: { ...faction.ships },
    jobs: Object.fromEntries(Object.entries(faction.jobs).map(([slot, job]) =>
      [slot, job ? { ...job, order: { ...job.order } } : null])),
    systems, lanes,
    messages: state.messages.filter(notice => notice.factionId === factionId).map(({ factionId: _omit, ...notice }) => notice),
  };
}

function projectConstructionShip(state, faction) {
  const vessel=state.constructionShip;
  if(faction.id!=='player'||!vessel)return null;
  const {id,systemId,assignment}=vessel;
  if(!assignment)return {id,systemId,assignment:null};
  const {systemId:destination,depositId,departedAt,arrivesAt,finishesAt}=assignment;
  return {id,systemId,assignment:{systemId:destination,depositId,startedAt:departedAt,arrivesAt,finishesAt,phase:state.round<arrivesAt?'travel':'build'}};
}

export function saveCampaign(state) {
  return {
    version: CAMPAIGN_VERSION,
    galaxyVersion: GALAXY_VERSION,
    options: { ...state.options },
    round: state.round,
    dayOfMonth: state.dayOfMonth,
    orders: state.playerLog.map(({ round, order }) => ({ round, order: { ...order } })),
  };
}

export function loadCampaign(save) {
  if (!isObject(save) || ![1,2,3,4,5,CAMPAIGN_VERSION].includes(save.version) || save.galaxyVersion !== GALAXY_VERSION
    || !Number.isInteger(save.round) || save.round < 0 || save.round > (save.version===1 ? LEGACY_MAX_ROUNDS : save.version===2 ? CLASSIC_MAX_ROUNDS : CAMPAIGN_LIMITS.maxRounds)
    || !Array.isArray(save.orders) || save.orders.length > (save.version<6?4:5) * (save.round + 1)) {
    throw new RangeError('Invalid Andromeda save envelope.');
  }
  const dayOfMonth = save.version === 1 ? 0 : save.dayOfMonth;
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 0 || dayOfMonth >= CAMPAIGN_CALENDAR.daysPerMonth) {
    throw new RangeError('Invalid Andromeda save date.');
  }
  if(!isObject(save.options))throw new RangeError('Invalid Andromeda save options.');
  let state = createCampaign(save.version < 4
    ? {...save.options, expandedEconomy:false, orbitalMining:false, ...(save.version < 3 ? {ruleset:'classic'} : {})}
    : {...save.options,...(save.version<6?{orbitalMining:false}:{})});
  for (const entry of save.orders) {
    if (!isObject(entry) || !Number.isInteger(entry.round) || entry.round < state.round || entry.round > save.round) {
      throw new RangeError('Invalid Andromeda order round.');
    }
    state = advanceTo(state, entry.round);
    const result = submitOrder(state, entry.order);
    if (!result.ok) throw new RangeError('Invalid Andromeda order in save: ' + result.code);
    state = result.state;
  }
  state = advanceTo(state, save.round);
  if (dayOfMonth !== 0 && (campaignComplete(state))) {
    throw new RangeError('Andromeda save extends past the concluded campaign.');
  }
  return dayOfMonth ? { ...state, dayOfMonth } : state;
}

function advanceTo(state, round) {
  while (state.round < round) {
    const next = advanceCampaign(state);
    if (next === state) throw new RangeError('Andromeda save extends past the concluded campaign.');
    state = next;
  }
  return state;
}
