import { useEffect, useRef, useState } from 'react';
import type { openVelocityBuilderScene3D } from './velocityBuilderScene3D';
import type { Build } from './velocityModular';

type Garage = Awaited<ReturnType<typeof openVelocityBuilderScene3D>>;

export default function VelocityBuilderGarage({build}:{build:Build}) {
  const panel=useRef<HTMLDivElement>(null),garage=useRef<Garage|null>(null);
  const latest=useRef(build);
  const [status,setStatus]=useState<'loading'|'ready'|'fallback'>('loading');
  useEffect(()=>{
    const root=panel.current;if(!root)return;
    const controller=new AbortController();
    const fallback=()=>{
      if(controller.signal.aborted)return;
      garage.current?.dispose();garage.current=null;
      setStatus('fallback');
    };
    void import('./velocityBuilderScene3D').then(async({openVelocityBuilderScene3D})=>{
      if(controller.signal.aborted)return;
      const view=await openVelocityBuilderScene3D(root,controller.signal,fallback);
      if(controller.signal.aborted){view.dispose();return;}
      garage.current=view;
      view.setBuild(latest.current);
      setStatus('ready');
    }).catch(fallback);
    return ()=>{controller.abort();garage.current?.dispose();garage.current=null;};
  },[]);
  useEffect(()=>{latest.current=build;garage.current?.setBuild(build);},[build]);
  return <section className="tc-velocity-lab-garage" aria-label="Assembly preview" data-renderer={status==='ready'?'webgl2':status}>
    <header>
      <div><small>AETHER // ASSEMBLY BAY</small><h2>Chassis preview</h2></div>
      <div role="group" aria-label="Preview camera">
        <button type="button" disabled={status!=='ready'} onClick={()=>garage.current?.orbit(-.34)}>Orbit left</button>
        <button type="button" disabled={status!=='ready'} onClick={()=>garage.current?.orbit(.34)}>Orbit right</button>
        <button type="button" disabled={status!=='ready'} onClick={()=>garage.current?.resetOrbit()}>Reset view</button>
      </div>
    </header>
    <div ref={panel} className="tc-velocity-lab-garage-window"/>
    {status==='ready'?<p>Preview of your current build. Use the assembly grid to edit it.</p>:
      <p role="status">{status==='fallback'?'3D preview unavailable. The 2D assembly grid still works.':'Opening 3D assembly preview…'}</p>}
  </section>;
}
