import {
  HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene,
  ShaderMaterial, Vector2, WebGLRenderTarget,
  type Camera, type WebGLRenderer,
} from 'three';

export type AetherBloomOptions=Readonly<{
  profile?:'low'|'medium'|'high'|'ultra';
  threshold?:number;
  strength?:number;
  reducedMotion?:boolean;
}>;
export type AetherBloomStatus=Readonly<{
  mode:'hdr-bloom'|'direct';
  reason?:'not-requested'|'profile'|'reduced-motion'|'backend'|'float-target'|'disposed';
  sceneSize?:readonly [number,number];
  bloomSize?:readonly [number,number];
}>;
const SIZE_CAP=2048, PIXEL_CAP=2_097_152;
const settings={medium:.25,high:.35,ultra:.5} as const;
const vertex=`
varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
`;
const input=`varying vec2 vUv; uniform sampler2D source;`;
const extract=input+`
uniform float threshold;
void main(){
  vec3 c=texture2D(source,vUv).rgb;
  float peak=max(max(c.r,c.g),c.b);
  gl_FragColor=vec4(c*(max(0.,peak-threshold)/max(.001,peak)),1.);
}
`;
const blur=input+`
uniform vec2 stepUv;
void main(){
  vec3 c=texture2D(source,vUv).rgb*.227027;
  c+=(texture2D(source,vUv+stepUv*1.384615).rgb+texture2D(source,vUv-stepUv*1.384615).rgb)*.316216;
  c+=(texture2D(source,vUv+stepUv*3.230769).rgb+texture2D(source,vUv-stepUv*3.230769).rgb)*.070270;
  gl_FragColor=vec4(c,1.);
}
`;
const composite=input+`
uniform sampler2D glow; uniform float strength;
void main(){
  vec4 c=texture2D(source,vUv);
  gl_FragColor=vec4(c.rgb+texture2D(glow,vUv).rgb*strength,c.a);
  #include <colorspace_fragment>
}
`;
function bounded(n:number|undefined,fallback:number,min:number,max:number){
  return Number.isFinite(n)?Math.min(max,Math.max(min,n!)):fallback;
}
export function aetherBloomDimensions(width:number,height:number,profile:keyof typeof settings){
  width=Math.max(1,Number.isFinite(width)?width:1);height=Math.max(1,Number.isFinite(height)?height:1);
  const scale=Math.min(1,SIZE_CAP/width,SIZE_CAP/height,Math.sqrt(PIXEL_CAP/width/height));
  const w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));
  const fraction=settings[profile]??settings.high;
  return {scene:[w,h] as const,blur:[Math.max(1,Math.floor(w*fraction+1e-8)),Math.max(1,Math.floor(h*fraction+1e-8))] as const};
}
function target(depthBuffer:boolean){
  return new WebGLRenderTarget(1,1,{type:HalfFloatType,minFilter:LinearFilter,magFilter:LinearFilter,depthBuffer,generateMipmaps:false});
}

/** One bounded linear HDR frame, followed by threshold, separable blur and an
 * sRGB composite. This host reserves a full screen viewport and clears each
 * pass; the opt-in does not modify scene, camera, or shared material state. */
export function createAetherThreeBloom(renderer:WebGLRenderer,options:AetherBloomOptions){
  const profile=options.profile??'high';
  const unavailable=renderer.getContext().getExtension('EXT_color_buffer_float')===null;
  let reason:AetherBloomStatus['reason']=profile==='low'?'profile':options.reducedMotion?'reduced-motion':unavailable?'float-target':undefined;
  const report=(why:AetherBloomStatus['reason']):AetherBloomStatus=>({mode:'direct',reason:why});
  if(reason)return {render:(scene:Scene,camera:Camera)=>renderer.render(scene,camera),status:()=>report(reason),dispose:()=>{reason='disposed';}};
  const hdr=target(true),a=target(false),b=target(false);
  const post=new Scene(),postCamera=new OrthographicCamera(-1,1,1,-1,0,1);
  const material=(fragmentShader:string,uniforms:ShaderMaterial['uniforms'])=>new ShaderMaterial({
    vertexShader:vertex,fragmentShader,uniforms,depthTest:false,depthWrite:false,blending:NoBlending,toneMapped:false,
  });
  const extractMaterial=material(extract,{source:{value:hdr.texture},threshold:{value:bounded(options.threshold,1.15,1,8)}});
  const step={value:new Vector2()};
  const blurMaterial=material(blur,{source:{value:a.texture},stepUv:step});
  const compose=material(composite,{source:{value:hdr.texture},glow:{value:a.texture},strength:{value:bounded(options.strength,.72,0,2)}});
  const quad=new Mesh(new PlaneGeometry(2,2),extractMaterial);quad.frustumCulled=false;post.add(quad);
  const size=new Vector2();let dims:ReturnType<typeof aetherBloomDimensions>|undefined,disposed=false;
  function fit(){
    renderer.getDrawingBufferSize(size);
    const next=aetherBloomDimensions(size.x,size.y,profile as keyof typeof settings);
    if(dims?.scene[0]===next.scene[0]&&dims.scene[1]===next.scene[1])return;
    dims=next;
    hdr.setSize(...next.scene);a.setSize(...next.blur);b.setSize(...next.blur);
    const gl=renderer.getContext(),prior=renderer.getRenderTarget();
    try{
      for(const buffer of [hdr,a,b]){
        renderer.setRenderTarget(buffer);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){reason='float-target';break;}
      }
    }finally{renderer.setRenderTarget(prior);}
  }
  function pass(mat:ShaderMaterial,to:WebGLRenderTarget|null){
    quad.material=mat;renderer.setRenderTarget(to);renderer.render(post,postCamera);
  }
  return {
    render(scene:Scene,camera:Camera){
      if(disposed)return;
      if(!reason)fit();
      if(reason||!dims){renderer.render(scene,camera);return;}
      const prior=renderer.getRenderTarget(),auto=renderer.autoClear,reset=renderer.info.autoReset;
      try{
        renderer.autoClear=true;
        if(reset){renderer.info.reset();renderer.info.autoReset=false;}
        renderer.setRenderTarget(hdr);renderer.render(scene,camera);
        pass(extractMaterial,a);
        blurMaterial.uniforms.source!.value=a.texture;step.value.set(1/dims.blur[0],0);pass(blurMaterial,b);
        blurMaterial.uniforms.source!.value=b.texture;step.value.set(0,1/dims.blur[1]);pass(blurMaterial,a);
        pass(compose,null);
      }finally{renderer.setRenderTarget(prior);renderer.autoClear=auto;renderer.info.autoReset=reset;}
    },
    status():AetherBloomStatus{
      return reason?report(reason):{mode:'hdr-bloom',sceneSize:dims?.scene,bloomSize:dims?.blur};
    },
    dispose(){
      if(disposed)return;disposed=true;reason='disposed';
      hdr.dispose();a.dispose();b.dispose();quad.geometry.dispose();
      extractMaterial.dispose();blurMaterial.dispose();compose.dispose();post.remove(quad);
    },
  };
}
