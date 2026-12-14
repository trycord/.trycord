import { expect, it } from 'vitest';
import { drawRelayWeaponPreview } from '../../src/features/activities/relayWeaponPreviewRenderer';

function frame(yaw:number,pitch:number,frost=false){
  let vertices:number[][]=[];
  const coords:{color:string;vertices:number[][]}[]=[];
  const ctx={
    fillStyle:'',strokeStyle:'',lineWidth:1,
    createRadialGradient:()=>({addColorStop(){}}),fillRect(){},ellipse(){},stroke(){},closePath(){},
    beginPath(){vertices=[];},moveTo(x:number,y:number){vertices.push([x,y]);},lineTo(x:number,y:number){vertices.push([x,y]);},
    fill(){coords.push({color:typeof ctx.fillStyle==='string'?ctx.fillStyle:'gradient',vertices});},
  };
  drawRelayWeaponPreview(ctx as unknown as CanvasRenderingContext2D,'carbine',480,200,{yaw,pitch},frost);
  return coords;
}

it('draws a finite perspective projection and shows a different silhouette when turned',()=>{
  const front=frame(.3,.15),back=frame(2.4,-.17);
  expect(front.length).toBeGreaterThan(35);
  expect(front).not.toEqual(back);
  expect(front.flatMap(face=>face.vertices).flat().every(Number.isFinite)).toBe(true);
  expect(frame(.3,.15)).toEqual(front);
  expect(frame(.3,.15,true)).not.toEqual(front);
});
