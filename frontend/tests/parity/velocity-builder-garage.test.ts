import { expect,it } from 'vitest';
import { velocityBuilderGarageLayout } from '../../src/features/activities/velocityBuilderScene3D';
import { LAB_CORE, newBuild } from '../../src/features/activities/velocityModular';

it('projects the same 7×7 build in stable world coordinates without changing a blueprint', () => {
  const grid=newBuild();
  grid[LAB_CORE-1]='wheel';
  grid[LAB_CORE+1]='hover';
  grid[LAB_CORE-7]='cell';
  grid[LAB_CORE+7]='frame';
  const original=grid.slice();
  expect(velocityBuilderGarageLayout(grid).tiles).toEqual([
    {kind:'cell',x:0,z:-1.1},{kind:'wheel',x:-1.1,z:0},{kind:'core',x:0,z:0},
    {kind:'hover',x:1.1,z:0},{kind:'frame',x:0,z:1.1},
  ]);
  expect(grid).toEqual(original);
});

it('fits wide layouts and ignores excess non-board entries',()=>{
  const edge=newBuild();
  edge[0]='frame';
  edge[48]='frame';
  edge.push('wheel');
  const assembled=velocityBuilderGarageLayout(edge);
  expect(assembled.tiles).toHaveLength(3);
  expect(assembled.radius).toBeGreaterThan(velocityBuilderGarageLayout(newBuild()).radius);
});
