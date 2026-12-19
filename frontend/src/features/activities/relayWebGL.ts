import { relayWorldDepthSlope, relayWorldDepthOffset, relayWorldFocal, relayWorldPrincipalY, type RelayMatchOperative } from './relayOperativeProjection';
import type { RelayOperativePass } from './relayGameOperatives';
import type { SceneFillLight } from './clientSceneTypes';
import { relayBoltScreenAnchor } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import { type RelayRendererStats } from './relayRenderDiagnostics';
import { makeRelaySurfaceRelief, packRelayMaterials, relayMaterial, relayMaterialUploadBudget, relayReliefBytes, relayReliefLayers, relayReliefSize, relayTileSize } from './relayMaterials';
import { relayHeldPose, type Tagger, type TaggerMotion } from './relayModels';
import type { SceneCamera, SceneFace as Face, ScenePoint as Vec } from './clientSceneTypes';
import { relayHeldScale, relayViewModelRig } from './relayViewModelRigs';

const vertexSource = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 paint;
layout(location=2) in vec3 normal;
layout(location=3) in vec2 layer;
uniform vec3 eye;
uniform vec4 heading;
uniform vec4 optics;
uniform vec2 roll;
out vec3 ink;
out vec3 surfaceToEye;
out vec3 faceNormal;
flat out vec2 surfaceInfo;
out float depth;
out vec3 world;
void main(){
  vec3 p=position-eye;
  float x=p.x*heading.x-p.z*heading.y;
  float f=p.x*heading.y+p.z*heading.x;
  float y=p.y*heading.z-f*heading.w;
  float z=f*heading.z+p.y*heading.w;
  // Off-axis principal point matches the existing aiming / HUD alignment.
  gl_Position=vec4((x*roll.x+y*roll.y)*optics.x+z*optics.z,
                   (y*roll.x-x*roll.y)*optics.y+z*optics.w,
                   z*${relayWorldDepthSlope}-${relayWorldDepthOffset},z);
  gl_Position.z-=max(layer.x,0.0)*min(0.000022*max(z,0.0),0.00035);
  ink=paint;
  surfaceToEye=-p;
  faceNormal=normal;
  surfaceInfo=layer;
  depth=z;
  world=position;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 ink;
in vec3 surfaceToEye;
in vec3 faceNormal;
flat in vec2 surfaceInfo;
in float depth;
in vec3 world;
uniform vec3 fog;
uniform float trimRange;
uniform float atmosphere;
uniform float materialDetail;
uniform float surfaceSheen;
uniform bool tactile;
uniform mediump sampler2DArray surfaceRelief;
uniform mediump sampler2DArray tiles;
uniform highp usampler2DArray oxideBits;
uniform mediump sampler2DArray oxideCoverage;
float oxideAt(vec2 uv,int layer){
  const float size=${relayTileSize}.0;
  ivec2 pixel=ivec2(floor(fract(uv)*size));
  uint mask=texelFetch(oxideBits,ivec3(pixel.x>>3,pixel.y,layer),0).r;
  float native=((mask>>uint(pixel.x&7))&1u)!=0u?(layer==0?32.0:96.0)/255.0:0.0;
  float footprint=max(length(dFdx(uv)),length(dFdy(uv)))*size;
  float lod=max(0.0,log2(max(.0001,footprint)));
  float coverage=textureLod(oxideCoverage,vec3(uv,float(layer)),max(0.0,lod-1.0)).r;
  return mix(native,coverage,min(lod,1.0));
}
float tileSeal(vec2 uv){
  vec2 edge=min(fract(uv*vec2(4.0,3.0)),1.0-fract(uv*vec2(4.0,3.0)));
  return 1.0-smoothstep(.017,.041,min(edge.x,edge.y));
}
float rubberStud(vec2 uv){
  vec2 q=uv*vec2(14.0,10.0);
  q.x+=.5*mod(floor(q.y),2.0);
  vec2 cell=abs(fract(q)-.5);
  float tread=max(cell.x*.92+cell.y*.52,cell.y);
  return 1.0-smoothstep(.16,.42,tread);
}
float finishHeight(vec2 uv,float sourceId,float material){
  float h=texture(surfaceRelief,vec3(uv,sourceId-1.0)).r;
  if(material==5.0)return .48+h*.25-tileSeal(uv)*.29;
  if(material==6.0)return .28+h*.17+rubberStud(uv)*.41;
  return h;
}
uniform float lighting;
uniform vec4 localFill;
uniform vec3 fillColor;
out vec4 outColor;
void main(){
  float decal=surfaceInfo.x, material=surfaceInfo.y;
  vec3 normal=dot(faceNormal,faceNormal)>0.0?normalize(faceNormal):faceNormal;
  if(dot(normal,normal)>0.0 && dot(surfaceToEye,normal)<=0.0) discard;
  if(decal>0.0 && depth>trimRange) discard;
  if(decal<0.0){outColor=vec4(ink,1.0);return;}
  float direct=max(0.0,dot(normal,vec3(-0.40,0.79,-0.46)));
  vec3 shaded=ink*(1.0-lighting*0.16+direct*lighting*0.29);
  if(material>0.0 && materialDetail>0.0){
    vec3 n=abs(normal);
    bool top=n.y>=max(n.x,n.z);
    bool side=!top && n.x>n.z;
    vec2 plane=top?world.xz:(side?world.zy:world.xy);
    // New finishes reuse the native shade substrate without adding redundant
    // albedo layers. Detailed relief and finish response distinguish them.
    float sourceId=material==5.0?4.0:material==6.0?3.0:material==7.0?1.0:material;
    float spacing=material==3.0?1.8:material==4.0?2.45:material==5.0?2.7:material==6.0?1.45:3.1;
    vec2 sampleUV=plane/spacing;
    vec2 pat=vec2(texture(tiles,vec3(sampleUV,sourceId-1.0)).r,
      (material<2.5||material==7.0)?oxideAt(sampleUV,int(sourceId)-1):0.0);
    float amount=materialDetail*mix(1.0,0.52,smoothstep(9.0,27.0,depth));
    shaded*=1.0+(pat.r-0.502)*amount*(material==5.0?.43:material==6.0?.32:material==7.0?.79:1.35);
    shaded+=vec3(.11,.012,-.032)*pat.g*amount;
    if(tactile && decal==0.0){
      vec3 tangent=side?vec3(0,0,1):vec3(1,0,0);
      vec3 bitangent=top?vec3(0,0,1):vec3(0,1,0);
      vec2 uv=sampleUV;
      const float stepTex=${1/64};
      float fine=1.0-smoothstep(9.0,35.0,depth);
      if(material==4.0)uv.x*=1.7;
      float left=finishHeight(uv-vec2(stepTex,0),sourceId,material);
      float right=finishHeight(uv+vec2(stepTex,0),sourceId,material);
      float down=finishHeight(uv-vec2(0,stepTex),sourceId,material);
      float up=finishHeight(uv+vec2(0,stepTex),sourceId,material);
      float center=finishHeight(uv,sourceId,material);
      float cavity=max(0.0,(left+right+down+up)*.25-center);
      float grout=material==5.0?tileSeal(uv):0.0;
      float relief=(material==3.0?1.22:material==2.0?.9:material==5.0?.48:material==6.0?.52:material==7.0?.43:.71)*fine;
      shaded*=1.0-grout*.36- min(.17,cavity*.55)*fine;
      if(material==6.0)shaded*=.85+rubberStud(uv)*.26;
      vec3 micro=normalize(normal-relief*((right-left)*tangent+(up-down)*bitangent));
      vec3 L=normalize(vec3(-.44,.78,-.46)), V=normalize(surfaceToEye), H=normalize(L+V);
      float ndl=max(0.0,dot(micro,L)), ndv=max(.001,dot(micro,V)), ndh=max(0.0,dot(micro,H));
      float reliefLight=(ndl-max(0.0,dot(normal,L)))*.44;
      shaded*=1.0+reliefLight;
      // Surface-specific roughness and normal response: non-metals use a
      // dielectric F0; brushed alloy uses tinted metal response. All are
      // restrained so directional glints cannot hide a player silhouette.
      float rough=material==1.0?.83:material==2.0?.50:material==3.0?.60:material==4.0?.32:
        material==5.0?.36:material==6.0?.88:.26;
      float metal=material==2.0?.26:material==3.0?.42:material==4.0?.66:0.0;
      rough=clamp(rough+(pat.r-.5)*.24+pat.g*.32+grout*.32,.18,.96);
      float a2=rough*rough*rough*rough;
      float denom=ndh*ndh*(a2-1.0)+1.0;
      float distribution=a2/(3.14159265*denom*denom);
      if(material==4.0){
        vec3 brush=normalize(tangent-micro*dot(tangent,micro));
        vec3 crossBrush=cross(micro,brush);
        float ax=rough*rough*.64,ay=rough*rough*1.58;
        float hx=dot(H,brush)/ax,hy=dot(H,crossBrush)/ay;
        float aniso=hx*hx+hy*hy+ndh*ndh;
        distribution=1.0/(3.14159265*ax*ay*aniso*aniso);
      }
      float k=(rough+1.0)*(rough+1.0)*.125;
      float visibility=(ndl/(ndl*(1.0-k)+k))*(ndv/(ndv*(1.0-k)+k));
      vec3 f0=mix(vec3(.045),pow(max(shaded,vec3(.001)),vec3(2.2)),metal);
      vec3 fresnel=f0+(vec3(1)-f0)*pow(1.0-clamp(dot(H,V),0.0,1.0),5.0);
      vec3 highlight=distribution*visibility*fresnel/max(.045,4.0*ndl*ndv);
      // A low-frequency analytic reflected sky is not a scene reflection.
      // It supplies a stable glancing clearcoat rather than pixel shimmer.
      vec3 reflected=reflect(-V,micro);
      float sky=clamp(reflected.y*.55+.25,0.0,1.0);
      float coat=material==7.0?.29:material==5.0?.109:material==4.0?.082:.034;
      shaded+=min(vec3(.21),highlight*ndl*.48)*fine;
      shaded=mix(shaded,shaded*(material==7.0?.85:1.0)+vec3(.58,.68,.77)*sky*coat*pow(1.0-ndv,2.4),fine);
      if(material==6.0)shaded*=.87;
    }else if(surfaceSheen>0.0 && decal==0.0 && direct>0.0){
      vec3 halfVector=normalize(normalize(surfaceToEye)+vec3(-0.40,0.79,-0.46));
      float cosine=max(0.0,dot(normal,halfVector));
      float hardness=material==4.0?20.0:material==2.0?12.0:6.0;
      float strength=material==4.0?.22:material==2.0?.14:material==3.0?.027:.04;
      float wear=mix(.72,1.0,pat.r)*(1.0-pat.g*.75);
      float nearFade=1.0-smoothstep(7.0,25.0,depth);
      shaded+=vec3(1.0,.97,.92)*pow(cosine,hardness)*strength*wear*nearFade*surfaceSheen;
    }
  }
  if(localFill.w>0.0){
    vec3 offset=world-localFill.xyz;
    float f=max(0.0,1.0-dot(offset,offset)*localFill.w);
    shaded+=fillColor*(f*f);
  }
  float haze=clamp((depth-2.0)*0.024,0.0,0.39)*atmosphere;
  outColor=vec4(mix(shaded,fog,haze),1.0);
}`;

const STRIDE = 11;
const drawRange = [4,7,12,17,90];
const colorCache = new Map<string, readonly [number, number, number]>();
function color(hex:string) {
  const prior=colorCache.get(hex);
  if(prior)return prior;
  const n=Number.parseInt(hex.slice(1),16);
  const rgb=[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255] as const;
  if(colorCache.size>512)colorCache.clear();
  colorCache.set(hex,rgb);
  return rgb;
}
class Mesh {
  data=new Float32Array(4096);
  length=0;
  add(at:Vec,rgb:readonly [number,number,number],normal:Vec|undefined,layer:number,material=0) {
    if(this.length+STRIDE>this.data.length){
      const larger=new Float32Array(this.data.length*2);
      larger.set(this.data);this.data=larger;
    }
    const a=this.data,i=this.length;
    a[i]=at.x;a[i+1]=at.y;a[i+2]=at.z;a[i+3]=rgb[0];a[i+4]=rgb[1];a[i+5]=rgb[2];
    a[i+6]=normal?.x??0;a[i+7]=normal?.y??0;a[i+8]=normal?.z??0;a[i+9]=layer;a[i+10]=material;
    this.length+=STRIDE;
  }
  face(face:Face,layer=0,parentNormal?:Vec,stamp?:CanvasRenderingContext2D) {
    this.faceInPaintOrder(face,layer,parentNormal,stamp,{next:layer+1});
  }
  private faceInPaintOrder(face:Face,layer:number,parentNormal:Vec|undefined,stamp:CanvasRenderingContext2D|undefined,order:{next:number}) {
    const n=face.normal??parentNormal;
    const kind=face.emissive?-1:layer;
    const points=face.points,rgb=color(face.color),a=points[0];
    if(!a)return;
    for(let i=1;i<points.length-1;i++){
      const normals=face.vertexNormals;
      this.add(a,rgb,normals?.[0]??n,kind,face.material);
      this.add(points[i]!,rgb,normals?.[i]??n,kind,face.material);
      this.add(points[i+1]!,rgb,normals?.[i+1]??n,kind,face.material);
    }
    // Respect the painter's order of overlapping decals and lettering. Giving
    // siblings the same bias makes coplanar triangles disagree under motion.
    if(face.mark && stamp && points.length===4){
      this.mark(face.mark,points,n,order.next,stamp);
      order.next+=.25;
    }
    for(const detail of face.details??[]){
      const subLayer=order.next;
      order.next+=.25;
      this.faceInPaintOrder(detail,subLayer,n,stamp,order);
    }
  }
  mark(label:string,points:Vec[],normal:Vec|undefined,layer:number,stamp:CanvasRenderingContext2D){
    const w=88,h=18;
    stamp.clearRect(0,0,w,h);
    stamp.font='bold 11px monospace';stamp.fillStyle='#fff';stamp.textAlign='center';stamp.textBaseline='middle';
    stamp.fillText(label,w/2,h/2,w-9);
    const alpha=stamp.getImageData(0,0,w,h).data;
    const a=points[3]!,b=points[2]!,d=points[0]!,rgb=color('#efe6d6');
    const ink=(x:number,y:number)=>alpha[4*(y*w+x)+3]!>135;
    const at=(x:number,y:number)=>({
      x:a.x+(b.x-a.x)*x/w+(d.x-a.x)*y/h,
      y:a.y+(b.y-a.y)*x/w+(d.y-a.y)*y/h,
      z:a.z+(b.z-a.z)*x/w+(d.z-a.z)*y/h,
    });
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(!ink(x,y))continue;
      let end=x+1;while(end<w&&ink(end,y))end++;
      const A=at(x,y),B=at(end,y),C=at(end,y+1),D=at(x,y+1);
      for(const p of [A,B,C,A,C,D])this.add(p,rgb,normal,layer);
      x=end-1;
    }
  }
  view(){return this.data.subarray(0,this.length);}
}

function compile(gl:WebGL2RenderingContext,type:number,source:string) {
  const shader=gl.createShader(type);
  if(!shader)return null;
  gl.shaderSource(shader,source);
  gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);return null;}
  return shader;
}

type Camera = Omit<SceneCamera, 'pitch'> & { pitch?: number };
type ViewModel = { id:Tagger; frost:boolean; pulse:number; motion?:TaggerMotion; anchoredLens?:boolean };
const rigs=new Map<string,{ mesh:Mesh; emitter:Vec; rig:ReturnType<typeof relayViewModelRig> }>();
function mountedRig(id:Tagger,frost:boolean){
  const key=id+':'+frost;
  const known=rigs.get(key);
  if(known)return known;
  const rig=relayViewModelRig(id,frost),mesh=new Mesh();
  let radius=.001;
  for(const f of rig.mesh)for(const p of f.points)radius=Math.max(radius,Math.hypot(p.x,p.y,p.z));
  const cy=Math.cos(rig.aim.yaw),sy=Math.sin(rig.aim.yaw),cp=Math.cos(rig.aim.pitch),sp=Math.sin(rig.aim.pitch);
  const rotate=(v:Vec)=>{
    const x=(v.x*cy+v.z*sy)/radius,z=(v.z*cy-v.x*sy)/radius,y=v.y/radius;
    return {x,y:y*cp-z*sp,z:3.4+y*sp+z*cp};
  };
  for(const f of rig.mesh){
    const points=f.points.map(rotate),a=points[0]!,b=points[1]!,c=points[2]!;
    if(!a||!b||!c)continue;
    const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    const l=Math.max(.00001,Math.hypot(x,y,z));
    const vertexNormals=f.vertexNormals?.map(v=>{
      const a=v.x*cy+v.z*sy,c=v.z*cy-v.x*sy;
      return {x:a,y:v.y*cp-c*sp,z:v.y*sp+c*cp};
    });
    mesh.face({points,color:f.color,normal:{x:x/l,y:y/l,z:z/l},vertexNormals,material:relayMaterial.alloy});
  }
  const made={rig,mesh,emitter:rotate(rig.emitter)};
  rigs.set(key,made);
  return made;
}
export type HybridRelayActor={actor:RelayMatchOperative;fallback:Face[];equipment:()=>Face[]};
type Renderer={ draw:(view:Camera,scene:Face[],actors:Face[],fog:string,details:number,width:number,height:number,model?:ViewModel,light?:SceneFillLight,hybrid?:readonly HybridRelayActor[],tactile?:boolean)=>false|{ emitter?:{x:number;y:number};operatives?:number; tactile?:boolean }; canvas:HTMLCanvasElement; getDiagnostics:()=>RelayRendererStats; dispose:()=>void };
const surfaces=new WeakMap<HTMLCanvasElement,Renderer|null>();

function create(canvas:HTMLCanvasElement):Renderer|null {
  const surface=canvas.ownerDocument.createElement('canvas');
  const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:true,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false});
  if(!gl)return null;
  const shaderStarted=performance.now();
  const vert=compile(gl,gl.VERTEX_SHADER,vertexSource),frag=compile(gl,gl.FRAGMENT_SHADER,fragmentSource);
  const program=vert&&frag?gl.createProgram():null;
  if(program&&vert&&frag){gl.attachShader(program,vert);gl.attachShader(program,frag);gl.linkProgram(program);}
  if(vert)gl.deleteShader(vert);
  if(frag)gl.deleteShader(frag);
  if(!program||!gl.getProgramParameter(program,gl.LINK_STATUS)){
    if(program)gl.deleteProgram(program);
    return null;
  }
  const shaderSetupMs=performance.now()-shaderStarted;
  let atlasBytes=relayMaterialUploadBudget.mipBytes+relayReliefLayers,reliefReady=false;
  const stat=gl.createBuffer(),dynamic=gl.createBuffer(),heldRig=gl.createBuffer();
  const texture=gl.createTexture(),oxideBitsTexture=gl.createTexture(),oxideCoverageTexture=gl.createTexture(),reliefTexture=gl.createTexture(),vao=gl.createVertexArray();
  if(!stat||!dynamic||!heldRig||!texture||!oxideBitsTexture||!oxideCoverageTexture||!reliefTexture||!vao){
    if(texture)gl.deleteTexture(texture);
    if(oxideBitsTexture)gl.deleteTexture(oxideBitsTexture);
    if(oxideCoverageTexture)gl.deleteTexture(oxideCoverageTexture);
    if(reliefTexture)gl.deleteTexture(reliefTexture);
    if(vao)gl.deleteVertexArray(vao);
    if(stat)gl.deleteBuffer(stat);
    if(dynamic)gl.deleteBuffer(dynamic);
    if(heldRig)gl.deleteBuffer(heldRig);
    gl.deleteProgram(program);
    return null;
  }
  const masks=packRelayMaterials();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,relayTileSize,relayTileSize,relayMaterialUploadBudget.shadeLayers,
    0,gl.RED,gl.UNSIGNED_BYTE,masks.shade);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.NEAREST_MIPMAP_LINEAR);
  // Preserve close pixel edges, but sample more efficiently along oblique
  // floor surfaces to avoid bands of harsh repeating pixels in motion.
  const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
  if(anisotropy){
    gl.texParameterf(gl.TEXTURE_2D_ARRAY,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,oxideBitsTexture);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8UI,relayMaterialUploadBudget.bitsWidth,relayTileSize,
    relayMaterialUploadBudget.oxideLayers,0,gl.RED_INTEGER,gl.UNSIGNED_BYTE,masks.oxideBits);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,oxideCoverageTexture);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,relayMaterialUploadBudget.oxideMipSize,relayMaterialUploadBudget.oxideMipSize,
    relayMaterialUploadBudget.oxideLayers,0,gl.RED,gl.UNSIGNED_BYTE,masks.oxideCoverage);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.NEAREST_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,reliefTexture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,1,1,relayReliefLayers,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array(relayReliefLayers));
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);

  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const surfaceRelief=gl.getUniformLocation(program,'surfaceRelief'),tactileMode=gl.getUniformLocation(program,'tactile');
  const tiles=gl.getUniformLocation(program,'tiles'),oxideBits=gl.getUniformLocation(program,'oxideBits'),
    oxideCoverage=gl.getUniformLocation(program,'oxideCoverage'),localFill=gl.getUniformLocation(program,'localFill'),fillColor=gl.getUniformLocation(program,'fillColor');
  const eye=gl.getUniformLocation(program,'eye'),heading=gl.getUniformLocation(program,'heading'),
    optics=gl.getUniformLocation(program,'optics'),roll=gl.getUniformLocation(program,'roll'),fog=gl.getUniformLocation(program,'fog'),
    trimRange=gl.getUniformLocation(program,'trimRange'),lighting=gl.getUniformLocation(program,'lighting'),
    atmosphere=gl.getUniformLocation(program,'atmosphere'),materialDetail=gl.getUniformLocation(program,'materialDetail'),surfaceSheen=gl.getUniformLocation(program,'surfaceSheen');
  let held:Face[]|null=null,count=0,lost=false,streamBytes=0,arenaDraws=0,arenaVertices=0;
  const dynamicMesh=new Mesh();
  let lastRig:Mesh|undefined;
  let operativePass:RelayOperativePass|undefined, requested=false,disposed=false;
  const lettering=canvas.ownerDocument.createElement('canvas');lettering.width=88;lettering.height=18;
  const stamp=lettering.getContext('2d',{willReadFrequently:true})??undefined;
  const onLost=()=>{
    lost=true;
    // The WebGL surface is offscreen. Let an idle compositor repaint using
    // Canvas without waiting for input, a resize, or the next game update.
    canvas.dispatchEvent(new Event('aetherworldcontextlost'));
  };
  // Use the compatibility renderer for the rest of the activity if its
  // graphics context disappears. No network or match reset is needed.
  surface.addEventListener('webglcontextlost',onLost);
  function paint(buf:WebGLBuffer,total:number){
    if(!total)return;
    arenaDraws++;arenaVertices+=total;
    gl!.bindBuffer(gl!.ARRAY_BUFFER,buf);
    for(let i=0;i<4;i++){
      gl!.enableVertexAttribArray(i);
      gl!.vertexAttribPointer(i,i===3?2:3,gl!.FLOAT,false,STRIDE*4,i*12);
    }
    gl!.drawArrays(gl!.TRIANGLES,0,total);
  }
  const draw:Renderer['draw']=(view,scene,actors,air,details,width,height,model,light,hybrid=[],tactile=true)=>{
    if(hybrid.length&&!requested){
      requested=true;
      void import('./relayGameOperatives').then(({createRelayOperativePass})=>{
        if(!disposed&&!lost&&!gl.isContextLost())operativePass=createRelayOperativePass(surface,gl);
      }).catch(()=>{/* WebGL compatibility keeps the existing models. */});
    }
    if(lost||gl.isContextLost())return false;
    const useTactile=tactile&&details>=3;
    if(useTactile&&!reliefReady){
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,reliefTexture);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.R8,relayReliefSize,relayReliefSize,relayReliefLayers,0,
        gl.RED,gl.UNSIGNED_BYTE,makeRelaySurfaceRelief());
      gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      reliefReady=true;atlasBytes=relayMaterialUploadBudget.mipBytes+relayReliefBytes.mips;
    }
    if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
    if(held!==scene){
      const mesh=new Mesh();
      for(const face of scene)mesh.face(face,0,undefined,stamp);
      gl.bindBuffer(gl.ARRAY_BUFFER,stat);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.view(),gl.STATIC_DRAW);
      held=scene;count=mesh.length/STRIDE;
    }
    let mounted:ReadonlySet<string>|undefined;
    try{mounted=operativePass?.prepare(hybrid.map(row=>row.actor));}
    catch{operativePass?.dispose();operativePass=undefined;}
    dynamicMesh.length=0;
    for(const actor of actors)dynamicMesh.face(actor);
    for(const entry of hybrid){
      for(const face of mounted?.has(entry.actor.key)?entry.equipment():entry.fallback)dynamicMesh.face(face);
    }
    if(dynamicMesh.length){
      gl.bindBuffer(gl.ARRAY_BUFFER,dynamic);
      const data=dynamicMesh.view();
      if(streamBytes<dynamicMesh.data.byteLength){
        streamBytes=dynamicMesh.data.byteLength;
        gl.bufferData(gl.ARRAY_BUFFER,streamBytes,gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
    }
    const restoreArenaState=()=>{
      gl.viewport(0,0,width,height);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
      gl.uniform1i(tiles,0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,oxideBitsTexture);
      gl.uniform1i(oxideBits,1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,oxideCoverageTexture);
      gl.uniform1i(oxideCoverage,2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY,reliefTexture);
      gl.uniform1i(surfaceRelief,3);
      gl.uniform1i(tactileMode,Number(useTactile));
      gl.activeTexture(gl.TEXTURE0);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
    };
    arenaDraws=0;arenaVertices=0;
    restoreArenaState();
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(eye,view.player.x,view.player.y,view.player.z);
    const pitch=view.pitch??0;
    gl.uniform4f(heading,Math.cos(view.yaw),Math.sin(view.yaw),Math.cos(pitch),Math.sin(pitch));
    gl.uniform4f(optics,relayWorldFocal,relayWorldFocal*width/height,0,relayWorldPrincipalY);
    gl.uniform2f(roll,1,0);
    gl.uniform1f(atmosphere,1);
    gl.uniform1f(surfaceSheen,details>=4?1:details===3?.8:0);
    gl.uniform1f(materialDetail,[0,.62,.94,1.08,1.17][details]??.94);
    gl.uniform3f(fog,...color(air));
    gl.uniform1f(trimRange,drawRange[details]??12);
    gl.uniform1f(lighting,details<2?.36:.74);
    if(light){
      const {x,y,z}=light.position;
      gl.uniform4f(localFill,x,y,z,1/(light.radius*light.radius));
      gl.uniform3f(fillColor,light.color[0]*light.strength,light.color[1]*light.strength,light.color[2]*light.strength);
    }else gl.uniform4f(localFill,0,0,0,0);
    paint(stat,count);
    paint(dynamic,dynamicMesh.length/STRIDE);
    if(mounted?.size&&operativePass){
      try{operativePass.render(view,width,height,air);}
      catch{
        operativePass.dispose();operativePass=undefined;
        return draw(view,scene,actors,air,details,width,height,model,light,hybrid,tactile);
      }
      restoreArenaState();
    }
    const operatives=mounted?.size??0;
    if(!model)return {operatives,tactile:useTactile};
    // First-person geometry has its own near space; it cannot cut into the
    // level depth buffer. Its hands and equipment still occlude one another.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const {mesh,rig,emitter}=mountedRig(model.id,model.frost);
    if(lastRig!==mesh){
      gl.bindBuffer(gl.ARRAY_BUFFER,heldRig);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.view(),gl.STATIC_DRAW);
      lastRig=mesh;
    }
    const sway=relayHeldPose(model.id,model.pulse,model.motion),unit=Math.min(height/300,width/245);
    const recoil=sway.recoil;
    let x=width*rig.centerX+(sway.x+recoil*5)*unit,y=height*rig.centerY+(sway.y+recoil*6)*unit;
    const scale=relayHeldScale(width,height,rig.scale)*3.4,rollAngle=rig.restRoll+sway.roll,c=Math.cos(rollAngle),s=Math.sin(rollAngle);
    const lensX=(emitter.x*c+emitter.y*s)*scale/emitter.z,lensY=-(emitter.y*c-emitter.x*s)*scale/emitter.z;
    if(model.anchoredLens&&!sway.movable&&model.id!=='arc-blade'){
      const anchor=relayBoltScreenAnchor(width,height);
      x=anchor.x-lensX;y=anchor.y-lensY;
    }
    gl.uniform3f(eye,0,0,0);gl.uniform4f(heading,1,0,1,0);
    gl.uniform4f(optics,2*scale/width,2*scale/height,2*x/width-1,1-2*y/height);
    gl.uniform2f(roll,c,s);gl.uniform1i(tactileMode,0);gl.uniform1f(lighting,.56);gl.uniform1f(atmosphere,0);gl.uniform1f(surfaceSheen,details>=3?.28:0);gl.uniform4f(localFill,0,0,0,0);
    paint(heldRig,mesh.length/STRIDE);
    return {emitter:{x:x+lensX,y:y+lensY},operatives,tactile:useTactile};
  };
  return {canvas:surface,draw,getDiagnostics:()=>({draws:arenaDraws,triangles:arenaVertices/3,atlasBytes,shaderSetupMs}),dispose(){
    disposed=true;operativePass?.dispose();
    surface.removeEventListener('webglcontextlost',onLost);
    gl.deleteBuffer(stat);gl.deleteBuffer(dynamic);gl.deleteBuffer(heldRig);gl.deleteTexture(texture);gl.deleteTexture(oxideBitsTexture);gl.deleteTexture(oxideCoverageTexture);gl.deleteTexture(reliefTexture);gl.deleteVertexArray(vao);gl.deleteProgram(program);
    if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  }};
}

export function paintRelayWorld(ctx:CanvasRenderingContext2D,view:Camera,scene:Face[],actors:Face[],fog:string,details:number,width:number,height:number,model?:ViewModel,light?:SceneFillLight,hybrid?:readonly HybridRelayActor[],tactile?:boolean){
  const canvas=ctx.canvas;
  if(!canvas?.ownerDocument)return false;
  let renderer=surfaces.get(canvas);
  if(renderer===undefined){
    try{renderer=create(canvas);}catch{renderer=null;}
    surfaces.set(canvas,renderer);
  }
  const gpu=renderer?.draw(view,scene,actors,fog,details,width,height,model,light,hybrid,tactile);
  if(gpu&&renderer){
    ctx.drawImage(renderer.canvas,0,0);
    if(canvas.dataset.renderer!=='webgl2')canvas.dataset.renderer='webgl2';
    const surface=gpu.tactile?'detailed':'basic';
    if(canvas.dataset.surfaceLighting!==surface)canvas.dataset.surfaceLighting=surface;
    const count=String(gpu.operatives??0);
    if(canvas.dataset.operativeModels!==count)canvas.dataset.operativeModels=count;
    return gpu;
  }
  if(canvas.dataset.operativeModels!==undefined)delete canvas.dataset.operativeModels;
  if(canvas.dataset.surfaceLighting!==undefined)delete canvas.dataset.surfaceLighting;
  if(canvas.dataset.renderer!=='canvas2d')canvas.dataset.renderer='canvas2d';
  return false;
}

export function relayWorldDiagnostics(canvas:HTMLCanvasElement){
  return canvas.dataset.renderer==='webgl2'?surfaces.get(canvas)?.getDiagnostics():undefined;
}

export function disposeRelayWorld(canvas:HTMLCanvasElement) {
  surfaces.get(canvas)?.dispose();
  surfaces.delete(canvas);
}
