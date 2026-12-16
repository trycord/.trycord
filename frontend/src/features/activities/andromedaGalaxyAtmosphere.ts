import type { GalaxyShape } from '../../../../backend/src/services/activities/andromeda/galaxy.mjs';

// Non-interactive dust and very distant stars. This never accepts the
// authoritative system list, so it cannot disclose undiscovered star positions.
export function makeAndromedaGalaxyAtmosphere(shape:GalaxyShape, extent:number, seed:string, detail=2400){
  if(!Number.isFinite(extent)||extent<=0||extent>100000)throw new RangeError('Atmosphere extent is out of bounds.');
  if(!Number.isInteger(detail)||detail<0||detail>4800)throw new RangeError('Atmosphere detail is out of bounds.');
  const positions=new Float32Array(detail*3),colors=new Float32Array(detail*3);
  let hash=0x811c9dc5;
  for(const char of 'andromeda:galaxy-dust:1:'+shape+':'+seed.slice(0,128)){
    hash=Math.imul(hash^char.charCodeAt(0),0x01000193);
  }
  const random=()=>{
    hash=(Math.imul(hash,1664525)+1013904223)|0;
    return (hash>>>0)/4294967296;
  };
  const spread=()=>random()+random()+random()-1.5;
  const phase=random()*Math.PI*2;
  for(let i=0;i<detail;i++){
    const draw=random(), outside=draw<.11;
    let r=.08+.84*Math.sqrt(random()),angle=random()*Math.PI*2,y=spread()*.09;
    let x:number,z:number;
    if(outside){
      r=.58+random()*.51;y*=3.7;
      x=Math.cos(angle)*r; z=Math.sin(angle)*r;
    }else if(shape==='ring'){
      r=.68+spread()*.19;
      x=Math.cos(angle)*r;z=Math.sin(angle)*r;
    }else if(shape==='clusters'){
      const cluster=Math.floor(random()*4)*Math.PI/2+phase;
      x=Math.cos(cluster)*.59+spread()*.44;
      z=Math.sin(cluster)*.59+spread()*.44;y*=1.6;
    }else if(shape==='irregular'){
      if(draw>.76){x=.49+spread()*.34;z=.20+spread()*.34;}
      else{x=-.23+spread()*.71;z=-.18+spread()*.38;}
      y*=1.55;
    }else if(shape==='elliptical'){
      r=Math.pow(r,1.3);
      x=Math.cos(angle)*r;z=Math.sin(angle)*r*.59;y*=1.3;
    }else if(shape==='barred-spiral'&&draw<.31){
      x=spread()*.49;z=spread()*.145;
    }else{
      const arms=shape==='barred-spiral'?2:4;
      const arm=Math.floor(random()*arms)*Math.PI*2/arms;
      angle=arm+r*4.2+spread()*(.61-r*.21);
      x=Math.cos(angle)*r;z=Math.sin(angle)*r;
    }
    const a=3*i;
    const spreadAlongSpine=.10+.90*Math.max(.2,r);
    positions[a]=(x*Math.cos(phase)-z*Math.sin(phase))*extent;
    positions[a+1]=y*spreadAlongSpine*extent;
    positions[a+2]=(x*Math.sin(phase)+z*Math.cos(phase))*extent;
    const intensity=(.16+.84*Math.pow(random(),2.3))*(outside?.48:1);
    const warm=draw>.77||r<.28;
    colors[a]=intensity*(warm?.45:.11);
    colors[a+1]=intensity*(warm?.26:.27);
    colors[a+2]=intensity*(warm?.20:.56);
  }
  return {positions,colors};
}
