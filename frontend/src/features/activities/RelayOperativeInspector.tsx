import { useEffect, useRef, useState } from 'react';
import { createRelayOperativeProbe } from './relayOperativeLighting';
import { createClientRiggedAssets } from './clientRiggedAssets';

const teams=['ember','frost'] as const;
const views=[['Front',0],['Three-quarter',Math.PI/7],['Side',Math.PI/2],['Rear',Math.PI],['Visor',-Math.PI/6]] as const;
const files={
  ember:new URL('./relayOperativeAssets/ember.glb',import.meta.url),
  frost:new URL('./relayOperativeAssets/frost.glb',import.meta.url),
};
export default function RelayOperativeInspector(){
  const [team,setTeam]=useState<typeof teams[number]>('ember');
  const [angle,setAngle]=useState(1);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const host=useRef<HTMLDivElement>(null);
  const draw=useRef<((view:number)=>void)|null>(null);
  const viewRef=useRef(angle);
  useEffect(()=>{viewRef.current=angle;draw.current?.(angle);},[angle]);
  useEffect(()=>{
    const box=host.current;
    if(!box)return;
    const source=files[team];
    const pool=createClientRiggedAssets(new URL('./',source),{[team]:{path:source.pathname.split('/').pop()!,maxBytes:5*1024*1024}});
    const lease=pool.acquire(team);
    let alive=true,cleanup=()=>{};
    void Promise.all([lease.ready,import('three')]).then(([rig,T])=>{
      if(!alive)return;
      const scene=new T.Scene();
      scene.background=new T.Color('#202831');
      const probe=createRelayOperativeProbe();
      scene.environment=probe;
      scene.environmentIntensity=1.05;
      scene.add(rig.scene);
      scene.add(new T.HemisphereLight('#e3f0ff','#6b5650',2.45));
      for(const [color,power,x,y,z] of [['#fff4e7',2.2,-2,4,3],['#b5daf8',1.8,1,2,-2],['#ebf3ff',1.3,1,2,3]] as const){
        const light=new T.DirectionalLight(color,power);light.position.set(x,y,z);scene.add(light);
      }
      const camera=new T.PerspectiveCamera(33,1,.05,30);
      const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.5));
      renderer.domElement.setAttribute('role','img');
      renderer.domElement.setAttribute('aria-label',team==='ember'?'Ember humanoid operative':'Frost humanoid operative');
      renderer.domElement.style.display='block';
      box.append(renderer.domElement);
      const repaint=(v:number)=>{
        const w=box.clientWidth,h=box.clientHeight;
        if(!alive||w<1||h<1)return;
        const a=views[v]?.[1]??0,close=v===4;
        const radius=(close?1.00:3.85)*Math.max(1,.70/(w/h));
        const y=close?1.705:.935;
        camera.position.set(Math.sin(a)*radius,y+(close?.04:.09),Math.cos(a)*radius);
        camera.lookAt(0,y,-.015);
        camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);
        renderer.render(scene,camera);
      };
      draw.current=repaint;
      const resize=new ResizeObserver(()=>repaint(viewRef.current));resize.observe(box);
      cleanup=()=>{resize.disconnect();draw.current=null;renderer.domElement.remove();probe.dispose();renderer.dispose();renderer.forceContextLoss();};
      repaint(viewRef.current);setState('ready');
    }).catch(()=>{if(alive)setState('error');});
    return ()=>{alive=false;cleanup();pool.dispose();};
  },[team]);
  return <section aria-label="Operative preview">
    <div role="group" aria-label="Faction" className="tc-game-settings-nav">
      {teams.map(name=><button key={name} type="button" aria-pressed={name===team}
        onClick={()=>{if(team!==name){setState('loading');setTeam(name);}}}>{name==='ember'?'Ember':'Frost'}</button>)}
    </div>
    <div ref={host} style={{width:'100%',height:'clamp(200px, 42vh, 500px)',position:'relative',background:'#202831'}}>
      {state!=='ready'?<p role="status" style={{padding:12}}>{state==='loading'?'Preparing operative…':'The 3D preview is unavailable on this device.'}</p>:null}
    </div>
    <div role="group" aria-label="Viewing angle" className="tc-game-settings-nav">
      {views.map(([label],i)=><button key={label} type="button" aria-pressed={i===angle} onClick={()=>setAngle(i)}>{label}</button>)}
    </div>
    <small>High and Ultra use these models for nearby operatives. Lower presets retain the lightweight match rig.</small>
  </section>;
}
