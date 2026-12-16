import { expect, it } from 'vitest';
import { relayDetailedOperatives } from '../../src/features/activities/relayOperativeDetail';

it('caps nearby detailed androids by preset without removing targets',()=>{
  const visible=[{index:4,distanceSquared:36},{index:1,distanceSquared:4},
    {index:3,distanceSquared:4},{index:0,distanceSquared:21}];
  expect([...relayDetailedOperatives(visible,0)]).toEqual([]);
  expect([...relayDetailedOperatives(visible,1)]).toEqual([]);
  expect([...relayDetailedOperatives(visible,2)]).toEqual([1]);
  expect([...relayDetailedOperatives(visible,3)]).toEqual([1,3]);
  expect([...relayDetailedOperatives(visible,4)]).toEqual([1,3,0]);
  expect([...relayDetailedOperatives(visible,4,true)]).toEqual([1]);
  expect(visible.map(t=>t.index)).toEqual([4,1,3,0]);
});
