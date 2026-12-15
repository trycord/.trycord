import { taggerSway, type Face, type Tagger, type TaggerMotion, type Vec } from './relayModels';
import { relayViewModelRig } from './relayViewModelRigs';

const vertexSource = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 paint;
layout(location=2) in vec3 normal;
layout(location=3) in float layer;
uniform vec3 eye;
uniform vec4 heading;
uniform vec4 optics;
uniform vec2 roll;
out vec3 ink;
out vec3 surfaceToEye;
flat out vec3 faceNormal;
flat out float decal;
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
                   z*1.00146-0.28020,z);
  gl_Position.z-=max(layer,0.0)*min(0.000022*max(z,0.0),0.00035);
  ink=paint;
  surfaceToEye=-p;
  faceNormal=normal;
  decal=layer;
  depth=z;
  world=position;
}`;
const fragmentSource = `#version 300 es
precision highp float;
in vec3 ink;
in vec3 surfaceToEye;
flat in vec3 faceNormal;
flat in float decal;
in float depth;
in vec3 world;
uniform vec3 fog;
uniform float trimRange;
uniform float atmosphere;
uniform float materialDetail;
uniform float lighting;
out vec4 outColor;
void main(){
  if(dot(faceNormal,faceNormal)>0.0 && dot(surfaceToEye,faceNormal)<=0.0) discard;
  if(decal>0.0 && depth>trimRange) discard;
  if(decal<0.0){outColor=vec4(ink,1.0);return;}
  float direct=max(0.0,dot(faceNormal,vec3(-0.40,0.79,-0.46)));
  vec3 shaded=ink*(1.0-lighting*0.16+direct*lighting*0.29);
  if(atmosphere>0.0 && materialDetail>0.0 && decal==0.0 && depth<28.0){
    // Restrained world-anchored variation, faded before the pattern aliases.
    float distanceFade=1.0-smoothstep(7.0,28.0,depth);
    vec3 surface=world*vec3(19.0,27.0,19.0);
    float stone=sin(surface.x+sin(surface.z*0.93))*sin(surface.z+surface.y*1.25);
    float horizontal=max(0.0,faceNormal.y);
    float grain=0.024*stone*distanceFade;
    float floorLight=horizontal*(0.5+0.5*sin(world.x*0.83)*cos(world.z*0.60));
    shaded*=1.0+materialDetail*(grain+floorLight*0.13);
  }
  float haze=clamp((depth-2.0)*0.024,0.0,0.39)*atmosphere;
  outColor=vec4(mix(shaded,fog,haze),1.0);
}`;

const STRIDE = 10;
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
  add(at:Vec,rgb:readonly [number,number,number],normal:Vec|undefined,layer:number) {
    if(this.length+STRIDE>this.data.length){
      const larger=new Float32Array(this.data.length*2);
      larger.set(this.data);this.data=larger;
    }
    const a=this.data,i=this.length;
    a[i]=at.x;a[i+1]=at.y;a[i+2]=at.z;a[i+3]=rgb[0];a[i+4]=rgb[1];a[i+5]=rgb[2];
    a[i+6]=normal?.x??0;a[i+7]=normal?.y??0;a[i+8]=normal?.z??0;a[i+9]=layer;
    this.length+=STRIDE;
  }
  face(face:Face,layer=0,parentNormal?:Vec,stamp?:CanvasRenderingContext2D) {
    const n=face.normal??parentNormal;
    const kind=face.emissive?-1:layer;
    const points=face.points,rgb=color(face.color),a=points[0];
    if(!a)return;
    for(let i=1;i<points.length-1;i++){
      this.add(a,rgb,n,kind);this.add(points[i]!,rgb,n,kind);this.add(points[i+1]!,rgb,n,kind);
    }
    if(face.mark && stamp && points.length===4)this.mark(face.mark,points,n,layer+1,stamp);
    for(const detail of face.details??[])this.face(detail,layer+1,n,stamp);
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

type Camera = { player:Vec; yaw:number; pitch?:number };
type ViewModel = { id:Tagger; frost:boolean; pulse:number; motion?:TaggerMotion };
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
    mesh.face({points,color:f.color,normal:{x:x/l,y:y/l,z:z/l}});
  }
  const made={rig,mesh,emitter:rotate(rig.emitter)};
  rigs.set(key,made);
  return made;
}
type Renderer={ draw:(view:Camera,scene:Face[],actors:Face[],fog:string,details:number,width:number,height:number,model?:ViewModel)=>false|{ emitter?:{x:number;y:number} }; canvas:HTMLCanvasElement; dispose:()=>void };
const surfaces=new WeakMap<HTMLCanvasElement,Renderer|null>();

function create(canvas:HTMLCanvasElement):Renderer|null {
  const surface=canvas.ownerDocument.createElement('canvas');
  const gl=surface.getContext('webgl2',{alpha:true,antialias:false,depth:true,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false});
  if(!gl)return null;
  const vert=compile(gl,gl.VERTEX_SHADER,vertexSource),frag=compile(gl,gl.FRAGMENT_SHADER,fragmentSource);
  const program=vert&&frag?gl.createProgram():null;
  if(program&&vert&&frag){gl.attachShader(program,vert);gl.attachShader(program,frag);gl.linkProgram(program);}
  if(vert)gl.deleteShader(vert);
  if(frag)gl.deleteShader(frag);
  if(!program||!gl.getProgramParameter(program,gl.LINK_STATUS)){
    if(program)gl.deleteProgram(program);
    return null;
  }
  const stat=gl.createBuffer(),dynamic=gl.createBuffer(),heldRig=gl.createBuffer();
  if(!stat||!dynamic||!heldRig){
    if(stat)gl.deleteBuffer(stat);
    if(dynamic)gl.deleteBuffer(dynamic);
    if(heldRig)gl.deleteBuffer(heldRig);
    gl.deleteProgram(program);
    return null;
  }
  const eye=gl.getUniformLocation(program,'eye'),heading=gl.getUniformLocation(program,'heading'),
    optics=gl.getUniformLocation(program,'optics'),roll=gl.getUniformLocation(program,'roll'),fog=gl.getUniformLocation(program,'fog'),
    trimRange=gl.getUniformLocation(program,'trimRange'),lighting=gl.getUniformLocation(program,'lighting'),
    atmosphere=gl.getUniformLocation(program,'atmosphere'),materialDetail=gl.getUniformLocation(program,'materialDetail');
  let held:Face[]|null=null,count=0,lost=false,streamBytes=0;
  const dynamicMesh=new Mesh();
  let lastRig:Mesh|undefined;
  const lettering=canvas.ownerDocument.createElement('canvas');lettering.width=88;lettering.height=18;
  const stamp=lettering.getContext('2d',{willReadFrequently:true})??undefined;
  const onLost=()=>{lost=true;};
  // Use the compatibility renderer for the rest of the activity if its
  // graphics context disappears. No network or match reset is needed.
  surface.addEventListener('webglcontextlost',onLost);
  function paint(buf:WebGLBuffer,total:number){
    if(!total)return;
    gl!.bindBuffer(gl!.ARRAY_BUFFER,buf);
    for(let i=0;i<4;i++){
      gl!.enableVertexAttribArray(i);
      gl!.vertexAttribPointer(i,i===3?1:3,gl!.FLOAT,false,STRIDE*4,i*12);
    }
    gl!.drawArrays(gl!.TRIANGLES,0,total);
  }
  return {canvas:surface,draw(view,scene,actors,air,details,width,height,model){
    if(lost||gl.isContextLost())return false;
    if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
    if(held!==scene){
      const mesh=new Mesh();
      for(const face of scene)mesh.face(face,0,undefined,stamp);
      gl.bindBuffer(gl.ARRAY_BUFFER,stat);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.view(),gl.STATIC_DRAW);
      held=scene;count=mesh.length/STRIDE;
    }
    dynamicMesh.length=0;
    for(const actor of actors)dynamicMesh.face(actor);
    if(dynamicMesh.length){
      gl.bindBuffer(gl.ARRAY_BUFFER,dynamic);
      const data=dynamicMesh.view();
      if(streamBytes<dynamicMesh.data.byteLength){
        streamBytes=dynamicMesh.data.byteLength;
        gl.bufferData(gl.ARRAY_BUFFER,streamBytes,gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
    }
    gl.viewport(0,0,width,height);
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(eye,view.player.x,view.player.y,view.player.z);
    const pitch=view.pitch??0;
    gl.uniform4f(heading,Math.cos(view.yaw),Math.sin(view.yaw),Math.cos(pitch),Math.sin(pitch));
    gl.uniform4f(optics,1.32,1.32*width/height,0,.08);
    gl.uniform2f(roll,1,0);
    gl.uniform1f(atmosphere,1);
    gl.uniform1f(materialDetail,details<2?0:details*.25);
    gl.uniform3f(fog,...color(air));
    gl.uniform1f(trimRange,drawRange[details]??12);
    gl.uniform1f(lighting,details<2?.36:.74);
    paint(stat,count);
    paint(dynamic,dynamicMesh.length/STRIDE);
    if(!model)return {};
    // First-person geometry has its own near space; it cannot cut into the
    // level depth buffer. Its hands and equipment still occlude one another.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const {mesh,rig,emitter}=mountedRig(model.id,model.frost);
    if(lastRig!==mesh){
      gl.bindBuffer(gl.ARRAY_BUFFER,heldRig);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.view(),gl.STATIC_DRAW);
      lastRig=mesh;
    }
    const sway=taggerSway(model.motion),unit=Math.min(height/300,width/245);
    const recoil=model.motion?.reducedMotion?0:Math.min(1,Math.max(0,(model.pulse-.05)*7));
    const x=width*rig.centerX+(sway.x+recoil*5)*unit,y=height*rig.centerY+(sway.y+recoil*6)*unit;
    const scale=Math.min(width*.28,height*rig.scale)*3.4,c=Math.cos(sway.roll),s=Math.sin(sway.roll);
    gl.uniform3f(eye,0,0,0);gl.uniform4f(heading,1,0,1,0);
    gl.uniform4f(optics,2*scale/width,2*scale/height,2*x/width-1,1-2*y/height);
    gl.uniform2f(roll,c,s);gl.uniform1f(lighting,.82);gl.uniform1f(atmosphere,0);
    paint(heldRig,mesh.length/STRIDE);
    return {emitter:{x:x+(emitter.x*c+emitter.y*s)*scale/emitter.z,
      y:y-(emitter.y*c-emitter.x*s)*scale/emitter.z}};
  },dispose(){
    surface.removeEventListener('webglcontextlost',onLost);
    gl.deleteBuffer(stat);gl.deleteBuffer(dynamic);gl.deleteBuffer(heldRig);gl.deleteProgram(program);
    if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  }};
}

export function paintRelayWorld(ctx:CanvasRenderingContext2D,view:Camera,scene:Face[],actors:Face[],fog:string,details:number,width:number,height:number,model?:ViewModel){
  const canvas=ctx.canvas;
  if(!canvas?.ownerDocument)return false;
  let renderer=surfaces.get(canvas);
  if(renderer===undefined){
    try{renderer=create(canvas);}catch{renderer=null;}
    surfaces.set(canvas,renderer);
  }
  const gpu=renderer?.draw(view,scene,actors,fog,details,width,height,model);
  if(gpu&&renderer){
    ctx.drawImage(renderer.canvas,0,0);
    if(canvas.dataset.renderer!=='webgl2')canvas.dataset.renderer='webgl2';
    return gpu;
  }
  if(canvas.dataset.renderer!=='canvas2d')canvas.dataset.renderer='canvas2d';
  return false;
}

export function disposeRelayWorld(canvas:HTMLCanvasElement) {
  surfaces.get(canvas)?.dispose();
  surfaces.delete(canvas);
}
