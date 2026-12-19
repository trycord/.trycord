import { DataTexture, EquirectangularReflectionMapping, LinearFilter, LinearSRGBColorSpace, RGBAFormat, UnsignedByteType } from 'three';

/** Small analytic lighting probe. It lights only character materials, never
 * the arena background or its depth buffer. No additional content download. */
export function createRelayOperativeProbe(){
  const width=96,height=48;
  const pixels=new Uint8Array(width*height*4);
  const lobes=[
    {x:-.54,y:.60,z:.59,power:74,rgb:[.86,.78,.66]},
    {x:.74,y:.31,z:-.59,power:110,rgb:[.35,.61,.90]},
    {x:.1,y:.88,z:.46,power:20,rgb:[.37,.41,.45]},
  ];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const theta=(x+.5)/width*Math.PI*2-Math.PI, phi=(y+.5)/height*Math.PI-Math.PI/2;
    const px=Math.cos(theta)*Math.cos(phi),py=Math.sin(phi),pz=Math.sin(theta)*Math.cos(phi);
    const overhead=Math.max(0,py), channels=[.020+overhead*.096,.027+overhead*.111,.039+overhead*.130];
    for(const lobe of lobes){
      const a=Math.max(0,px*lobe.x+py*lobe.y+pz*lobe.z)**lobe.power;
      for(let i=0;i<3;i++)channels[i]!+=lobe.rgb[i]!*a;
    }
    const index=(y*width+x)*4;
    for(let i=0;i<3;i++)pixels[index+i]=Math.min(255,Math.round(channels[i]!*255));
    pixels[index+3]=255;
  }
  const probe=new DataTexture(pixels,width,height,RGBAFormat,UnsignedByteType);
  probe.mapping=EquirectangularReflectionMapping;
  probe.colorSpace=LinearSRGBColorSpace;
  probe.minFilter=probe.magFilter=LinearFilter;
  probe.needsUpdate=true;
  return probe;
}
