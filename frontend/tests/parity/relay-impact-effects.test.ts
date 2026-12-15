import { describe, expect, it } from 'vitest';
import type { RelayBoltImpact } from '../../../backend/src/services/voice/relay-projectiles.mjs';
import { RelayImpactEffects, relayImpactWall } from '../../src/features/activities/relayImpactEffects';
import type { Arena } from '../../src/features/activities/relayMaps';

const scale=.025, arena:Arena={width:400,height:300,walls:[{x:100,y:70,w:25,h:40}]};
const contact:RelayBoltImpact={id:1,team:0,kind:'cover',x:96.42,y:90,z:62};
const camera={x:1.75,y:1.55,z:2.25};

describe('local Relay impact effects',()=>{
  it('pins a mark to the outward wall plane without altering the match contact point',()=>{
    expect(relayImpactWall(arena,contact)).toEqual({axis:'x',position:100,normal:-1,margin:20});
    expect(relayImpactWall(arena,{...contact,x:128.58})?.normal).toBe(1);
    expect(relayImpactWall(arena,{...contact,x:3.58})?.position).toBe(0);
    expect(relayImpactWall(arena,{...contact,x:111,y:66.42})).toMatchObject({axis:'y',position:70,normal:-1});
    expect(relayImpactWall(arena,{...contact,kind:'target'})).toBeUndefined();
    expect(relayImpactWall(arena,{...contact,z:3.58})).toBeUndefined();
    expect(relayImpactWall(arena,{...contact,y:68,z:63})).toBeUndefined();
    expect(relayImpactWall(arena,{...contact,x:82})).toBeUndefined();
    const effects=new RelayImpactEffects();
    effects.observe([contact],arena,1000);
    const marks=effects.faces(camera,1300,scale,3,true);
    expect(marks).toHaveLength(10);
    expect(marks.flatMap(f=>f.points).every(v=>v.x>2.485&&v.x<2.499)).toBe(true);
    expect(marks.every(f=>f.normal?.x===-1&&!f.emissive)).toBe(true);
    expect(contact.x).toBe(96.42);
  });

  it('uses deterministic quality-scaled sparks and skips moving effects with reduced motion',()=>{
    const a=new RelayImpactEffects(),b=new RelayImpactEffects();
    a.observe([contact],arena,1000);b.observe([contact],arena,1000);
    expect(a.faces(camera,1140,scale,4,false)).toEqual(b.faces(camera,1140,scale,4,false));
    expect(a.faces(camera,1140,scale,4,false).filter(f=>f.emissive)).toHaveLength(7);
    expect(a.faces(camera,1140,scale,0,false).filter(f=>f.emissive)).toHaveLength(3);
    expect(a.faces(camera,1140,scale,4,true).every(f=>!f.emissive)).toBe(true);
    expect(a.faces(camera,1420,scale,4,false).every(f=>!f.emissive)).toBe(true);
    expect(a.faces({x:29,y:1,z:2},1420,scale,4,false)).toEqual([]);
  });

  it('bounds local memory, expires marks and deduplicates retained event frames',()=>{
    const effects=new RelayImpactEffects();
    for(let i=1;i<=200;i++)effects.observe([{...contact,id:i}],arena,1000);
    expect(effects.faces(camera,1100,scale,4,true)).toHaveLength(180);
    effects.observe([{...contact,id:200}],arena,3700);
    expect(effects.faces(camera,3799,scale,4,true)).toHaveLength(180);
    expect(effects.faces(camera,3800,scale,4,true)).toEqual([]);
    effects.observe([{...contact,id:200}],arena,3999);
    expect(effects.faces(camera,4000,scale,4,true)).toEqual([]);
  });

  it('does not make mark or sparks without a confirmed cover event',()=>{
    const effects=new RelayImpactEffects();
    effects.observe([{...contact,kind:'target'}, {...contact,id:2,x:Number.NaN}],arena,1000);
    expect(effects.faces(camera,1100,scale,4,false)).toEqual([]);
    effects.observe([{...contact,id:3,z:3.58}],arena,1100);
    expect(effects.faces(camera,1210,scale,4,false).every(f=>f.emissive)).toBe(true);
    expect(effects.faces(camera,1210,scale,4,true)).toEqual([]);
    expect(effects.faces(camera,1500,scale,4,false)).toEqual([]);
  });
});
