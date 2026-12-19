import {relayMetersPerTick} from './relayFoundryMap';

type Wall = readonly [x:number,z:number,w:number,d:number,kind:string];
export const frostlineSize=150;
export const frostlineDeck={x:49,z:99,w:39,d:7,run:6,rise:1.05};
export const frostlineSpawn={x:27,z:102.5};
const ticks=(meters:number)=>Math.round(meters/relayMetersPerTick);
const W=(x:number,z:number,w:number,d:number,kind='bulkhead'):Wall=>[x,z,w,d,kind];
export const frostlineShelters=[
  {x:15,z:89,w:21,d:25,finish:'ceramic'},
  {x:19,z:29,w:32,d:35,finish:'ceramic'},
  {x:65,z:21,w:37,d:18,finish:'ceramic'},
  {x:113,z:29,w:24,d:23,finish:'steel'},
  {x:105,z:82,w:32,d:26,finish:'ceramic'},
  {x:32,z:120,w:35,d:18,finish:'rubber'},
  {x:101,z:121,w:32,d:15,finish:'steel'},
] as const;
export const frostlineWalls:Wall[]=[
  // Quarantine annex: offset side portals, clear east window to the south deck.
  W(15,89,13,.4),W(31,89,5,.4),W(15,89,.4,14),W(15,108,.4,6),W(15,113.6,21,.4),
  W(35.6,89,.4,10.5),W(35.6,105.5,.4,8.5),
  W(19.2,93,3.8,2.1,'console'),W(19.5,108.7,3.4,2.1,'console'),W(28,108,.75,3.2,'service'),
  // Cold lab. Galleries bend around the dividing wall and connect to a west airlock.
  W(19,29,25,.45),W(47.6,29,3.4,.45),W(19,30,.4,21),W(19,55,.4,9),W(19,63.6,13,.4),W(37.8,63.6,13.2,.4),
  W(50.6,29,.4,11),W(50.6,46,.4,18),W(27,39,13,.48),W(39.55,39,.45,9),W(29,55.3,9,.48),
  W(22.7,34,2,2.1,'console'),W(42,34,3,2,'service'),W(42,54,4,2.5,'machine'),W(22.9,58,4,2,'console'),
  // Exterior compressor loop: offset baffles, isolated valve stations, plinth-mounted vessels.
  W(62,60.5,15,.55,'shield'),W(80.5,60.5,14,.55,'shield'),W(94,60.5,.55,13,'shield'),
  W(61.5,60.5,.55,12,'shield'),W(61.5,77.5,.55,5,'shield'),W(62,82,11,.55,'shield'),W(77.5,82,17,.55,'shield'),
  W(68,67,5.6,5.6,'tower'),W(84,69,5.6,5.6,'tower'),W(74,76,6,2.1,'machine'),
  W(57,86,3.1,2.9,'battery'),W(83,90,4.2,2.4,'service'),W(91.4,96,3,.8,'shield'),
  // Spectrometer gallery has an accessible entrance opposite the observation pylons.
  W(65,21,17,.42),W(87,21,15,.42),W(65,21,.42,18),W(101.6,21,.4,18),
  W(65,38.6,11,.4),W(80.4,38.6,21.6,.4),W(71,27,17,1.1,'console'),W(92,30,4,3,'machine'),
  W(72,10,3.2,3.2,'tower'),W(94,8,3.2,3.2,'tower'),W(58,45,4.8,3.8,'battery'),
  // North-east insulated sample shed.
  W(113,29,24,.4),W(113,29,.4,23),W(136.6,29,.4,23),W(113,51.6,9,.4),W(126.8,51.6,10.2,.4),
  W(116,34,4,5,'container'),W(129,43,3.9,2.7,'loading'),
  // Operations hall: one long room with a service alcove and window-side circulation.
  W(105,82,9,.4),W(119,82,18,.4),W(105,82,.4,15),W(105,102,.4,6),
  W(136.6,82,.4,26),W(105,107.6,20,.4),W(129.8,107.6,7.2,.4),
  W(112,91,9,.55),W(120.5,91,.56,6),W(125,87,7,2.35,'console'),W(129,101,4,2.75,'loading'),
  // Service shelters and outer approach arcs keep the edge navigable without empty racing lanes.
  W(32,120,14,.45),W(50.6,120,16.4,.45),W(32,120,.45,18),W(66.55,120,.45,11),
  W(32,137.6,35,.4),W(35.5,123.5,5,4,'machine'),W(56,130,6,3,'loading'),
  W(101,121,15,.4),W(120.8,121,12.2,.4),W(101,121,.4,15),W(132.6,121,.4,15),
  W(101,135.6,32,.4),W(105,125,5,4,'container'),W(123,128,5,3.2,'machine'),
  W(11,70,7,2.4,'container'),W(27,74,2.4,6,'battery'),W(42,81,3.4,3.4,'tower'),
  W(11,127,7,2.5,'loading'),W(41,143,10,1.05,'shield'),W(75,135,2.6,5,'battery'),
  W(121,64,7.7,2.7,'container'),W(134,67,4.4,3.8,'machine'),W(141,88,2.7,7.2,'battery'),
  W(34,12,4.5,4.5,'tower'),W(47,15,7,1.6,'shield'),W(9,43,2.8,7.4,'container'),
  W(11,13,6.8,3,'loading'),W(126,12,6.2,3.2,'container'),W(137,139,3.5,5,'machine'),
];

export const relayFrostlineMap={
  id:'frostline-local',
  name:'Frostline · local training',
  description:'150 × 150 m polar research plant. Exit quarantine, cross the raised maintenance walk, and follow the outdoor coolant loop. Browser-local Practice only.',
  accent:'#85dbe9',surface:'#dce4ec',width:ticks(frostlineSize),height:ticks(frostlineSize),
  relief:{x:ticks(frostlineDeck.x),y:ticks(frostlineDeck.z),w:ticks(frostlineDeck.w),h:ticks(frostlineDeck.d),run:ticks(frostlineDeck.run),rise:ticks(frostlineDeck.rise)},
  practiceSpawn:{x:ticks(frostlineSpawn.x),y:ticks(frostlineSpawn.z)},practiceSeconds:180,
  walls:frostlineWalls.map(([x,y,w,h,kind])=>({x:ticks(x),y:ticks(y),w:ticks(w),h:ticks(h),kind})),
  drones:[[28.75,102.5],[24,96],[49,110],[61,103],[75,96],[68,76],[85,65],[116,97],
    [120,130],[47,128],[115,43],[85,33],[34,47],[40,20]].map(([x,y])=>[ticks(x!),ticks(y!)]),
};
