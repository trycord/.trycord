import { useState } from 'react';
import { taggerName, type Tagger } from './relayModels';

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
