import {useEffect,useRef,useState,type RefObject} from 'react';
import {openScraplineWorkshopScene,type ScraplineWorkshopScene} from './scraplineWorkshopScene';
import type {ScraplineBlueprint,ScraplinePart} from './scraplineAssembly';
import type {ScraplineCell} from './scraplineEditor';
import type {ScraplineConstructionControls,ScraplineConstructionPose} from './scraplineConstructionControls';

type Pointer={button:number;shiftKey:boolean};
type FacePick={cell:ScraplineCell;normal:ScraplineCell;adjacent:ScraplineCell};
type Props={
  build:ScraplineBlueprint;cursor:ScraplineCell;layer:number;
  viewportRef:RefObject<HTMLDivElement|null>;
  pose:RefObject<ScraplineConstructionPose|null>;
  firstPerson:boolean;controls:ScraplineConstructionControls;onTogglePerspective:()=>void;
  cursorRelease:number;onWheel:(direction:number)=>void;onCapture:(locked:boolean)=>void;
  ghost:{part:ScraplinePart;valid:boolean}|null;
  onSelect:(cell:ScraplineCell,pointer?:Pointer)=>void;
  onFacePick:(pick:FacePick,pointer?:Pointer)=>void;
  onHover:(cell:ScraplineCell|null,pick?:FacePick)=>void;
};

export default function ScraplineAssemblyView(props:Props){
  const {build,cursor,layer,viewportRef,ghost,firstPerson,controls,cursorRelease}=props;
  const canvasHost=useRef<HTMLDivElement>(null),view=useRef<ScraplineWorkshopScene|undefined>(undefined);
  const [state,setState]=useState<'loading'|'ready'|'fallback'>('loading');
  const [locked,setLocked]=useState(false),[captureError,setCaptureError]=useState(false);
  const current=useRef(props);
  current.current=props;
  useEffect(()=>{view.current?.setBlueprint(build);},[build]);
  useEffect(()=>{view.current?.setSelected(cursor);},[cursor]);
  useEffect(()=>{view.current?.setLayer(layer);},[layer]);
  useEffect(()=>{view.current?.setGhost(ghost?.part??null,ghost?.valid);},[ghost]);
  useEffect(()=>{view.current?.setFirstPerson(firstPerson);},[firstPerson]);
  useEffect(()=>{view.current?.setControls(controls);},[controls]);
  useEffect(()=>{if(cursorRelease)view.current?.releaseBuildLock();},[cursorRelease]);
  useEffect(()=>{
    const node=canvasHost.current;if(!node)return;
    const controller=new AbortController();
    void openScraplineWorkshopScene(node,{
      signal:controller.signal,
      firstPerson:current.current.firstPerson,constructionPose:current.current.pose.current??undefined,controls:current.current.controls,
      onError:()=>{if(!controller.signal.aborted)setState('fallback');},
      onPointerLock:value=>{if(!controller.signal.aborted){setLocked(value);if(value)setCaptureError(false);current.current.onCapture(value);}},
      onCaptureError:()=>{if(!controller.signal.aborted)setCaptureError(true);},
      onHotbarWheel:direction=>current.current.onWheel(direction),
      onSelect:(cell,pointer)=>current.current.onSelect(cell,pointer),
      onFacePick:(pick,pointer)=>current.current.onFacePick(pick,pointer),
      onHover:(cell,pick)=>current.current.onHover(cell,pick),
    }).then(scene=>{
      if(controller.signal.aborted){scene.dispose();return;}
      view.current=scene;
      scene.setBlueprint(current.current.build);
      scene.setSelected(current.current.cursor);
      scene.setLayer(current.current.layer);
      scene.setGhost(current.current.ghost?.part??null,current.current.ghost?.valid);
      scene.setFirstPerson(current.current.firstPerson);
      scene.setControls(current.current.controls);
      setState('ready');
    }).catch(()=>{if(!controller.signal.aborted)setState('fallback');});
    return ()=>{
      if(view.current)current.current.pose.current=view.current.constructionPose();
      controller.abort();view.current?.dispose();view.current=undefined;
    };
  },[]);
  const aim=ghost?(ghost.valid?'clear':'blocked'):'search';
  return <section className="sc-assembly" aria-label="Assembly" data-renderer={state==='ready'?'webgl2':state}
    data-perspective={firstPerson?'first-person':'orbit'} data-pointer-captured={locked?'yes':'no'}>
    <div ref={viewportRef} tabIndex={0} role="region" aria-label="Assembly surface" className="sc-assembly-surface">
      <div ref={canvasHost} className="sc-assembly-host" aria-label="Interactive 3D assembly"/>
      {state==='fallback'?<div className="sc-scene-notice" role="status"><strong>3D preview unavailable</strong>
        <span>Focus this surface: arrows move the cursor, Page Up/Down changes height, Enter builds, Delete removes.</span></div>:
        state==='loading'?<div className="sc-scene-notice" role="status">Opening assembly bay…</div>:null}
      {state==='ready'&&firstPerson?<>
        <div className="sc-construction-crosshair" data-aim={aim} aria-hidden="true"><i/><i/></div>
        {locked&&ghost?<span className="sc-construction-clearance" data-aim={aim}>{ghost.valid?'CLEAR':'BLOCKED'}</span>:null}
        {!locked?<div className="sc-construction-lock">
          <button type="button" onClick={()=>view.current?.requestBuildLock()}>Enter build mode</button>
          <small>{captureError?'Pointer lock unavailable. Orbit inspection is still available.':'WASD to fly · Space ↑ · Ctrl ↓ · Esc releases cursor'}</small>
        </div>:null}
      </>:null}
    </div>
    <div className="sc-camera" role="group" aria-label="Assembly camera">
      {!firstPerson?<>
        <button type="button" aria-label="Orbit left" title="Orbit left" disabled={state!=='ready'} onClick={()=>view.current?.orbit(-.34,0)}>↶</button>
        <button type="button" aria-label="Orbit right" title="Orbit right" disabled={state!=='ready'} onClick={()=>view.current?.orbit(.34,0)}>↷</button>
        <button type="button" disabled={state!=='ready'} onClick={()=>view.current?.fit()}>Fit build</button>
      </>:null}
      <button type="button" disabled={state!=='ready'} onClick={props.onTogglePerspective}>{firstPerson?'Inspect in orbit':'First-person build'}</button>
    </div>
  </section>;
}
