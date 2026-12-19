import {expect,it} from 'vitest';
import {arenaScene,arenaScale,fire,newRound,step} from '../../src/features/activities/relayEngine';
import {isRelayLocalMap,relayMap,relayMaps,relayPracticeMaps} from '../../src/features/activities/relayMaps';
import {relayTerminalMap as terminal,terminalRooms,terminalTransferDeck} from '../../src/features/activities/relayTerminalMap';

it('authors a 150 × 150 m playable station, but does not publish it to Versus',()=>{
  expect([terminal.width*arenaScale,terminal.height*arenaScale]).toEqual([150,150]);
  expect(isRelayLocalMap(terminal.id)).toBe(true);
  expect(relayPracticeMaps.map(map=>map.id)).toContain(terminal.id);
  expect(relayMaps.map(map=>map.id)).not.toContain(terminal.id);
  expect(relayMap(terminal.id).id).not.toBe(terminal.id);
  expect(newRound(terminal.id,true,'explore').targets).toEqual([]);
  expect(terminal.drones).toHaveLength(14);
  expect(terminalRooms).toHaveLength(8);
});

it('connects each room, both outer aprons and all targets with operative clearance',()=>{
  const width=300,depth=300,r=.31/arenaScale;
  const open=(x:number,z:number)=>{
    const a=(x+.5)*20,b=(z+.5)*20;
    return a>=r&&b>=r&&a<=terminal.width-r&&b<=terminal.height-r
      &&!terminal.walls.some(wall=>a>wall.x-r&&a<wall.x+wall.w+r&&b>wall.y-r&&b<wall.y+wall.h+r);
  };
  const cell=(x:number,y:number)=>Math.floor(y/20)*width+Math.floor(x/20);
  const reached=new Set<number>(), queue=[cell(terminal.practiceSpawn.x,terminal.practiceSpawn.y)];
  while(queue.length){
    const i=queue.pop()!,x=i%width,z=Math.floor(i/width);
    if(reached.has(i)||!open(x,z))continue;
    reached.add(i);
    for(const [a,b] of [[x-1,z],[x+1,z],[x,z-1],[x,z+1]] as const)
      if(a>=0&&a<width&&b>=0&&b<depth&&!reached.has(b*width+a))queue.push(b*width+a);
  }
  for(const [x,z] of terminal.drones)expect(reached.has(cell(x!,z!)),`target ${x},${z}`).toBe(true);
  for(const {box:[x,z,w,d],name} of terminalRooms)
    expect(reached.has(cell((x+w/2)/arenaScale,(z+d/2)/arenaScale)),name).toBe(true);
  for(const [x,z] of [[13,58],[139,58],[75,8],[75,143],[58,75],[90,75]])
    expect(reached.has(cell(x!/arenaScale,z!/arenaScale))).toBe(true);
});

it('uses actual collision/terrain motion and confirms the first target with three practice pulses',()=>{
  const state=newRound(terminal.id,false);
  expect(state.remaining).toBe(180);
  expect(state.body).toBeDefined();
  state.state='playing';
  for(let shot=0;shot<3;shot++){
    expect(fire(state)).toBe(true);
    for(let i=0;i<35;i++)step(state,.02,0,0,0);
  }
  expect(state.targets.filter(target=>target.hit)).toHaveLength(1);
  for(let i=0;i<280;i++)step(state,.02,1,0,0);
  expect(state.player.x).toBeGreaterThan(63);
  expect(state.player.y).toBeCloseTo(1.55+terminalTransferDeck.rise);
  for(let i=0;i<130;i++)step(state,.02,0,1,0);
  expect(state.player.z).toBeLessThan(69);
  expect(state.player.y).toBeCloseTo(1.55);
  const scene=arenaScene(state.arena!);
  expect(scene.some(face=>face.points.every(point=>Math.abs(point.y-.9)<1e-6))).toBe(true);
  expect(scene.some(face=>face.normal?.y===-1&&face.points.every(point=>point.y===3.45))).toBe(true);
  const floors=[...new Set(scene.filter(face=>face.normal?.y===1&&face.points[0]?.y===0).map(face=>face.material))];
  expect(floors).toEqual(expect.arrayContaining([1,2,5,6,7]));
  expect(scene.length).toBeLessThan(2400);
});
