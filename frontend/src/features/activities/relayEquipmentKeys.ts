import { useEffect, useRef, type RefObject } from 'react';
import type { Tagger } from './relayModels';

export const RELAY_SLOTS = ['sidearm','compact','carbine','bullpup','scout'] as const satisfies readonly Tagger[];
export function relayEquipmentKey(key:string):Tagger|undefined {
  return /^[1-5]$/.test(key) ? RELAY_SLOTS[Number(key)-1] : undefined;
}
export function nextRelayEquipment(current:Tagger,direction:number):Tagger {
  const index=RELAY_SLOTS.indexOf(current);
  return direction ? RELAY_SLOTS[(index+(direction>0?1:-1)+RELAY_SLOTS.length)%RELAY_SLOTS.length]! : current;
}
// Real mouse wheel and trackpad gestures share one binding. A sustained
// trackpad fling is one command, not five rapid loadout changes.
export function useRelayWheel(ref:RefObject<HTMLElement|null>,enabled:boolean,change:(direction:number)=>void){
  const handler=useRef(change);
  handler.current=change;
  useEffect(()=>{
    const target=ref.current;
    if(!target||!enabled)return;
    let last=-Infinity,direction=0;
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey||event.metaKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
      if(document.activeElement!==target&&document.pointerLockElement!==target)return;
      event.preventDefault();
      const next=Math.sign(event.deltaY),now=performance.now();
      if(now-last>135||direction!==next)handler.current(next);
      last=now;direction=next;
    };
    target.addEventListener('wheel',wheel,{passive:false});
    return ()=>target.removeEventListener('wheel',wheel);
  },[enabled,ref]);
}
