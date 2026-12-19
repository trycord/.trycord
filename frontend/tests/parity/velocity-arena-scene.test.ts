import {expect,it} from 'vitest';
import {arenaWorldPoint} from '../../src/features/activities/velocityArenaScene3D';
import {labBounds,labObstacles} from '../../src/features/activities/velocityModular';

it('maps the simulation axes into centered ground coordinates at the same scale for vehicle and cover',()=>{
  expect(arenaWorldPoint(0,0)).toEqual([-18,-10]);
  expect(arenaWorldPoint(labBounds.w,labBounds.h)).toEqual([18,10]);
  const cover=labObstacles[0]!;
  const [left,top]=arenaWorldPoint(cover.x,cover.y);
  const [right,bottom]=arenaWorldPoint(cover.x+cover.w,cover.y+cover.h);
  expect(right-left).toBeCloseTo(cover.w*.05);
  expect(bottom-top).toBeCloseTo(cover.h*.05);
});
