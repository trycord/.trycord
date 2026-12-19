import {describe,expect,it} from 'vitest';
import {rayScraplineConstruction,SCRAPLINE_BUILD_FLOOR} from '../../src/features/activities/scraplineConstructionRay';
import {advanceScraplineConstruction,lookScraplineConstruction,normalizeScraplineControls,scraplineDefaultControls,scraplineStartPose} from '../../src/features/activities/scraplineConstructionControls';
const c=SCRAPLINE_BUILD_FLOOR+.5;
describe('Scrapline first-person construction',()=>{
  it('resolves all six faces to exact adjacent integer cells',()=>{
    for(const axis of ['x','y','z'] as const)for(const sign of [-1,1]){
      const normal={x:0,y:0,z:0,[axis]:sign},origin={x:normal.x*3,y:c+normal.y*3,z:normal.z*3};
      const direction={x:-normal.x,y:-normal.y,z:-normal.z};
      expect(rayScraplineConstruction(origin,direction,new Set(['0:0:0']))).toEqual({cell:{x:0,y:0,z:0},normal,adjacent:normal});
    }
  });
  it('picks the near occupied cell and does not go through an initial clipped part',()=>{
    const world=new Set(['0:0:0','2:0:0','4:0:0']);
    expect(rayScraplineConstruction({x:0,y:c,z:0},{x:1,y:0,z:0},world)?.cell.x).toBe(2);
    expect(rayScraplineConstruction({x:4,y:c,z:0},{x:-1,y:0,z:0},world,1)).toBeNull();
    expect(rayScraplineConstruction({x:6,y:c,z:0},{x:-1,y:0,z:0},world)?.cell.x).toBe(4);
  });
  it('gives a stable entry face at an exact corner and rejects malformed rays',()=>{
    const world=new Set(['0:0:0']);
    expect(rayScraplineConstruction({x:1,y:c,z:1},{x:-9,y:0,z:-9},world)?.adjacent).toEqual({x:1,y:0,z:0});
    expect(rayScraplineConstruction({x:NaN,y:c,z:1},{x:1,y:0,z:0},world)).toBeNull();
    expect(rayScraplineConstruction({x:0,y:c,z:1},{x:0,y:0,z:0},world)).toBeNull();
  });
  it('opens aimed at the core, flies with no gravity, and bounds settings',()=>{
    const camera={...scraplineStartPose};
    expect(rayScraplineConstruction(camera,lookScraplineConstruction(camera),new Set(['0:0:0']))?.adjacent).toEqual({x:0,y:0,z:1});
    advanceScraplineConstruction(camera,new Set(['KeyW','Space']),.05,scraplineDefaultControls);
    expect(camera.y).toBeGreaterThan(scraplineStartPose.y);
    expect(camera.z).toBeLessThan(scraplineStartPose.z);
    const y=camera.y;
    advanceScraplineConstruction(camera,new Set(),5,scraplineDefaultControls);expect(camera.y).toBe(y);
    expect(normalizeScraplineControls({speed:1e10,repeat:-3,sensitivity:Infinity})).toMatchObject({speed:18,repeat:0,sensitivity:1});
  });
});
