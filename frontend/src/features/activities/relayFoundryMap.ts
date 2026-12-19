/** Foundry local range. Author in metres; only the legacy simulation boundary uses grid ticks. */
export const relayMetersPerTick = .025;
const ticks = (meters:number) => Math.round(meters / relayMetersPerTick);
const walls = [
  // West stock receiving and maintenance: two-sided access, offset entries.
  [4,12,12,.45,'bulkhead'], [4,12,.45,5,'bulkhead'], [4,23,.45,5,'bulkhead'],
  [4,27.55,12,.45,'bulkhead'], [15.55,12,.45,5,'bulkhead'], [15.55,23,.45,5,'bulkhead'],
  [7,15,2.1,2.4,'machine'], [10,23,2.4,2,'service'],
  // North furnace exchange. Open floor routes pass to both ends of the bank.
  [18,9,24,.55,'bulkhead'], [18,9,.55,6.6,'bulkhead'], [41.45,9,.55,6.6,'bulkhead'],
  [22,13,3.8,2.3,'machine'], [28.2,12.7,3.6,2.8,'machine'], [35,13,3,2.3,'machine'],
  // Casting floor, maintenance trench and coolant crossover.
  [17.6,17.7,2.8,.75,'shield'], [39.6,21.55,2.8,.75,'shield'],
  [22.1,23.5,4.2,1.3,'battery'], [33.7,15.95,4.2,1.3,'battery'],
  // South coolant lane: mirrored route length, different equipment identity.
  [18,30.45,24,.55,'bulkhead'], [18,24.4,.55,6.6,'bulkhead'], [41.45,24.4,.55,6.6,'bulkhead'],
  [22,24.7,3.8,2.3,'battery'], [28.2,24.5,3.6,2.8,'battery'], [35,24.7,3,2.3,'battery'],
  // Dispatch hall and equipment inspection.
  [44,12,12,.45,'bulkhead'], [55.55,12,.45,5,'bulkhead'], [55.55,23,.45,5,'bulkhead'],
  [44,27.55,12,.45,'bulkhead'], [44,12,.45,5,'bulkhead'], [44,23,.45,5,'bulkhead'],
  [49,15,2.4,2,'service'], [51,22.6,2.1,2.4,'loading'],
  // Rail sidings break perimeter lines at staggered offsets.
  [9,5,7,2,'container'], [43,5.8,7.5,2,'loading'], [27,4.8,6,1.1,'shield'],
  [9.5,32.2,7.5,2,'loading'], [44,33,7,2,'container'], [27,34.1,6,1.1,'shield'],
] as const;

export const foundryFootprintMeters = { width:60, depth:40 } as const;
export const foundryDeckMeters = { x:21, z:18.4, width:18, depth:3.2, ramp:4, rise:.9 } as const;
export const relayFoundryMap = {
  id:'foundry-local',
  name:'Foundry · local training',
  description:'60 × 40 m casting plant. Sweep the furnace hall or coolant lane, or cross the raised center deck. Browser-local Practice only.',
  accent:'#ff965a', surface:'#434c56',
  width:ticks(foundryFootprintMeters.width), height:ticks(foundryFootprintMeters.depth),
  relief:{x:ticks(foundryDeckMeters.x), y:ticks(foundryDeckMeters.z), w:ticks(foundryDeckMeters.width),
    h:ticks(foundryDeckMeters.depth), run:ticks(foundryDeckMeters.ramp), rise:ticks(foundryDeckMeters.rise)},
  walls:walls.map(([x,y,w,h,kind])=>({x:ticks(x),y:ticks(y),w:ticks(w),h:ticks(h),kind})),
  drones:[[3.1,20],[13.2,18.3],[26,19.65],[25.3,11.35],[30,28.6],[46.9,19.2],[53.2,21.8],[36.3,31.8]].map(([x,y])=>[ticks(x!),ticks(y!)]),
};
