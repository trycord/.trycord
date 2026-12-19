import { useEffect, useRef, type RefObject } from 'react';
import type { Tagger } from './relayModels';

export const RELAY_SLOTS = ['sidearm','compact','carbine','bullpup','scout'] as const satisfies readonly Tagger[];
export function relayEquipmentKey(key:string):Tagger|undefined {
  return /^[1-5]$/.test(key) ? RELAY_SLOTS[Number(key)-1] : undefined;
}
export function nextRelayEquipment(current:Tagger,direction:number):Tagger {
  const index=RELAY_SLOTS.findIndex(id=>id===current);
  return direction ? RELAY_SLOTS[(index+(direction>0?1:-1)+RELAY_SLOTS.length)%RELAY_SLOTS.length]! : current;
}
// The buy catalog keeps its existing five numbers. Live loadouts instead
// have one primary, one sidearm, one melee item, and previous-slot recall.
export const RELAY_COMBAT_SLOTS=['primary','secondary','melee'] as const;
export type RelayCombatSlot=typeof RELAY_COMBAT_SLOTS[number];
export type RelayCombatKit=Record<RelayCombatSlot,Tagger>;
export const RELAY_DEFAULT_KIT:RelayCombatKit={
  primary:'carbine', secondary:'arc-pistol', melee:'arc-blade',
};
export function relayCombatSlot(id:Tagger):RelayCombatSlot{
  return id==='arc-blade'?'melee':id==='sidearm'||id==='arc-pistol'||id==='ion-pistol'?'secondary':'primary';
}
export const relayLegacyGear=(id:Tagger):id is typeof RELAY_SLOTS[number]=>RELAY_SLOTS.some(value=>value===id);
export function relayCombatKey(key:string):RelayCombatSlot|'previous'|undefined{
  return key==='q'?'previous':/^[1-3]$/.test(key)?RELAY_COMBAT_SLOTS[Number(key)-1]:undefined;
}
export function nextRelayCombatSlot(current:RelayCombatSlot,direction:number):RelayCombatSlot {
  const offset=Math.sign(direction)||0;
  return RELAY_COMBAT_SLOTS[(RELAY_COMBAT_SLOTS.indexOf(current)+offset+3)%3]!;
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
