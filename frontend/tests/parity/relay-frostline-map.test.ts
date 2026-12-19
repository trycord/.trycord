import {expect,it} from 'vitest';
import {arenaScene,arenaScale,fire,newRound,step} from '../../src/features/activities/relayEngine';
import {isRelayLocalMap,relayMaps,relayPracticeMaps} from '../../src/features/activities/relayMaps';
import {relayFrostlineMap as frostline,frostlineDeck,frostlineShelters} from '../../src/features/activities/relayFrostlineMap';
import {relayMaterial} from '../../src/features/activities/relayMaterials';

it('adds a full metric research plant strictly to the browser-local map catalogue',()=>{
  expect([frostline.width*arenaScale,frostline.height*arenaScale]).toEqual([150,150]);
  expect(isRelayLocalMap(frostline.id)).toBe(true);
  expect(relayPracticeMaps.map(m=>m.id)).toContain(frostline.id);
  expect(relayPracticeMaps.map(m=>m.id)).toContain('terminal-local');
  expect(relayMaps.map(m=>m.id)).not.toContain(frostline.id);
  expect(frostline.drones.length).toBe(14);
  expect(newRound(frostline.id,false,'explore').targets).toEqual([]);
});

it('connects each of the seven shelters, coolant loop and all targets with operative clearance',()=>{
  const size=300,r=.31/arenaScale;
  const cell=(x:number,z:number)=>Math.floor(z/20)*size+Math.floor(x/20);
  const reached=new Set<number>(),q=[cell(frostline.practiceSpawn.x,frostline.practiceSpawn.y)];
  while(q.length){
    const i=q.pop()!,x=i%size,z=Math.floor(i/size),u=(x+.5)*20,v=(z+.5)*20;
    if(reached.has(i)||u<r||v<r||u>frostline.width-r||v>frostline.height-r||frostline.walls
      .some(w=>u>w.x-r&&u<w.x+w.w+r&&v>w.y-r&&v<w.y+w.h+r))continue;
    reached.add(i);
    for(const [a,b] of [[x-1,z],[x+1,z],[x,z-1],[x,z+1]] as const)
      if(a>=0&&a<size&&b>=0&&b<size&&!reached.has(b*size+a))q.push(b*size+a);
  }
  for(const [x,z] of frostline.drones)expect(reached.has(cell(x!,z!)),`Target ${x},${z}`).toBe(true);
  for(const {x,z,w,d} of frostlineShelters)
    expect([-1.5,0,1.5].some(shift=>reached.has(cell((x+w/2+shift)/arenaScale,(z+d/2)/arenaScale))),
      `occupied room near ${x+w/2},${z+d/2}`).toBe(true);
  for(const [x,z] of [[57,72],[104,74],[74,87],[32,75],[90,44],[61,12],[86,141]])
    expect(reached.has(cell(x!/arenaScale,z!/arenaScale))).toBe(true);
});

it('crosses quarantine, climbs a real ramp and descends while rendering the named climate finishes',()=>{
  const state=newRound(frostline.id,false);
  expect(state.remaining).toBe(180);
  state.state='playing';
  for(let i=0;i<3;i++){
    expect(fire(state)).toBe(true);
    for(let time=0;time<35;time++)step(state,.02,0,0,0);
  }
  expect(state.targets.filter(t=>t.hit)).toHaveLength(1);
  while(state.player.x<55.3&&state.remaining>165)step(state,.02,1,0,0);
  expect(state.player.x).toBeGreaterThanOrEqual(55.3);
  expect(state.player.y).toBeCloseTo(1.55+frostlineDeck.rise);
  for(let i=0;i<115;i++)step(state,.02,0,1,0);
  expect(state.player.z).toBeLessThan(97);
  expect(state.player.y).toBeCloseTo(1.55);
  const scene=arenaScene(state.arena!);
  const layers=new Set(scene.map(face=>face.material));
  for(const layer of [relayMaterial.ceramic,relayMaterial.rubber,relayMaterial.wetConcrete,relayMaterial.steel])
    expect(layers.has(layer)).toBe(true);
  expect(scene.some(face=>face.points.every(point=>Math.abs(point.y-1.05)<1e-6))).toBe(true);
  expect(scene.length).toBeLessThan(2300);
});
