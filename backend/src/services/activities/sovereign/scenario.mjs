/** Common Ground: a peaceful fictional strategy scenario. Economy values are
 * invented game units, and a turn is one abstract month, not an actual date.
 */
export const SCENARIO_VERSION = 1;
export const SCENARIO_ID = 'common-ground';
export const PLAYER_ID = 'ivesh';
export const TURN_LIMIT = 42;

function freeze(value) {
  for (const part of Object.values(value)) if (part && typeof part === 'object' && !Object.isFrozen(part)) freeze(part);
  return Object.freeze(value);
}
export const ATLAS = freeze({
  ivesh: { name: 'Ivesh Vale', land: [[30,48],[42,37],[59,42],[62,56],[53,67],[35,64]], label: [47,52], neighbors: ['deln','marrowmere','osk'] },
  deln: { name: 'Deln Reach', land: [[10,36],[23,22],[38,28],[42,37],[30,48],[19,49]], label: [26,35], neighbors: ['ivesh','marrowmere'] },
  marrowmere: { name: 'Marrowmere', land: [[38,28],[49,19],[70,23],[76,37],[66,51],[59,42],[42,37]], label: [58,33], neighbors: ['deln','ivesh','osk'] },
  osk: { name: 'Osk Shelf', land: [[76,37],[90,42],[94,59],[82,73],[64,72],[53,67],[62,56],[66,51]], label: [75,57], neighbors: ['ivesh','marrowmere'] },
});
export const BUILDINGS = freeze({
  terrace: { name: 'Sun terraces', cost: 28, turns: 2, harvest: 8, upkeep: 1, description: 'Adds eight grain to each harvest.' },
  depot: { name: 'Granary depot', cost: 22, turns: 2, storage: 55, upkeep: 1, description: 'Stores 55 more grain and expands treaty shipments.' },
  clinic: { name: 'Rest house', cost: 38, turns: 3, growth: 2, upkeep: 2, description: 'Raises monthly population growth by two when households are fed.' },
  workshop: { name: 'Waterwheel workshop', cost: 32, turns: 3, revenue: 6, upkeep: 2, description: 'Adds six coin to monthly revenue before upkeep.' },
});
export const TREATIES = freeze({
  market: { name: 'Open Market Accord', trust: 55, description: 'Drops the four-coin freight fee and allows larger exchanges.' },
  mutualAid: { name: 'Mutual Aid Pact', trust: 68, description: 'An active partner supplies grain during shortages when it has a safe surplus.' },
});
export const TRADE_RULES = Object.freeze({ unitPrice: 2, freight: 4, minimum: 4, ordinaryMax: 10, accordMax: 16, depotMax: 22, aidGrain: 10, aidCoin: 4, aidDelay: 3 });
export const CONSERVATION = Object.freeze({ cost: 6, turns: 3, grainReductionPercent: 20 });
export const VICTORY = Object.freeze({ population: 185, stability: 70, treasury: 40, grain: 30, stableTurns: 3, aidPacts: 2 });

const IDS = Object.keys(ATLAS);
const minTrust = 0, maxTrust = 100;
const profiles = {
  ivesh: { population: 140, coin: 88, grain: 46, stability: 60, harvest: 13 },
  deln: { population: 116, coin: 72, grain: 62, stability: 73, harvest: 15 },
  marrowmere: { population: 160, coin: 86, grain: 46, stability: 66, harvest: 15 },
  osk: { population: 105, coin: 62, grain: 50, stability: 72, harvest: 12 },
};
const startingTrust = { 'deln:ivesh': 48, 'ivesh:marrowmere': 46, 'ivesh:osk': 42, 'deln:marrowmere': 47, 'marrowmere:osk': 49 };
const own = (value,key) => typeof key === 'string' && Object.hasOwn(value,key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clamp = (value,lo,hi) => Math.max(lo,Math.min(hi,value));
const pair = (a,b) => a < b ? a + ':' + b : b + ':' + a;
const reject = code => ({ok:false,code});
const grainCap = region => 85 + (region.buildings.includes('depot') ? BUILDINGS.depot.storage : 0);
const ordinaryNeeds = region => Math.ceil(region.population / 12);
const needs = region => {
  const ordinary = ordinaryNeeds(region);
  return region.conservation > 0 ? Math.max(1, ordinary - Math.ceil(ordinary * CONSERVATION.grainReductionPercent / 100)) : ordinary;
};

export function createScenario({ seed } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Sovereign seed must be uint32.');
  const regions = Object.fromEntries(IDS.map(id => [id, {
    id, ...profiles[id], aidStreak: 0, buildings: [], project: null, shortage: 0, strain: 0, conservation: 0,
    lastHarvest: 0, lastProvision: 0, lastIncome: 0,
  }]));
  const relations = Object.fromEntries(Object.entries(startingTrust).map(([id,trust]) => [
    id, { trust, market: false, mutualAid: false, lastGift: -TRADE_RULES.aidDelay },
  ]));
  return {
    version: SCENARIO_VERSION, scenario: SCENARIO_ID, seed: seed === 0 ? 0 : seed, month: 0, result: 'running', failure: null,
    regions, relations, report: [], log: [],
  };
}

function copyForUpdate(state) {
  return {
    ...state,
    regions: Object.fromEntries(IDS.map(id => {
      const row = state.regions[id];
      return [id,{ ...row, buildings: [...row.buildings], project: row.project ? { ...row.project } : null }];
    })),
    relations: Object.fromEntries(Object.entries(state.relations).map(([id,rel]) => [id,{...rel}])),
    report: [],
  };
}
function shiftTrust(relation, amount) {
  relation.trust = clamp(relation.trust + amount,minTrust,maxTrust);
}
function report(state, code, id, partner, amount) {
  state.report.push({code,id,...(partner ? {partner} : {}),...(amount === undefined ? {} : {amount})});
}

function quote(state, id, partner, direction, quantity) {
  const region = state.regions[id], neighbor = state.regions[partner], rel = state.relations[pair(id,partner)];
  const seller = direction === 'sell' ? region : neighbor;
  const buyer = seller === region ? neighbor : region;
  const max = rel.market ? (region.buildings.includes('depot') || neighbor.buildings.includes('depot') ? TRADE_RULES.depotMax : TRADE_RULES.accordMax)
    : TRADE_RULES.ordinaryMax;
  const fee = rel.market ? 0 : TRADE_RULES.freight, subtotal = quantity * TRADE_RULES.unitPrice;
  return { max, seller, buyer, paid: subtotal + (direction === 'buy' ? fee : 0), earned: subtotal - (direction === 'sell' ? fee : 0) };
}

function assess(state, id, action) {
  if (state.result !== 'running') return reject('SCENARIO_COMPLETE');
  if (!object(action)) return reject('INVALID_ACTION');
  const self = state.regions[id];
  switch (action.type) {
    case 'wait': return {ok:true,command:{type:'wait'}};
    case 'conserve':
      if (self.conservation > 0) return reject('CONSERVATION_ACTIVE');
      if (self.coin < CONSERVATION.cost) return reject('INSUFFICIENT_FUNDS');
      return {ok:true,command:{type:'conserve'}};
    case 'build': {
      if (!own(BUILDINGS,action.building)) return reject('UNKNOWN_BUILDING');
      if (self.project) return reject('CONSTRUCTION_BUSY');
      if (self.buildings.includes(action.building)) return reject('ALREADY_BUILT');
      if (self.coin < BUILDINGS[action.building].cost) return reject('INSUFFICIENT_FUNDS');
      return {ok:true,command:{type:'build',building:action.building}};
    }
    case 'aid':
    case 'trade':
    case 'offer': {
      const { partner } = action;
      if (!ATLAS[id].neighbors.includes(partner)) return reject('NOT_NEIGHBORS');
      const other = state.regions[partner], rel = state.relations[pair(id,partner)];
      if (action.type === 'aid') {
        if (state.month - rel.lastGift < TRADE_RULES.aidDelay) return reject('AID_COOLDOWN');
        if (self.coin < TRADE_RULES.aidCoin) return reject('INSUFFICIENT_FUNDS');
        if (self.grain < TRADE_RULES.aidGrain + needs(self) || other.grain + TRADE_RULES.aidGrain > grainCap(other)) {
          return reject('NO_SAFE_SURPLUS');
        }
        return {ok:true,command:{type:'aid',partner}};
      }
      if (action.type === 'offer') {
        const { treaty } = action;
        if (!own(TREATIES,treaty)) return reject('UNKNOWN_TREATY');
        if (rel[treaty]) return reject('TREATY_ACTIVE');
        if (treaty === 'mutualAid' && !rel.market) return reject('MARKET_REQUIRED');
        if (rel.trust < TREATIES[treaty].trust || other.stability < 45
          || (treaty === 'mutualAid' && other.grain < needs(other) * 2)) return reject('OFFER_DECLINED');
        return {ok:true,command:{type:'offer',partner,treaty}};
      }
      const { direction, quantity } = action;
      if (!['buy','sell'].includes(direction) || !Number.isInteger(quantity) || quantity < TRADE_RULES.minimum || quantity > TRADE_RULES.depotMax) {
        return reject('INVALID_TRADE');
      }
      const exchange = quote(state,id,partner,direction,quantity);
      if (quantity > exchange.max) return reject('SHIPMENT_LIMIT');
      if (exchange.buyer.coin < exchange.paid) return reject('TRADE_FUNDS');
      if (exchange.seller.grain < quantity + Math.ceil(needs(exchange.seller) / 2)
        || exchange.buyer.grain + quantity > grainCap(exchange.buyer)) return reject('TRADE_STOCK');
      return {ok:true,command:{type:'trade',partner,direction,quantity},exchange};
    }
    default: return reject('INVALID_ACTION');
  }
}

function apply(state,id,detail) {
  const {command,exchange} = detail;
  const region = state.regions[id];
  if (command.type === 'wait') return;
  if (command.type === 'conserve') {
    region.coin -= CONSERVATION.cost;
    region.conservation = CONSERVATION.turns;
    report(state,'conservationStarted',id,null,CONSERVATION.turns);
    return;
  }
  if (command.type === 'build') {
    const spec = BUILDINGS[command.building];
    region.coin -= spec.cost;
    region.project = { building: command.building, remaining: spec.turns };
    report(state,'construction',id,null,command.building);
    return;
  }
  const neighbor = state.regions[command.partner];
  const rel = state.relations[pair(id,command.partner)];
  if (command.type === 'aid') {
    region.grain -= TRADE_RULES.aidGrain;
    region.coin -= TRADE_RULES.aidCoin;
    neighbor.grain += TRADE_RULES.aidGrain;
    rel.lastGift = state.month;
    shiftTrust(rel,12);
    report(state,'gift',id,command.partner,TRADE_RULES.aidGrain);
  } else if (command.type === 'offer') {
    rel[command.treaty] = true;
    report(state,'accord',id,command.partner,command.treaty);
  } else {
    const {buyer,seller,paid,earned} = exchange;
    buyer.coin -= paid;
    seller.coin += earned;
    buyer.grain += command.quantity;
    seller.grain -= command.quantity;
    shiftTrust(rel,command.quantity >= 8 ? 4 : 2);
    report(state,'trade',buyer.id,seller.id,command.quantity);
  }
}

function climate(seed, turn, index) {
  let bits = seed ^ Math.imul(turn + index * 257, 0x9e3779b9);
  bits = Math.imul(bits ^ (bits >>> 16), 0x21f0aaad);
  bits = Math.imul(bits ^ (bits >>> 15), 0x735a2d97);
  bits = (bits ^ (bits >>> 15)) >>> 0;
  return bits % 9 - 5;
}

function rivalActions(state,id) {
  const self = state.regions[id];
  // Neighbours can exchange goods or sign treaties with other autonomous
  // neighbours. They don't spend a human district's budget without its order.
  const neighbors = ATLAS[id].neighbors.filter(other => other !== PLAYER_ID);
  const actions = [];
  if (self.grain < needs(self) * 2) {
    for (const partner of neighbors) if (state.regions[partner].grain > needs(state.regions[partner]) * 2) {
      actions.push({type:'trade',partner,direction:'buy',quantity:8});
    }
  }
  if (!self.project) {
    for (const building of ['terrace','workshop','clinic','depot']) {
      if (!self.buildings.includes(building) && self.coin >= BUILDINGS[building].cost + 15) actions.push({type:'build',building});
    }
  }
  for(const partner of neighbors) {
    const other=state.regions[partner], rel=state.relations[pair(id,partner)];
    if (!rel.market) actions.push({type:'offer',partner,treaty:'market'});
    else if (!rel.mutualAid) actions.push({type:'offer',partner,treaty:'mutualAid'});
    if (self.grain >= Math.max(50,other.grain+12)) {
      if (other.grain < needs(other) * 2) actions.push({type:'aid',partner});
      actions.push({type:'trade',partner,direction:'sell',quantity:8});
    } else if (other.grain > self.grain + 16) {
      actions.push({type:'trade',partner,direction:'buy',quantity:8});
    }
  }
  return actions;
}

function concludeEconomy(state) {
  for (const [index,id] of IDS.entries()) {
    const region = state.regions[id];
    if (region.project && --region.project.remaining === 0) {
      region.buildings.push(region.project.building);
      report(state,'completed',id,null,region.project.building);
      region.project = null;
    }
    const bonus = region.buildings.includes('terrace') ? BUILDINGS.terrace.harvest : 0;
    region.lastHarvest = Math.max(1,region.harvest + bonus + climate(state.seed,state.month,index));
    region.grain = Math.min(grainCap(region),region.grain + region.lastHarvest);
  }

  for (const [key, rel] of Object.entries(state.relations)) {
    if (!rel.mutualAid) continue;
    const [a,b] = key.split(':').map(id => state.regions[id]);
    const receiver = a.grain < needs(a) * 2 ? a : b.grain < needs(b) * 2 ? b : null;
    if (!receiver) continue;
    const donor = receiver === a ? b : a;
    // Keep at least two months of provisions in the donor district.
    const spare = donor.grain - needs(donor) * 2;
    const shipment = Math.min(7, spare, needs(receiver) * 2 - receiver.grain);
    if (shipment <= 0) continue;
    donor.grain -= shipment;
    receiver.grain += shipment;
    shiftTrust(rel,1);
    report(state,'pactShipment',donor.id,receiver.id,shipment);
  }

  for (const id of IDS) {
    const region = state.regions[id], demand = needs(region);
    const served = Math.min(region.grain,demand);
    region.grain -= served;
    region.lastProvision = served;
    const revenue = Math.floor(region.population / 18) + (region.buildings.includes('workshop') ? BUILDINGS.workshop.revenue : 0);
    const upkeep = 1 + region.buildings.reduce((cost,name) => cost + BUILDINGS[name].upkeep,0);
    region.lastIncome = revenue - upkeep;
    region.coin += region.lastIncome;
    if (served < demand) {
      region.shortage++;
      region.population = Math.max(20,region.population - 3 - (demand - served));
      region.stability = Math.max(0,region.stability - 6 - (demand - served));
      report(state,'shortage',id,null,demand-served);
    } else {
      region.shortage = 0;
      const conserving = region.conservation > 0;
      const growth = conserving ? 0 : (region.grain >= 3 ? 1 : 0) + (region.buildings.includes('clinic') ? BUILDINGS.clinic.growth : 0);
      region.population = Math.min(260,region.population + growth);
      region.stability = Math.min(100,region.stability + (!conserving && region.grain >= 15 ? 2 : 1));
    }
    if (region.coin < 0) {
      region.strain++;
      region.stability = Math.max(0,region.stability - 4);
      report(state,'debt',id,null,-region.coin);
    } else {
      region.strain = 0;
    }
    if (region.conservation > 0 && --region.conservation === 0) report(state,'conservationEnded',id);
  }
}

function goalsFor(state) {
  const region = state.regions[PLAYER_ID];
  const aidPacts = ATLAS[PLAYER_ID].neighbors.filter(other => state.relations[pair(PLAYER_ID,other)].mutualAid).length;
  return {
    population: region.population >= VICTORY.population,
    stability: region.stability >= VICTORY.stability,
    treasury: region.coin >= VICTORY.treasury,
    grain: region.grain >= VICTORY.grain,
    infrastructure: ['terrace','depot','clinic'].every(name => region.buildings.includes(name)),
    aidPacts: aidPacts >= VICTORY.aidPacts, aidPactCount: aidPacts,
    stableTurns: region.aidStreak,
  };
}

export function advanceScenario(state, action = {type:'wait'}) {
  const checked = assess(state,PLAYER_ID,action);
  if (!checked.ok) return checked;
  const next = copyForUpdate(state);
  // Re-assess after copying: trade quotes contain mutable district references
  // and must never mutate objects in the previous state.
  apply(next,PLAYER_ID,assess(next,PLAYER_ID,checked.command));
  for (let i=0;i<IDS.length-1;i++) {
    const id = IDS[1 + (i + state.month) % (IDS.length - 1)];
    for (const candidate of rivalActions(next,id)) {
      const reply = assess(next,id,candidate);
      if (reply.ok) { apply(next,id,reply); break; }
    }
  }
  next.month++;
  concludeEconomy(next);
  const self=next.regions[PLAYER_ID], goals=goalsFor(next);
  const ready=goals.population && goals.stability && goals.treasury && goals.grain && goals.infrastructure && goals.aidPacts;
  self.aidStreak = ready ? self.aidStreak + 1 : 0;
  if (self.population <= 75 || self.stability === 0 || self.strain >= 3) {
    next.result = 'lost';
    next.failure = self.population <= 75 || self.stability === 0 ? 'civicCollapse' : 'insolvent';
    report(next,'lost',PLAYER_ID,null,next.failure);
  } else if (self.aidStreak >= VICTORY.stableTurns) {
    next.result = 'won';
    report(next,'won',PLAYER_ID);
  } else if (next.month >= TURN_LIMIT) {
    next.result = 'lost';
    next.failure = 'deadline';
    report(next,'lost',PLAYER_ID,null,next.failure);
  }
  next.log = [...state.log,checked.command];
  return {ok:true,state:next};
}

export function previewAction(state, action) {
  const validated = assess(state,PLAYER_ID,action);
  if (!validated.ok) return validated;
  if (!validated.exchange) return {ok:true};
  const { paid, earned, max } = validated.exchange;
  return {ok:true, trade:{ paid, earned, shipmentLimit:max }};
}

export function projectScenario(state) {
  const { log: _private, report: _cleared, ...publicState } = copyForUpdate(state);
  const player=state.regions[PLAYER_ID];
  const nextTerrace = player.buildings.includes('terrace') || player.project?.building === 'terrace' && player.project.remaining === 1;
  return {
    ...publicState,
    reports: state.report.map(entry=>({...entry})),
    atlas: ATLAS, playerId: PLAYER_ID,
    remainingTurns: TURN_LIMIT - state.month,
    goals: goalsFor(state),
    nextHarvest: state.result === 'running' ? player.harvest + climate(state.seed,state.month+1,0) + (nextTerrace ? BUILDINGS.terrace.harvest : 0) : null,
    nextDemand: state.result === 'running' ? needs(player) : null,
    ordinaryDemand: state.result === 'running' ? ordinaryNeeds(player) : null,
    playerGrainCapacity: grainCap(player),
  };
}

export function saveScenario(state) {
  return {version:SCENARIO_VERSION,scenario:SCENARIO_ID,seed:state.seed,orders:state.log.map(order=>({...order}))};
}
export function loadScenario(save) {
  if (!object(save) || save.version !== SCENARIO_VERSION || save.scenario !== SCENARIO_ID
    || !Array.isArray(save.orders) || save.orders.length > TURN_LIMIT) throw new RangeError('Invalid Sovereign save.');
  let state=createScenario({seed:save.seed});
  for (const order of save.orders) {
    if (!object(order)) throw new RangeError('Invalid Sovereign order in save.');
    const next=advanceScenario(state,order);
    if (!next.ok) throw new RangeError('Invalid Sovereign order in save: ' + next.code);
    state=next.state;
  }
  return state;
}
