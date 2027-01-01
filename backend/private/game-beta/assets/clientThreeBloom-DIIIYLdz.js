import{Co as e,Dr as t,Gi as n,Gs as r,Is as i,Mn as a,Zi as o,Zr as s,wo as c}from"./three.core-C12HbYtg.js";var l=2048,u=2097152,d={medium:.25,high:.35,ultra:.5},f=`
varying vec2 vUv;
void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
`,p=`varying vec2 vUv; uniform sampler2D source;`,m=p+`
uniform float threshold;
void main(){
  vec3 c=texture2D(source,vUv).rgb;
  float peak=max(max(c.r,c.g),c.b);
  gl_FragColor=vec4(c*(max(0.,peak-threshold)/max(.001,peak)),1.);
}
`,h=p+`
uniform vec2 stepUv;
void main(){
  vec3 c=texture2D(source,vUv).rgb*.227027;
  c+=(texture2D(source,vUv+stepUv*1.384615).rgb+texture2D(source,vUv-stepUv*1.384615).rgb)*.316216;
  c+=(texture2D(source,vUv+stepUv*3.230769).rgb+texture2D(source,vUv-stepUv*3.230769).rgb)*.070270;
  gl_FragColor=vec4(c,1.);
}
`,g=p+`
uniform sampler2D glow; uniform float strength;
void main(){
  vec4 c=texture2D(source,vUv);
  gl_FragColor=vec4(c.rgb+texture2D(glow,vUv).rgb*strength,c.a);
  #include <colorspace_fragment>
}
`;function _(e,t,n,r){return Number.isFinite(e)?Math.min(r,Math.max(n,e)):t}function v(e,t,n){e=Math.max(1,Number.isFinite(e)?e:1),t=Math.max(1,Number.isFinite(t)?t:1);let r=Math.min(1,l/e,l/t,Math.sqrt(u/e/t)),i=Math.max(1,Math.floor(e*r)),a=Math.max(1,Math.floor(t*r)),o=d[n]??d.high;return{scene:[i,a],blur:[Math.max(1,Math.floor(i*o+1e-8)),Math.max(1,Math.floor(a*o+1e-8))]}}function y(e){return new r(1,1,{type:a,minFilter:t,magFilter:t,depthBuffer:e,generateMipmaps:!1})}function b(t,r){let a=r.profile??`high`,l=t.getContext().getExtension(`EXT_color_buffer_float`)===null,u=a===`low`?`profile`:r.reducedMotion?`reduced-motion`:l?`float-target`:void 0,d=e=>({mode:`direct`,reason:e});if(u)return{render:(e,n)=>t.render(e,n),status:()=>d(u),dispose:()=>{u=`disposed`}};let p=y(!0),b=y(!1),x=y(!1),S=new e,C=new n(-1,1,1,-1,0,1),w=(e,t)=>new c({vertexShader:f,fragmentShader:e,uniforms:t,depthTest:!1,depthWrite:!1,blending:0,toneMapped:!1}),T=w(m,{source:{value:p.texture},threshold:{value:_(r.threshold,1.15,1,8)}}),E={value:new i},D=w(h,{source:{value:b.texture},stepUv:E}),O=w(g,{source:{value:p.texture},glow:{value:b.texture},strength:{value:_(r.strength,.72,0,2)}}),k=new s(new o(2,2),T);k.frustumCulled=!1,S.add(k);let A=new i,j,M=!1;function N(){t.getDrawingBufferSize(A);let e=v(A.x,A.y,a);if(j?.scene[0]===e.scene[0]&&j.scene[1]===e.scene[1])return;j=e,p.setSize(...e.scene),b.setSize(...e.blur),x.setSize(...e.blur);let n=t.getContext(),r=t.getRenderTarget();try{for(let e of[p,b,x])if(t.setRenderTarget(e),n.checkFramebufferStatus(n.FRAMEBUFFER)!==n.FRAMEBUFFER_COMPLETE){u=`float-target`;break}}finally{t.setRenderTarget(r)}}function P(e,n){k.material=e,t.setRenderTarget(n),t.render(S,C)}return{render(e,n){if(M)return;if(u||N(),u||!j){t.render(e,n);return}let r=t.getRenderTarget(),i=t.autoClear,a=t.info.autoReset;try{t.autoClear=!0,a&&(t.info.reset(),t.info.autoReset=!1),t.setRenderTarget(p),t.render(e,n),P(T,b),D.uniforms.source.value=b.texture,E.value.set(1/j.blur[0],0),P(D,x),D.uniforms.source.value=x.texture,E.value.set(0,1/j.blur[1]),P(D,b),P(O,null)}finally{t.setRenderTarget(r),t.autoClear=i,t.info.autoReset=a}},status(){return u?d(u):{mode:`hdr-bloom`,sceneSize:j?.scene,bloomSize:j?.blur}},dispose(){M||(M=!0,u=`disposed`,p.dispose(),b.dispose(),x.dispose(),k.geometry.dispose(),T.dispose(),D.dispose(),O.dispose(),S.remove(k))}}}export{v as aetherBloomDimensions,b as createAetherThreeBloom};