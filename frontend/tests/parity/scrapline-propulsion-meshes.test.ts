import { describe, expect, it } from 'vitest';
import { Object3D } from 'three';
import {
  createScraplinePropulsionMeshes, scraplineThrusterPieces, scraplineWheelPieces,
} from '../../src/features/activities/scraplinePropulsionMeshes';
import { workshopLayout } from '../../src/features/activities/scraplineWorkshopScene';

describe('Scrapline propulsion visual geometry', () => {
  it('keeps bounded meshes inside their mounting cells in every build orientation', () => {
    const meshes=createScraplinePropulsionMeshes();
    const transform=new Object3D();
    for(const piece of [...scraplineWheelPieces,...scraplineThrusterPieces]){
      transform.position.set(...piece.at);transform.scale.set(...piece.size);transform.rotation.set(0,0,piece.roll??0);transform.updateMatrix();
      if(!(piece.shape in meshes))continue;
      const mesh=meshes[piece.shape as keyof typeof meshes];
      mesh.computeBoundingBox();
      const box=mesh.boundingBox!.clone().applyMatrix4(transform.matrix);
      for(const end of [...box.min.toArray(),...box.max.toArray()])expect(Math.abs(end)).toBeLessThan(.5);
    }
    const triangles=Object.values(meshes).reduce((count,mesh)=>count+(mesh.index?.count??mesh.attributes.position!.count)/3,0);
    expect(triangles).toBeLessThan(2600);
    for(const mesh of Object.values(meshes))mesh.dispose();
    for(let rotation=0;rotation<24;rotation++){
      const parts=workshopLayout([
        {x:0,y:0,z:0,kind:'wheel',rotation,paint:0},
        {x:0,y:0,z:1,kind:'thruster',rotation,paint:1},
      ]);
      expect(parts.map(part=>[part.x,part.y,part.z,part.rotation])).toEqual([[0,0,0,rotation],[0,0,1,rotation]]);
    }
  });

  it('retains the physical axle, distinct paint accents, and blue aft exhaust', () => {
    expect(scraplineWheelPieces[0]).toMatchObject({shape:'tire',finish:'rubber',at:[0,-.014,0],spin:[0,-.014,0],roll:Math.PI/2});
    const rimPaint=scraplineWheelPieces.filter(piece=>piece.finish==='accent');
    expect(rimPaint.map(piece=>piece.at[0])).toEqual([-.371,.371]);
    expect(scraplineThrusterPieces.find(piece=>piece.shape==='exhaust')).toMatchObject({finish:'cyan',at:[0,0,-.255]});
    expect(scraplineThrusterPieces.find(piece=>piece.finish==='pearl')?.shape).toBe('shroud');
    expect(scraplineThrusterPieces.find(piece=>piece.finish==='accent')?.shape).toBe('shroud');
  });
});
