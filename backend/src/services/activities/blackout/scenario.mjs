/**
 * Nightglass Observatory, an invented puzzle setting and discrete simulation.
 * The Wisp reacts to sensed signals, not the player's hidden coordinates.
 */
export const SCENARIO_VERSION = 1;
export const SCENARIO_ID = 'nightglass';
export const TURN_LIMIT = 48;
export const STRAIN_LIMIT = 9;
export const LAMP_CAPACITY = 6;
export const DAMPENER = Object.freeze({ turns: 4, reduction: 2 });
export const CREW_ROLES = Object.freeze(['none','spotter','technician']);

function freeze(value) {
  for (const child of Object.values(value)) if (child && typeof child === 'object' && !Object.isFrozen(child)) freeze(child);
  return Object.freeze(value);
}
export const ROOMS = freeze({
  dock: {name:'Departure Dock',x:10,y:62,cover:true,lit:true},
  rotunda: {name:'Glass Rotunda',x:27,y:51,cover:false,lit:true,noisy:true},
  locker: {name:'Moth Locker',x:25,y:24,cover:true,lit:false},
  dynamo: {name:'Spindle Chamber',x:52,y:20,cover:true,lit:true},
  stacks: {name:'Index Stacks',x:55,y:47,cover:true,lit:true},
  cloister: {name:'Shade Cloister',x:35,y:76,cover:true,lit:false},
  gallery: {name:'Echo Gallery',x:58,y:79,cover:false,lit:false,noisy:true},
  catwalk: {name:'Far Catwalk',x:76,y:72,cover:true,lit:false,noisy:true},
  antechamber: {name:'Prism Threshold',x:79,y:43,cover:false,lit:true},
  lens: {name:'Nightglass Vault',x:94,y:39,cover:true,lit:false},
  service: {name:'Return Lift',x:73,y:95,cover:true,lit:false},
});
export const LINKS = freeze([
  {from:'dock',to:'rotunda'},
  {from:'rotunda',to:'locker'},
  {from:'locker',to:'dynamo'},
  {from:'rotunda',to:'stacks'},
  {from:'dynamo',to:'stacks',lock:'power'},
  {from:'rotunda',to:'cloister'},
  {from:'cloister',to:'gallery'},
  {from:'gallery',to:'catwalk'},
  {from:'stacks',to:'antechamber',lock:'seal'},
  {from:'catwalk',to:'antechamber',lock:'seal'},
  {from:'antechamber',to:'lens'},
  {from:'lens',to:'service',lock:'core'},
  {from:'service',to:'dock'},
]);
const PATROL = ['catwalk','gallery','cloister','rotunda','stacks','rotunda','cloister','gallery'];
const ADJACENCY = Object.fromEntries(Object.keys(ROOMS).map(id => [id,LINKS.filter(link=>link.from===id||link.to===id)]));
const reject = code => ({ok:false,code});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value,key) => typeof key === 'string' && Object.hasOwn(value,key);
const otherEnd = (edge,room) => edge.from === room ? edge.to : edge.from;
function gate(state,edge) {
  if (edge.lock === 'power' && !state.power) return 'POWER_REQUIRED';
  if (edge.lock === 'seal' && !state.seal) return 'SEAL_REQUIRED';
  if (edge.lock === 'core' && !state.core) return 'LIFT_LOCKED';
  return null;
}
function reachable(state,room) {
  return ADJACENCY[room].filter(edge=>!gate(state,edge)).map(edge=>otherEnd(edge,room));
}
function pathTo(state,start,goal) {
  const frontier=[start], parent=new Map([[start,null]]);
  for(let i=0;i<frontier.length;i++){
    const room=frontier[i];
    if(room===goal) {
      const route=[room];
      let before=parent.get(room);
      while(before!==null){route.push(before);before=parent.get(before);}
      return route.reverse();
    }
    for(const next of reachable(state,room)) if(!parent.has(next)){parent.set(next,room);frontier.push(next);}
  }
  return null;
}
function report(state,code,text,room) {
  state.report.push({code,text,...(room?{room}:{})});
}

export function createScenario({ seed, companion = 'spotter' } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Blackout seed must be uint32.');
  if (!CREW_ROLES.includes(companion)) throw new RangeError('Unknown Blackout companion.');
  const patrol = seed % 3;
  return {
    version: SCENARIO_VERSION, scenario: SCENARIO_ID, seed: seed===0?0:seed,
    turn:0, result:'running', failure:null, player:'dock', visited:['dock'],
    power:false, seal:false, core:false, spindle:false, reserveTaken:false,
    lamp:false, charge:LAMP_CAPACITY, decoys:2, dampenerCharges:1, dampener:null, strain:0, relief:1, hiding:false,
    companion, companionPack:companion==='technician'?1:0,
    threat:{room:PATROL[patrol],mode:'patrol',target:PATROL[(patrol+1)%PATROL.length],patrol,patience:0,cooldown:0},
    report:[], log:[],
  };
}
function interactDetails(state) {
  switch(state.player){
    case 'locker': return !state.spindle && !state.power ? {type:'spindle',label:'Take the sun spindle'} : null;
    case 'dynamo': return !state.power ? {type:'power',label:'Fit the sun spindle',error:state.spindle?null:'SPINDLE_REQUIRED'} : null;
    case 'stacks': return !state.seal ? {type:'seal',label:'Read the prism index',error:state.power?null:'POWER_REQUIRED'} : null;
    case 'lens': return !state.core ? {type:'core',label:'Lift the Nightglass lens'} : null;
    case 'service': return !state.reserveTaken && state.charge<LAMP_CAPACITY ? {type:'reserve',label:'Collect the reserve lamp cells'} : null;
    case 'dock': return state.core ? {type:'escape',label:'Depart with the lens'}
      : state.strain>=2 && state.relief>0 ? {type:'rest',label:'Use the cabin’s calm kit'} : null;
    default: return null;
  }
}
function assess(state,action) {
  if(state.result!=='running')return reject('SCENARIO_COMPLETE');
  if(!object(action))return reject('INVALID_ACTION');
  switch(action.type){
    case 'move': {
      if(!own(ROOMS,action.room))return reject('UNKNOWN_ROOM');
      const edge=ADJACENCY[state.player].find(candidate=>otherEnd(candidate,state.player)===action.room);
      if(!edge)return reject('NOT_ADJACENT');
      const closed=gate(state,edge);
      return closed?reject(closed):{ok:true,command:{type:'move',room:action.room}};
    }
    case 'interact': {
      const interaction=interactDetails(state);
      if(!interaction)return reject('NOTHING_TO_USE');
      if(interaction.error)return reject(interaction.error);
      return {ok:true,command:{type:'interact'},interaction};
    }
    case 'lamp': return !state.lamp && state.charge<=0?reject('LAMP_EMPTY'):{ok:true,command:{type:'lamp'}};
    case 'hide': return !ROOMS[state.player].cover?reject('NO_COVER'):{ok:true,command:{type:'hide'}};
    case 'decoy': {
      if(!state.decoys)return reject('NO_DECOY');
      if(!reachable(state,state.player).includes(action.room))return reject('NOT_ADJACENT');
      return {ok:true,command:{type:'decoy',room:action.room}};
    }
    case 'dampen': return state.dampenerCharges<=0?reject('NO_DAMPENER'):{ok:true,command:{type:'dampen'}};
    case 'wait': return {ok:true,command:{type:'wait'}};
    default:return reject('INVALID_ACTION');
  }
}
export function previewAction(state,action) {
  const result=assess(state,action);
  return result.ok?{ok:true}:result;
}

function apply(state,checked) {
  const action=checked.command;
  const priorHidden=state.hiding;
  state.hiding=action.type==='hide'||action.type==='wait'&&priorHidden;
  if(action.type==='move'){
    state.player=action.room;
    if(!state.visited.includes(state.player))state.visited.push(state.player);
    report(state,'moved','Entered '+ROOMS[state.player].name+'.',state.player);
    return ROOMS[state.player].noisy ? {room:state.player,strength:1} : null;
  }
  if(action.type==='lamp'){
    state.lamp=!state.lamp;
    report(state,'lamp',state.lamp?'Lamp on. Its beam may draw the Wisp.':'Lamp off.');
  }else if(action.type==='hide'){
    state.lamp=false;
    report(state,'hidden','You settled behind cover and killed the lamp.');
  }else if(action.type==='wait'){
    report(state,'wait',state.hiding?'You stayed quiet behind cover.':'You held position and listened.');
  }else if(action.type==='dampen'){
    state.dampenerCharges--;
    state.dampener={room:state.player,expires:state.turn+DAMPENER.turns};
    report(state,'dampener','The hush field surrounds '+ROOMS[state.player].name+' for the next '+DAMPENER.turns+' turns.',state.player);
  }else if(action.type==='decoy'){
    state.decoys--;
    report(state,'decoy','A glass moth rang from '+ROOMS[action.room].name+'.',action.room);
    return {room:action.room,strength:4};
  }else if(action.type==='interact'){
    switch(checked.interaction.type){
      case 'spindle':
        state.spindle=true;report(state,'spindle','The sun spindle is in your kit.');return {room:state.player,strength:1};
      case 'power':
        state.power=true;state.spindle=false;
        report(state,'power','The spindle lit the chamber and woke the prism index.');return {room:state.player,strength:3};
      case 'seal':
        state.seal=true;report(state,'seal','The prism index lifted both threshold seals.');return {room:state.player,strength:2};
      case 'core':
        state.core=true;report(state,'core','The lens is secured. A glass chime opened the return lift.');return {room:state.player,strength:4};
      case 'reserve':
        state.reserveTaken=true;state.charge=Math.min(LAMP_CAPACITY,state.charge+3);
        report(state,'recharged','Reserve cells restored up to three lamp charges.');break;
      case 'rest':
        state.relief--;state.strain=Math.max(0,state.strain-3);
        report(state,'settled','The cabin kit eased three points of Strain.');break;
      case 'escape':
        state.result='won';report(state,'won','The lens and your crew are clear of Nightglass.');break;
    }
  }
  return null;
}

function seesPlayer(state) {
  if(state.hiding)return false;
  const threat=state.threat.room;
  if(threat===state.player)return true;
  return reachable(state,threat).includes(state.player) && (state.lamp&&state.charge>0 || state.power&&ROOMS[state.player].lit);
}
function tickThreat(state, sound) {
  const threat=state.threat;
  if(threat.cooldown>0){
    threat.cooldown--;
    if(threat.cooldown===1){
      const neighbors=reachable(state,threat.room);
      if(neighbors.length)threat.room=neighbors[(state.seed+state.turn)%neighbors.length];
    }
    return;
  }
  const audible=!!sound && (pathTo(state,threat.room,sound.room)?.length ?? Infinity)-1 <= sound.strength;
  const saw=seesPlayer(state);
  if(saw){
    threat.mode='pursue';threat.target=state.player;threat.patience=2;
  }else if(audible){
    threat.mode='investigate';threat.target=sound.room;threat.patience=2;
  }else if(threat.mode==='pursue'){
    if(--threat.patience<=0||threat.room===threat.target){threat.mode='search';threat.patience=2;}
  }else if(threat.mode==='investigate'&&threat.room===threat.target){
    threat.mode='search';threat.patience=2;
  }

  if(threat.mode==='patrol'){
    if(threat.room===threat.target){
      threat.patrol=(threat.patrol+1)%PATROL.length;
      threat.target=PATROL[(threat.patrol+1)%PATROL.length];
    }
  }else if(threat.mode==='search'&&!saw&&!audible){
    const choices=reachable(state,threat.room).filter(room=>room!==threat.target);
    if(threat.patience>0&&choices.length) threat.target=choices[(state.seed+state.turn)%choices.length];
    if(--threat.patience<0){threat.mode='patrol';threat.target=PATROL[(threat.patrol+1)%PATROL.length];}
  }

  const route=pathTo(state,threat.room,threat.target);
  // A pursuit covers at most one connection per turn, as does the crew.
  // Against an actively moving target, an exhausted Wisp drifts on even turns.
  const rests=threat.mode==='pursue' && state.turn%2===0 && threat.room!==threat.target;
  if(route?.length>1&&!rests)threat.room=route[1];
  if(threat.room===state.player&&!state.hiding){
    state.strain=Math.min(STRAIN_LIMIT,state.strain+3);
    report(state,'contact','A Wisp contact added 3 Strain. Its afterimage went still for two turns.');
    threat.mode='search';threat.target=threat.room;threat.patience=1;threat.cooldown=2;
  }
}

function crewStep(state) {
  if(state.companion==='technician'&&state.companionPack>0&&state.charge<=1){
    state.companionPack--;
    state.charge=Math.min(LAMP_CAPACITY,state.charge+3);
    report(state,'technician','Your technician spent the spare pack to restore 3 lamp charges.');
  }
}
export function advanceScenario(state,action) {
  const checked=assess(state,action);
  if(!checked.ok)return checked;
  const next={...state,turn:state.turn+1,visited:[...state.visited],threat:{...state.threat},report:[]};
  let sound=apply(next,checked);
  if(sound && checked.command.type!=='decoy' && next.dampener?.room===sound.room && next.turn<=next.dampener.expires){
    sound={...sound,strength:Math.max(0,sound.strength-DAMPENER.reduction)};
    report(next,'dampened','The hush field softened the sound in '+ROOMS[sound.room].name+'.',sound.room);
  }
  if(next.result==='running'){
    // Unrecharged lamps are extinguished before exposure checks.
    if(next.lamp&&next.charge<=0)next.lamp=false;
    tickThreat(next,sound);
    if(next.lamp&&--next.charge===0){next.lamp=false;report(next,'dark','The last lamp charge faded.');}
    crewStep(next);
    if(next.dampener && next.turn>=next.dampener.expires){
      report(next,'dampenerFaded','The hush field faded in '+ROOMS[next.dampener.room].name+'.',next.dampener.room);
      next.dampener=null;
    }
    if(next.strain>=STRAIN_LIMIT||next.turn>=TURN_LIMIT){
      next.result='lost';next.failure=next.strain>=STRAIN_LIMIT?'overwhelmed':'deadline';
      report(next,'lost',next.failure==='overwhelmed'?'Strain overcame the crew.':'The dock window closed before you returned.');
    }
  }
  next.log=[...state.log,checked.command];
  return {ok:true,state:next};
}

export function projectScenario(state) {
  const { threat,log: _log,visited,report: notes,dampener,...inventory }=state;
  const edges=ADJACENCY[state.player].map(edge=>({room:otherEnd(edge,state.player),blocked:gate(state,edge)}));
  const known=new Set([...visited,...edges.map(exit=>exit.room)]);
  const canSee=threat.room===state.player||reachable(state,state.player).includes(threat.room)
    && (state.lamp&&state.charge>0 || state.power&&ROOMS[threat.room].lit);
  const close=reachable(state,state.player).includes(threat.room);
  const cue=canSee?{kind:'sighted',room:threat.room,mode:threat.mode}
    :close&&state.companion==='spotter'?{kind:'spotter',room:threat.room}
      :close&&threat.mode!=='patrol'?{kind:'nearby'}:null;
  const objective=state.core?'extraction':state.seal?'lens':state.power?'index':state.spindle?'power':'spindle';
  const interaction=interactDetails(state);
  return {
    ...inventory,visited:[...visited],report:notes.map(entry=>({...entry})),
    rooms:[...known].map(id=>({id,...ROOMS[id],visited:visited.includes(id)})),
    exits:edges,threatCue:cue,objective,remainingTurns:TURN_LIMIT-state.turn,
    dampener:dampener?{room:dampener.room,remainingTurns:dampener.expires-state.turn}:null,
    interaction:interaction?{label:interaction.label,blocked:interaction.error??null}:null,
  };
}
export function saveScenario(state) {
  return {version:SCENARIO_VERSION,scenario:SCENARIO_ID,seed:state.seed,companion:state.companion,orders:state.log.map(order=>({...order}))};
}
export function loadScenario(save) {
  if(!object(save)||save.version!==SCENARIO_VERSION||save.scenario!==SCENARIO_ID
    ||!CREW_ROLES.includes(save.companion)||!Array.isArray(save.orders)||save.orders.length>TURN_LIMIT)throw new RangeError('Invalid Blackout save.');
  let state=createScenario({seed:save.seed,companion:save.companion});
  for(const order of save.orders){
    if(!object(order))throw new RangeError('Invalid Blackout order in save.');
    const next=advanceScenario(state,order);
    if(!next.ok)throw new RangeError('Invalid Blackout order in save: '+next.code);
    state=next.state;
  }
  return state;
}
