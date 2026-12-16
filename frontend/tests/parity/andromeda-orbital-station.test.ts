import { expect, it, vi } from 'vitest';
import { Box3, Vector3 } from 'three';
import { makeAndromedaOrbitalStation } from '../../src/features/activities/andromedaOrbitalStation';
import { createAndromedaStellarScene, miningStationPosition, MINING_STATION_VISUAL_ID } from '../../src/features/activities/andromedaStellarScene';

it('places the orbital station predictably above a generated mining belt',()=>{
  const belt=createAndromedaStellarScene(4,'Meridian').belts[0]!;
  const at=miningStationPosition(belt);
  expect(miningStationPosition(belt)).toEqual(at);
  expect(Math.hypot(at.x,at.z)).toBeCloseTo((belt.inner+belt.outer)/2);
  expect(at.y).toBeGreaterThan(1.5);
});

it('provides pickable mining geometry and disposes its buffers and materials',()=>{
  const station=makeAndromedaOrbitalStation(true);
  expect(station.targets.length).toBeGreaterThan(12);
  const size=new Box3().setFromObject(station.mesh).getSize(new Vector3());
  expect(size.x).toBeGreaterThan(3);
  expect(station.targets.every(t=>t.userData.id===MINING_STATION_VISUAL_ID)).toBe(true);
  const geo=vi.spyOn(station.targets[0]!.geometry,'dispose');
  const material=vi.spyOn(station.targets[0]!.material as import('three').Material,'dispose');
  station.dispose();
  expect(geo).toHaveBeenCalledTimes(1);
  expect(material).toHaveBeenCalledTimes(1);
});
