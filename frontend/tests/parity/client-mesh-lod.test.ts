import { expect,it } from 'vitest';
import { createMeshLod } from '../../src/features/activities/clientMeshLod';

it('caps triangle tiers by quality even directly beside the subject',()=>{
  const lod=createMeshLod({near:25,mid:36,hysteresis:1.75});
  expect(lod.select(1,'ultra')).toBe(2);
  expect(lod.select(1,'medium')).toBe(1);
  expect(lod.select(1,'adaptive')).toBe(1);
  expect(lod.select(1,'potato')).toBe(0);
  expect(lod.select(1,'high')).toBe(2);
});

it('does not thrash around thresholds, but reacts to distance jumps and new objects',()=>{
  const lod=createMeshLod({near:25,mid:36,hysteresis:1.75});
  expect(lod.select(26,'high')).toBe(1);
  expect(lod.select(24,'high')).toBe(1);
  expect(lod.select(23,'high')).toBe(2);
  expect(lod.select(26,'high')).toBe(2);
  expect(lod.select(27,'high')).toBe(1);
  expect(lod.select(38,'high')).toBe(0);
  expect(lod.select(35,'high')).toBe(0);
  expect(lod.select(34,'high')).toBe(1);
  expect(lod.select(100,'high')).toBe(0);
  expect(lod.select(5,'high')).toBe(2);
  expect(lod.select(NaN,'high')).toBe(0);
  lod.reset();
  expect(lod.select(24,'high')).toBe(2);
});
