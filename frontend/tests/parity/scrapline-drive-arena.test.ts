import {expect,it} from 'vitest';
import {planScraplineDriveArena,scraplineArenaOverhang,scraplineChaseFrame} from '../../src/features/activities/scraplineDriveArena';
import {SCRAPLINE_MATCH_HALF_EXTENT} from '../../src/features/activities/scraplineLocalMatch';
import {SCRAPLINE_CELL_METRES} from '../../src/features/activities/scraplineSimulation';

it.each([SCRAPLINE_MATCH_HALF_EXTENT/SCRAPLINE_CELL_METRES,24/SCRAPLINE_CELL_METRES])('keeps industrial scenery outside the physical field at %d',extent=>{
  const plan=planScraplineDriveArena(extent);
  expect(plan.some(piece=>piece.shape==='round')).toBe(true);
  for(const piece of plan) {
    const [x,y,z]=piece.center;
    const [w,h,d]=piece.size;
    if(piece.surface)expect(y+h/2).toBeLessThan(.011);
    else expect(Math.max(Math.abs(x)-w/2,Math.abs(z)-d/2)).toBeGreaterThanOrEqual(extent+scraplineArenaOverhang);
  }
  expect(new Set(plan.map(piece=>(piece.shape??'box')+':'+piece.style)).size).toBeLessThan(16);
});

it('aims ahead of the actual craft while drawing the chase camera closer near the boundary',()=>{
  const north=scraplineChaseFrame([0,.6,0],0,18,28);
  expect(north.eye[2]).toBeLessThan(0);
  expect(north.target[2]).toBeGreaterThan(0);
  const turned=scraplineChaseFrame([0,.6,0],Math.PI/2,18,28);
  expect(turned.eye[0]).toBeCloseTo(north.eye[2]);
  expect(turned.target[0]).toBeCloseTo(north.target[2]);
  const edge=scraplineChaseFrame([0,.6,28],Math.PI,18,28);
  expect(edge.eye[2]-28).toBeLessThan(-north.eye[2]);
  expect(edge.eye[1]).toBeGreaterThan(4);
});
