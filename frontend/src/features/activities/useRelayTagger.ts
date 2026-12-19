import { useRef, useState } from 'react';
import { taggerName, type Tagger } from './relayModels';

import { RELAY_DEFAULT_KIT, relayCombatSlot, type RelayCombatKit, type RelayCombatSlot } from './relayEquipmentKeys';

const storageKey='trycord.relay.tagger';
function readTagger():Tagger {
  try {
    const saved=localStorage.getItem(storageKey);
    if(saved&&Object.hasOwn(taggerName,saved))return saved as Tagger;
  }catch{ /* preference unavailable */ }
  return 'carbine';
}

export function useRelayTagger() {
  const [tagger,setTagger]=useState(readTagger);
  return [tagger,(value:Tagger)=>{
    setTagger(value);
    try{localStorage.setItem(storageKey,value);}catch{ /* keep in memory */ }
  }] as const;
}


const kitKey='trycord.relay.combat-kit.v1';
function readKit():RelayCombatKit {
  const fallback={...RELAY_DEFAULT_KIT};
  const prior=readTagger();
  fallback[relayCombatSlot(prior)]=prior;
  try {
    const saved=JSON.parse(localStorage.getItem(kitKey)??'null');
    for(const slot of ['primary','secondary','melee'] as const){
      const id=saved?.[slot];
      if(typeof id==='string'&&Object.hasOwn(taggerName,id)&&relayCombatSlot(id as Tagger)===slot)fallback[slot]=id as Tagger;
    }
  }catch{ /* settings unavailable */ }
  return fallback;
}
export function useRelayCombatKit() {
  const [kit,setKit]=useState(readKit);
  const items=useRef(kit);
  const previous=useRef<RelayCombatSlot>('primary');
  function select(current:Tagger,id:Tagger){
    const from=relayCombatSlot(current),to=relayCombatSlot(id);
    if(from!==to)previous.current=from;
    if(items.current[to]===id)return;
    const updated={...items.current,[to]:id};
    items.current=updated;setKit(updated);
    try{localStorage.setItem(kitKey,JSON.stringify(updated));}catch{ /* keep in memory */ }
  }
  return {kit,select,resolve:(which:RelayCombatSlot|'previous')=>items.current[which==='previous'?previous.current:which]};
}
