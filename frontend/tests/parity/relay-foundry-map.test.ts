import {expect, it} from 'vitest';
import {arenaScene, arenaScale, fire, newRound, step} from '../../src/features/activities/relayEngine';
import {relayFoundryMap as foundry, foundryDeckMeters, foundryFootprintMeters} from '../../src/features/activities/relayFoundryMap';
import {relayMap, relayMaps, relayPracticeMaps} from '../../src/features/activities/relayMaps';

it('keeps the metric Foundry in local Practice only',()=>{
  expect([foundry.width*arenaScale,foundry.height*arenaScale]).toEqual(Object.values(foundryFootprintMeters));
  expect(foundry.relief.rise*arenaScale).toBeCloseTo(foundryDeckMeters.rise);
  expect(foundry.relief.h*arenaScale).toBeCloseTo(foundryDeckMeters.depth);
  expect(relayPracticeMaps.map(m=>m.id)).toContain(foundry.id);
  expect(relayMaps.map(m=>m.id)).not.toContain(foundry.id);
  expect(relayMap(foundry.id).id).not.toBe(foundry.id);
});

it('has connected traversable north, center and south routes with eight accessible targets',()=>{
  // Quarter-metre planning cells; clear a full operative's collision radius.
  const w=240,d=160,r=.31/arenaScale;
  const open=(x:number,y:number)=>{
    const xx=(x+.5)*10,yy=(y+.5)*10;
    return xx>=r&&yy>=r&&xx<=foundry.width-r&&yy<=foundry.height-r
      &&!foundry.walls.some(b=>xx>b.x-r&&xx<b.x+b.w+r&&yy>b.y-r&&yy<b.y+b.h+r);
  };
  const reached=new Set<number>(), queue=[80*w+5];
  while(queue.length){
    const i=queue.pop()!,x=i%w,y=Math.floor(i/w);
    if(reached.has(i)||!open(x,y))continue;
    reached.add(i);
    for(const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]] as const)
      if(a>=0&&a<w&&b>=0&&b<d&&!reached.has(b*w+a))queue.push(b*w+a);
  }
  expect(foundry.drones).toHaveLength(8);
  for (const [x,y] of foundry.drones)expect(reached.has(Math.floor(y!/10)*w+Math.floor(x!/10))).toBe(true);
  for (const [x,y] of [[30,7],[30,20],[30,33]])expect(reached.has(y!*4*w+x!*4)).toBe(true);
});

it('tags the first target and crosses the raised deck using real Practice movement',()=>{
  const round = newRound(foundry.id,true);
  expect(round.remaining).toBe(90);
  round.state='playing';
  for(let shot=0;shot<3;shot++){
    expect(fire(round)).toBe(true);
    for(let i=0;i<40;i++)step(round,.02,0,0,0);
  }
  expect(round.targets[0]?.hit).toBe(true);
  for(let i=0;i<320;i++)step(round,.02,1,0,0);
  expect(round.player.x).toBeGreaterThan(24);
  expect(round.player.y).toBeGreaterThan(2.2);
  expect(arenaScene(round.arena!).some(f=>f.points.every(p=>Math.abs(p.y-.9)<1e-6))).toBe(true);
});
