import {
  AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial,
  type Object3D,
} from 'three';
import {
  createAetherParticlePool, type AetherParticle, type AetherParticleBurst, type AetherParticleOptions,
} from './clientParticleCore';

const vertex=`
attribute vec3 pOffset;
attribute vec3 pVelocity;
attribute vec4 pColorOpacity;
attribute vec3 pShape;
varying vec2 vUV;
varying vec4 vColor;
varying vec2 vParams;
void main(){
  vec4 center=modelViewMatrix*vec4(pOffset,1.0);
  vec2 motion=(modelViewMatrix*vec4(pVelocity,0.0)).xy;
  float motionLen=length(motion);
  vec2 axis=motionLen>.002?motion/motionLen:vec2(0.0,1.0);
  vec2 side=vec2(axis.y,-axis.x);
  float elongate=pShape.y<.5?1.0+min(3.2,motionLen*.39):pShape.y>2.5?1.4+min(2.0,motionLen*.36):1.0;
  vec2 offset=(side*position.x+axis*position.y*elongate)*pShape.x;
  gl_Position=projectionMatrix*(center+vec4(offset,0.0,0.0));
  vUV=position.xy;vColor=pColorOpacity;vParams=pShape.yz;
}
`;
const fragment=`
varying vec2 vUV;
varying vec4 vColor;
varying vec2 vParams;
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  vec4 n=sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),
    dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1),vec2(127.1,311.7))))*43758.5453;
  n=fract(n);
  return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
}
void main(){
  float radius=length(vUV);
  if(radius>1.0)discard;
  float edge=1.0-smoothstep(.13,1.0,radius);
  float soft=exp2(-7.3*radius*radius)*edge;
  float alpha;vec3 color=vColor.rgb;
  if(vParams.x<.5){
    float hot=exp2(-23.0*(vUV.x*vUV.x)-6.5*vUV.y*vUV.y);
    color=mix(color,vec3(1.0,.94,.80),hot*.85);alpha=(hot*.74+soft*.28)*edge;
  }else if(vParams.x<1.5){
    alpha=soft*.90; color=mix(color,vec3(1.0),exp2(-22.0*radius*radius)*.63);
  }else if(vParams.x<2.5){
    float cloud=noise(vUV*5.7+vParams.y*72.0)*.62+noise(vUV*10.0-vParams.y*61.0)*.38;
    alpha=edge*smoothstep(.15,.83,cloud)*.43;
    color*=.57+cloud*.47;
  }else{
    float streak=exp2(-22.0*(vUV.x*vUV.x)-3.4*vUV.y*vUV.y);
    color=mix(color,vec3(1.0),streak*.56);alpha=streak*edge*.89;
  }
  alpha*=vColor.a;
  if(alpha<.008)discard;
  gl_FragColor=vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const indices={spark:0,glow:1,smoke:2,trail:3} as const;

function batch(capacity:number,softSmoke:boolean){
  const geometry=new InstancedBufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3));
  geometry.setIndex([0,1,2,0,2,3]);
  const attribute=(name:string,width:number)=>{
    const a=new InstancedBufferAttribute(new Float32Array(capacity*width),width).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name,a);return a;
  };
  const offsets=attribute('pOffset',3),velocities=attribute('pVelocity',3);
  const colors=attribute('pColorOpacity',4),shapes=attribute('pShape',3);
  const color=new Color();
  const material=new ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,transparent:true,depthTest:true,depthWrite:false,
    blending:softSmoke?NormalBlending:AdditiveBlending,toneMapped:softSmoke,
  });
  const mesh=new Mesh(geometry,material);
  mesh.name=softSmoke?'Aether particles · diffuse':'Aether particles · light';
  mesh.renderOrder=softSmoke?5:6;
  mesh.frustumCulled=false;mesh.visible=false;
  let written=0;
  geometry.instanceCount=0;
  return {mesh,reset(){written=0;},write(p:AetherParticle){
    const i=written++;
    offsets.setXYZ(i,p.x,p.y,p.z);velocities.setXYZ(i,p.vx,p.vy,p.vz);
    color.setHex(p.color);colors.setXYZW(i,color.r,color.g,color.b,p.alpha);
    shapes.setXYZ(i,p.size,indices[p.kind],p.phase);
  },flush(){
    geometry.instanceCount=written;mesh.visible=written>0;
    if(!written)return;
    for(const a of [offsets,velocities,colors,shapes]){
      a.clearUpdateRanges();a.addUpdateRange(0,written*a.itemSize);a.needsUpdate=true;
    }
  },dispose(){geometry.dispose();material.dispose();}};
}

/** Client-only WebGL renderer; glow is local/additive and does not require bloom. */
export function mountAetherParticles(scene:Object3D,options:AetherParticleOptions={}){
  const pool=createAetherParticlePool(options);
  const effects=new Group();effects.name='Aether Particle System';
  const light=batch(pool.capacity,false),smoke=batch(pool.capacity,true);
  effects.add(smoke.mesh,light.mesh);scene.add(effects);
  let disposed=false,dirty=false;
  const write=(p:AetherParticle)=>(p.kind==='smoke'?smoke:light).write(p);
  function refresh(){
    light.reset();smoke.reset();pool.visit(write);light.flush();smoke.flush();dirty=false;
  }
  return {
    get count(){return pool.count;},
    burst(spec:AetherParticleBurst){
      if(disposed)return 0;
      const count=pool.burst(spec);
      if(count)dirty=true;
      return count;
    },
    advance(dtSeconds:number){
      if(disposed||(!dirty&&!pool.count))return;
      pool.advance(dtSeconds);refresh();
    },
    clear(){
      if(disposed)return;
      pool.clear();refresh();
    },
    dispose(){
      if(disposed)return;
      disposed=true;pool.clear();effects.removeFromParent();light.dispose();smoke.dispose();
    },
  };
}
