import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import {
  createScraplineStructuralMeshes,scraplineStructuralPieces,
} from '../../src/features/activities/scraplineStructuralMeshes';
import { workshopLayout } from '../../src/features/activities/scraplineWorkshopScene';

describe('Scrapline satin construction shapes',()=>{
  it('fits every rotated half-cell shape into a .5 meter footprint',()=>{
    const meshes=createScraplineStructuralMeshes();
    for(const kind of ['cube','wedge','corner','armor'] as const){
      const layers=scraplineStructuralPieces[kind];
      expect(layers.some(layer=>layer.finish==='accent')).toBe(true);
      for(const layer of layers){
        const mesh=meshes[layer.shape];
        mesh.computeBoundingBox();
        for(const corner of [mesh.boundingBox!.min.clone(),mesh.boundingBox!.max.clone()]){
          corner.multiply(new Vector3(...layer.size)).add(new Vector3(...layer.at)).multiplyScalar(.5);
          expect(corner.toArray().every(value=>Math.abs(value)<.25)).toBe(true);
        }
      }
      for(let rotation=0;rotation<24;rotation++)expect(workshopLayout([{kind,rotation,paint:1,x:0,y:0,z:0}])).toHaveLength(1);
    }
    for(const mesh of Object.values(meshes))mesh.dispose();
  });

  it('has a single broad sloped plane and a physically clipped corner silhouette',()=>{
    const meshes=createScraplineStructuralMeshes();
    const normals=meshes.wedge.attributes.normal!;
    let broadSlope=0;
    for(let i=0;i<normals.count;i++){
      const n=new Vector3().fromBufferAttribute(normals,i);
      if(n.y>.88&&n.y<.92&&Math.abs(n.z)>.40&&Math.abs(n.z)<.47)broadSlope++;
    }
    expect(broadSlope).toBeGreaterThanOrEqual(6);
    const points=meshes.corner.attributes.position!;
    for(let i=0;i<points.count;i++)expect(points.getX(i)-points.getZ(i)).toBeLessThan(.05);
    for(const mesh of Object.values(meshes))mesh.dispose();
  });
});
