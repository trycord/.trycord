import type { Ship } from './bridgeSimulation';

type Sample = Pick<Ship,'elapsed'|'power'|'heat'|'phase'>;
export type BridgeCoolingPose = { elapsed:number; rotation:number; speed:number; opening:number };
const tau=2*Math.PI;
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const timeOf=(ship:Sample)=>Number.isFinite(ship.elapsed)?Math.max(0,ship.elapsed):0;
export function bridgeCoolingReading(ship:Pick<Ship,'power'|'heat'>){
  const units=Number.isFinite(ship.power.cooling)?clamp(Math.trunc(ship.power.cooling),0,4):0;
  return {units,hot:ship.heat>88};
}
export function initialBridgeCoolingPose(ship:Sample):BridgeCoolingPose{
  const {units}=bridgeCoolingReading(ship);
  return {elapsed:timeOf(ship),rotation:0,speed:units*1.65,opening:units>0?1:0};
}

/** Browser-only motion samples the real ship clock and coolant bus. No extra
 * animation loop or simulation authority; bounded catch-up after missed snapshots.
 */
export function advanceBridgeCoolingPose(
  previous:BridgeCoolingPose, ship:Sample, animate:boolean,
):BridgeCoolingPose {
  const elapsed=timeOf(ship);
  if(elapsed<previous.elapsed)return initialBridgeCoolingPose(ship); // Replay/new rescue.
  const readable=bridgeCoolingReading(ship);
  const target=readable.units*1.65,targetOpening=readable.units>0?1:0;
  if(!animate||ship.phase==='won'||ship.phase==='lost')return {
    elapsed,rotation:previous.rotation,speed:target,opening:targetOpening,
  };
  const dt=Math.min(.25,elapsed-previous.elapsed), blend=1-Math.exp(-dt*7);
  const speed=previous.speed+(target-previous.speed)*blend;
  const opening=previous.opening+(targetOpening-previous.opening)*blend;
  return {elapsed,rotation:(previous.rotation+dt*(speed+previous.speed)*.5)%tau,
    speed:Math.abs(speed-target)<.002?target:speed,opening:Math.abs(opening-targetOpening)<.002?targetOpening:opening};
}
