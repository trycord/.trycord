import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide,
  DynamicDrawUsage, Mesh, ShaderMaterial, type Object3D } from 'three';
import { createAetherFluxRibbonPath,type AetherFluxRibbonOptions,type AetherFluxRibbonPoint } from './clientFluxRibbonCore';
import type { AetherParticleVector } from './clientParticleCore';

const vertexShader=`
attribute vec3 rTangent;
attribute vec3 rStyle;
varying vec2 vStyle;
void main(){
  vec4 v=modelViewMatrix*vec4(position,1.0);
  vec3 t=mat3(modelViewMatrix)*rTangent;
  // Remove apparent perspective motion into/out of the viewer, then expand
  // the strip in that camera plane. Geometry retains its world-unit width.
  vec2 slope=t.xy-v.xy*t.z/min(-.002,v.z);
  float len=length(slope);
  vec2 axis=len>.0001?vec2(slope.y,-slope.x)/len:vec2(1.0,0.0);
  gl_Position=projectionMatrix*(v+vec4(axis*rStyle.x*rStyle.y,0.0,0.0));
  vStyle=rStyle.yz;
}
`;
const fragmentShader=`
uniform vec3 tint;
varying vec2 vStyle;
void main(){
  float x=abs(vStyle.x);
  float edge=1.0-smoothstep(.57,1.0,x);
  float hot=exp2(-24.0*x*x);
  float rail=exp2(-3.2*x*x)*edge;
  float opacity=vStyle.y*(.72*hot+.28*rail);
  if(opacity<.006)discard;
  gl_FragColor=vec4(mix(tint,vec3(1.0),hot*.6),opacity);
  #include <colorspace_fragment>
}
`;

const dynamic=(data:Float32Array|Uint16Array,size:number)=>new BufferAttribute(data,size).setUsage(DynamicDrawUsage);
function upload(attribute:BufferAttribute,count:number){
  attribute.clearUpdateRanges();attribute.addUpdateRange(0,count);attribute.needsUpdate=true;
}

/** One camera-facing, additive WebGL mesh per ribbon; no new scene renderer. */
export function mountAetherFluxRibbon(scene:Object3D,options:AetherFluxRibbonOptions={}){
  const trail=createAetherFluxRibbonPath(options),size=trail.capacity;
  const geometry=new BufferGeometry();
  const meshPositions=dynamic(new Float32Array(size*6),3);
  const tangent=dynamic(new Float32Array(size*6),3);
  const style=dynamic(new Float32Array(size*6),3);
  const tris=dynamic(new Uint16Array((size-1)*6),1);
  geometry.setAttribute('position',meshPositions);
  geometry.setAttribute('rTangent',tangent);geometry.setAttribute('rStyle',style);geometry.setIndex(tris);
  geometry.setDrawRange(0,0);
  const tint=new Color(Number.isFinite(options.color)?options.color!:0x50cfff);
  const material=new ShaderMaterial({vertexShader,fragmentShader,uniforms:{tint:{value:tint}},
    transparent:true,depthWrite:false,depthTest:true,toneMapped:false,side:DoubleSide,forceSinglePass:true,
    blending:AdditiveBlending});
  const mesh=new Mesh(geometry,material);
  mesh.name='Aether Flux ribbon';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=5;
  scene.add(mesh);
  const points=new Float64Array(size*6);
  let written=0,dirty=false,disposed=false;
  const append=(p:AetherFluxRibbonPoint)=>{
    const i=written++*6;
    points[i]=p.x;points[i+1]=p.y;points[i+2]=p.z;
    points[i+3]=p.section;points[i+4]=p.width;points[i+5]=p.opacity;
  };
  const cell=(n:number)=>n*6;
  function refresh(){
    written=0;trail.visit(append);
    let used=0;
    for(let n=0;n<written;n++){
      const i=cell(n),section=points[i+3]!;
      const joined=n>0&&points[i-3]===section,next=n+1<written&&points[i+9]===section;
      const back=joined?i-6:i,front=next?i+6:i;
      const dx=points[front]!-points[back]!,dy=points[front+1]!-points[back+1]!,dz=points[front+2]!-points[back+2]!;
      const inv=1/(Math.hypot(dx,dy,dz)||1);
      const x=points[i]!,y=points[i+1]!,z=points[i+2]!,width=points[i+4]!*.5,alpha=points[i+5]!;
      const a=n*2,b=a+1;
      meshPositions.setXYZ(a,x,y,z);meshPositions.setXYZ(b,x,y,z);
      tangent.setXYZ(a,dx*inv,dy*inv,dz*inv);tangent.setXYZ(b,dx*inv,dy*inv,dz*inv);
      style.setXYZ(a,width,-1,alpha);style.setXYZ(b,width,1,alpha);
      if(joined){
        tris.setX(used++,a-2);tris.setX(used++,a-1);tris.setX(used++,a);
        tris.setX(used++,a);tris.setX(used++,a-1);tris.setX(used++,b);
      }
    }
    geometry.setDrawRange(0,used);
    mesh.visible=used>0;
    dirty=false;
    if(!used)return;
    for(const attr of [meshPositions,tangent,style])upload(attr,written*6);
    upload(tris,used);
  }
  return {
    get count(){return trail.count;},
    sample(position:AetherParticleVector){
      if(disposed)return false;
      const accepted=trail.sample(position);
      if(accepted)dirty=true;
      return accepted;
    },
    advance(dtSeconds:number){
      if(disposed||(!dirty&&!trail.count))return;
      trail.advance(dtSeconds);refresh();
    },
    breakTrail(){if(!disposed)trail.breakTrail();},
    clear(){if(!disposed){trail.clear();refresh();}},
    dispose(){
      if(disposed)return;
      disposed=true;trail.clear();mesh.removeFromParent();geometry.dispose();material.dispose();
    },
  };
}
