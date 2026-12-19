import { describe, expect, it } from 'vitest';
import { Scene } from 'three';
import { aetherKeyShadowEdge, mountAetherKeyLight } from '../../src/features/activities/clientThreeKeyLight';

describe('Aether directional key shadow budget', () => {
  it('quantizes profiles down to the actual adapter texture limit', () => {
    expect(aetherKeyShadowEdge('high', 8192)).toBe(1024);
    expect(aetherKeyShadowEdge('ultra', 1500)).toBe(1024);
    expect(aetherKeyShadowEdge('medium', 400)).toBe(256);
    expect(aetherKeyShadowEdge('medium', 255)).toBe(0);
    expect(aetherKeyShadowEdge('ultra', NaN)).toBe(0);
    expect(aetherKeyShadowEdge('off', 8192)).toBe(0);
  });

  it('maintains unshadowed directional lighting without a backend, then configures static light', () => {
    const scene=new Scene();
    const light=mountAetherKeyLight(scene,{direction:[0,1,1],radius:8,update:'static'},'ultra');
    expect(light.getStatus()).toMatchObject({mode:'unshadowed',reason:'backend'});
    expect(scene.children).toHaveLength(2);
    light.configure(128);
    expect(light.getStatus()).toMatchObject({mode:'unshadowed',reason:'capacity'});
    light.configure(1024);
    expect(light.getStatus()).toMatchObject({mode:'pcf',edge:1024,estimatedTargetBytes:8388608,worldUnitsPerTexel:.015625});
    light.retarget([2,4,8]);
    expect(scene.children[1]?.position.toArray()).toEqual([2,4,8]);
    light.dispose();light.dispose();
    expect(scene.children).toHaveLength(0);
    expect(light.getStatus()).toMatchObject({mode:'unshadowed',reason:'disposed',edge:0});
  });

  it('disallows invalid direction and volume before inserting any scene objects', () => {
    const scene=new Scene();
    expect(()=>mountAetherKeyLight(scene,{direction:[0,0,0]},'high')).toThrow(RangeError);
    expect(()=>mountAetherKeyLight(scene,{direction:[0,1,1],radius:NaN},'high')).toThrow(RangeError);
    expect(()=>mountAetherKeyLight(scene,{direction:[0,1,1],radius:1000},'high')).toThrow(RangeError);
    expect(scene.children).toHaveLength(0);
  });
});
