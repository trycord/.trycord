import { expect,it } from 'vitest';
import { bridgeActors, bridgeVesselPlacement, bridgeScene, defaultBridgeCamera, focusBridgeStation, nearbyBridgeStation, stationPositions,walkBridge } from '../../src/features/activities/bridgeGeometry';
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


it('swaps actual exterior ship triangles without changing placement or lit cockpit controls',()=>{
  const initial=bridgeMission();
  for(const phase of ['outbound','return'] as const){
    const ship={...initial,phase,leg:.72};
    const placement=bridgeVesselPlacement(ship);
    const variants=([0,1,2] as const).map(detail=>bridgeActors(ship,defaults,detail));
    const triangles=(faces:typeof variants[number])=>faces.reduce((n,f)=>n+Math.max(0,f.points.length-2),0);
    expect(triangles(variants[0]!)).toBeLessThan(triangles(variants[1]!));
    expect(triangles(variants[1]!)).toBeLessThan(triangles(variants[2]!));
    for(const variant of variants){
      expect(Math.abs(variant[0]!.points[0]!.z-placement.at.z)).toBeLessThan(2);
      expect(variant.filter(face=>face.emissive)).toEqual(variants[0]!.filter(face=>face.emissive));
    }
  }
});
