import { expect,it } from 'vitest';
import { bridgeActors, bridgeScene, defaultBridgeCamera, focusBridgeStation, nearbyBridgeStation, stationPositions,walkBridge } from '../../src/features/activities/bridgeGeometry';
import { bridgeMission, defaults, stations } from '../../src/features/activities/bridgeSimulation';

it('has six distinct physical stations reachable from their focus cameras',()=>{
  expect(new Set(stationPositions.map(s=>s.id))).toEqual(new Set(stations));
  for (const id of stations) expect(nearbyBridgeStation(focusBridgeStation(id))).toBe(id);
  expect(nearbyBridgeStation(defaultBridgeCamera())).toBeUndefined();
  expect(bridgeScene.length).toBeGreaterThan(450);
});

it('can walk and slide around the furniture without walking out of the cabin',()=>{
  const start=defaultBridgeCamera();
  let view=walkBridge(start,1,1,.05);
  expect(view.player.x).toBeGreaterThan(start.player.x);
  expect(view.player.z).toBeGreaterThan(start.player.z);
  for(let i=0;i<180;i++)view=walkBridge(view,0,1,.05);
  expect(view.player.x).toBeLessThanOrEqual(5.33);
  for(let i=0;i<180;i++)view=walkBridge(view,1,0,.05);
  expect(view.player.z).toBeLessThanOrEqual(7.44);
});

it('moves the actual external vessel as the mission advances and dims unpowered console lights',()=>{
  const initial=bridgeMission();
  const first=bridgeActors(initial,defaults);
  const approach=bridgeActors({...initial,phase:'outbound',leg:.7},defaults);
  expect(approach[0]?.points[0]?.z).toBeLessThan(first[0]?.points[0]?.z??0);
  const offline=bridgeActors({...initial,power:{drive:0,shield:0,comms:0,cooling:0}},defaults);
  expect(offline.filter(face=>face.emissive)).toHaveLength(0);
  expect(first.filter(face=>face.emissive).length).toBeGreaterThan(0);
});
