import { expect,it } from 'vitest';
import { relayMap } from '../../src/features/activities/relayMaps';
import { projectRelayCamera } from '../../src/features/activities/relayPrediction';

it('predicts a bounded normalized camera move without crossing authoritative wall margins',()=>{
  const map=relayMap('ember-yard');
  expect(projectRelayCamera(map,54,216,1,0,50).x).toBeCloseTo(72.92);
  expect(projectRelayCamera(map,188,100,1,0,.1)).toEqual({x:188,y:100});
  expect(projectRelayCamera(map,12,216,-1,0,.1)).toEqual({x:12,y:216});
  const diagonal=projectRelayCamera(map,54,216,1,1,.1);
  expect(Math.hypot(diagonal.x-54,diagonal.y-216)).toBeCloseTo(17.2);
});
