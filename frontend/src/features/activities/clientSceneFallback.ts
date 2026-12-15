import type { Face, Vec } from './relayModels';

export function paintSceneFallback(ctx:CanvasRenderingContext2D,camera:{player:Vec;yaw:number;pitch:number},scene:readonly Face[],actors:readonly Face[],w:number,h:number){
  const c=Math.cos(camera.yaw),s=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch),near=.145;
  const toCamera=(p:Vec)=>{
    const x=p.x-camera.player.x,y=p.y-camera.player.y,z=p.z-camera.player.z;
    const f=x*s+z*c;
    return {x:x*c-z*s,y:y*cp-f*sp,z:f*cp+y*sp};
  };
  const focal=w*.66,mid=h*.46;
  const faces:{points:Vec[];color:string;depth:number}[]=[];
  for(const face of [...scene,...actors]){
    const points=face.points.map(toCamera),out:Vec[]=[];
    for(let i=0;i<points.length;i++){
      const a=points[i]!,b=points[(i+1)%points.length]!;
      if(a.z>=near)out.push(a);
      if((a.z>=near)!==(b.z>=near)){
        const t=(near-a.z)/(b.z-a.z);
        out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:near});
      }
    }
    if(out.length>=3)faces.push({points:out,color:face.color,depth:out.reduce((sum,p)=>sum+p.z,0)/out.length});
  }
  faces.sort((a,b)=>b.depth-a.depth);
  for(const face of faces){
    ctx.beginPath();
    face.points.forEach((p,i)=>{
      const x=w/2+p.x/p.z*focal,y=mid-p.y/p.z*focal;
      if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
    });
    ctx.closePath();ctx.fillStyle=face.color;ctx.fill();
  }
}
