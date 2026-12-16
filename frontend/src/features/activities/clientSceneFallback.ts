import type { SceneCamera, SceneFillLight, SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';

export function paintSceneFallback(ctx:CanvasRenderingContext2D,camera:SceneCamera,scene:readonly Face[],actors:readonly Face[],w:number,h:number,light?:SceneFillLight){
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
    if(out.length>=3)faces.push({points:out,color:light&&!face.emissive?illuminated(face,light):face.color,depth:out.reduce((sum,p)=>sum+p.z,0)/out.length});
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

// The software fallback evaluates at the face centre rather than per pixel.
function illuminated(face:Face,light:SceneFillLight){
  let x=0,y=0,z=0;
  for(const p of face.points){x+=p.x;y+=p.y;z+=p.z;}
  const n=face.points.length;
  const dx=x/n-light.position.x,dy=y/n-light.position.y,dz=z/n-light.position.z;
  const f=Math.max(0,1-(dx*dx+dy*dy+dz*dz)/(light.radius*light.radius));
  if(f===0)return face.color;
  const value=Number.parseInt(face.color.slice(1),16);
  const channel=(base:number,glow:number)=>Math.min(255,Math.round(base+glow*255*f*f*light.strength));
  const lit=(channel(value>>16&255,light.color[0])<<16) | (channel(value>>8&255,light.color[1])<<8) | channel(value&255,light.color[2]);
  return '#'+lit.toString(16).padStart(6,'0');
}
