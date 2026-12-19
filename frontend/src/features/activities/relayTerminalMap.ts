import {relayMetersPerTick} from './relayFoundryMap';

const ticks=(meters:number)=>Math.round(meters/relayMetersPerTick);
type Bounds = readonly [x:number,z:number,w:number,d:number];
type Feature=readonly [...Bounds,kind:string];
const feature=(x:number,z:number,w:number,d:number,kind:string):Feature=>[x,z,w,d,kind];
export const terminalFootprintMeters=150;
export const terminalTransferDeck={x:57,z:70.5,w:36,d:9,run:6,rise:.9};
export const terminalSpawnMeters={x:43,z:75};
export const terminalRooms = [
  {name:'ARRIVALS',box:[22,55,26,40],finish:'ceramic'},
  {name:'DEPARTURES',box:[102,55,26,40],finish:'ceramic'},
  {name:'NORTH PLATFORM',box:[46,32,58,18],finish:'rubber'},
  {name:'SOUTH PLATFORM',box:[46,100,58,18],finish:'rubber'},
  {name:'BAGGAGE',box:[12,23,25,20],finish:'steel'},
  {name:'SERVICE',box:[113,107,25,20],finish:'steel'},
  {name:'CONTROL',box:[113,23,25,20],finish:'ceramic'},
  {name:'MAINTENANCE',box:[12,107,25,20],finish:'steel'},
] as const;

const perimeter=(box:Bounds):Feature[]=>{
  const [x,z,w,d]=box,t=.45;
  // Each room has four openings; opposed doors allow real through-travel.
  // Vary clear widths to break sightlines. No invisible blocking gate volume.
  const west=d>30?8:4.4, north=w>40?6.6:3.2;
  const a=(w-north)/2,b=(d-west)/2;
  return [
    feature(x,z,a,t,'bulkhead'),feature(x+a+north,z,a,t,'bulkhead'),
    feature(x,z+d-t,a,t,'bulkhead'),feature(x+a+north,z+d-t,a,t,'bulkhead'),
    feature(x,z+t,t,b-t,'bulkhead'),feature(x,z+b+west,t,b-t,'bulkhead'),
    feature(x+w-t,z+t,t,b-t,'bulkhead'),feature(x+w-t,z+b+west,t,b-t,'bulkhead'),
  ];
};

export const terminalFeatures:Feature[]=[
  ...terminalRooms.flatMap(room=>perimeter(room.box)),
  // Terminal queues and information desks; nothing in the west-east approach
  // centreline, so a first-time player can walk directly toward the transfer ramp.
  ...[29,111].flatMap(x=>[61,84].map(z=>feature(x,z,7,2.1,'console'))),
  ...[24,118].flatMap(x=>[68.3,80.8].map(z=>feature(x,z,2.4,.85,'shield'))),
  // Platforms have departure kiosks, cross-aisles, and a luggage line.
  ...[38,105.5].flatMap(z=>[51,64,81,94].map(x=>feature(x,z,3.8,2.25,'console'))),
  ...[33,110].flatMap(z=>[56,87].map(x=>feature(x,z,4.2,2.3,'loading'))),
  // Freight and service fit-outs, offset around the portal centers.
  ...[16,117].flatMap(x=>[27,111].map(z=>feature(x,z,4.6,2.65,'machine'))),
  ...[26,127].flatMap(x=>[35.3,119.3].map(z=>feature(x,z,5.3,2.45,'container'))),
  // Covered bus islands and exterior baggage tugs, arranged for connected loops.
  ...[14,132].flatMap(x=>[56,70.2,85,96].map(z=>feature(x,z,3.3,2.65,'loading'))),
  ...[36,108].flatMap(x=>[11.5,136].map(z=>feature(x,z,6.8,3.1,'container'))),
  ...[69,84].flatMap(x=>[16,130].map(z=>feature(x,z,3.4,3.4,'machine'))),
  ...[52,96].flatMap(x=>[57,90].map(z=>feature(x,z,3.5,2,'shield'))),
  ...[60,86].flatMap(x=>[62,85].map(z=>feature(x,z,2.1,2.1,'console'))),
  // Windbreaks at outdoor court boundaries, with open spaces between sections.
  ...[55,83].flatMap(x=>[22,126].map(z=>feature(x,z,12,.48,'bulkhead'))),
  ...[8,141.55].flatMap(x=>[40,66,103].map(z=>feature(x,z,.45,10,'bulkhead'))),
];
const deck=terminalTransferDeck;
export const relayTerminalMap={
  id:'terminal-local',
  name:'Terminal · local training',
  description:'150 × 150 m intermodal station. Explore arrival halls, exterior service yards and a raised transfer platform. Browser-local Practice only.',
  accent:'#74c7db',surface:'#d2dbe1',
  width:ticks(terminalFootprintMeters),height:ticks(terminalFootprintMeters),
  relief:{x:ticks(deck.x),y:ticks(deck.z),w:ticks(deck.w),h:ticks(deck.d),run:ticks(deck.run),rise:ticks(deck.rise)},
  practiceSpawn:{x:ticks(terminalSpawnMeters.x),y:ticks(terminalSpawnMeters.z)},
  practiceSeconds:180,
  walls:terminalFeatures.map(([x,y,w,h,kind])=>({x:ticks(x),y:ticks(y),w:ticks(w),h:ticks(h),kind})),
  drones:[[44.75,75],[39,62],[29,89],[24,32],[77,41],[74,74],[120,78],[118,116],
    [79,113],[28,115],[123,35],[74,15],[138,93],[73,140]].map(([x,y])=>[ticks(x!),ticks(y!)]),
};
