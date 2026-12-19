import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react';
import { AetherGameStage } from './AetherGameStage';
import ScraplineAssemblyView from './ScraplineAssemblyView';
import ScraplineDriveReview from './ScraplineDriveReview';
import {
  inspectScraplineBlueprint,newScraplineBlueprint,normalizeScraplineBlueprint,parseScraplineBlueprint,serializeScraplineBlueprint,
  SCRAPLINE_BOUNDS,SCRAPLINE_CAPACITY_TIERS,SCRAPLINE_PART_LIMIT,type ScraplineBlueprint,type ScraplineKind,type ScraplinePart,
} from './scraplineAssembly';
import {
  copyScrapline,editScrapline,makeScraplineEditor,mirroredScraplineEdits,pasteScrapline,
  redoScrapline,scraplineKey,undoScrapline,type ScraplineCell,type ScraplineEdit,
} from './scraplineEditor';
import {turnScraplineRotation,type ScraplineAxis} from './scraplineOrientation';
import {readScraplineControls,saveScraplineControls,type ScraplineConstructionPose} from './scraplineConstructionControls';
import {EMPTY_RESEARCH,lockedScraplineParts,type ResearchAward,type ScraplineResearch} from './scraplineResearch';
import type { ScraplineStorage } from './scraplineHostStorage';
import { ScraplineCatalogThumbnail } from './ScraplineCatalogThumbnail';
import { scraplineCatalog,scraplineCatalogGroups,type ScraplineCatalogCategory } from './scraplineInventoryPresentation';
import {SCRAPLINE_PAINTS} from './scraplinePaints';
import './scrapline-workshop.css';

const modules=[
  {id:'cube',label:'Structural cube',code:'C'}, {id:'wedge',label:'Slope wedge',code:'W'},
  {id:'beam',label:'Structural beam',code:'B'}, {id:'armor',label:'Armor panel',code:'A'},
  {id:'wheel',label:'Wheel',code:'O'}, {id:'hover',label:'Hover pod',code:'H'},
  {id:'battery',label:'Energy cell',code:'E'}, {id:'track',label:'Track',code:'T'},
  {id:'wing',label:'Aerofoil',code:'F'}, {id:'thruster',label:'Impulse thruster',code:'J'},
  {id:'pulse',label:'PIP-2 pulse repeater',code:'F'},
] as const;
type BuildKind=Exclude<ScraplineKind,'core'>;
type Tool=BuildKind|'remove'|'paint';
const core=(at:ScraplineCell)=>at.x===0&&at.y===0&&at.z===0;
const cap=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const fixed=(value:number)=>Number.isFinite(value)?value.toFixed(1):'–';
const withBounds=(at:ScraplineCell):ScraplineCell=>({
  x:cap(at.x,SCRAPLINE_BOUNDS.minX,SCRAPLINE_BOUNDS.maxX),
  y:cap(at.y,SCRAPLINE_BOUNDS.minY,SCRAPLINE_BOUNDS.maxY),
  z:cap(at.z,SCRAPLINE_BOUNDS.minZ,SCRAPLINE_BOUNDS.maxZ),
});
function displayName(part:ScraplineKind){return part==='core'?'Control core':modules.find(x=>x.id===part)?.label??part;}

function loadDraft(storage:ScraplineStorage|null,key?:string,fallback?:ScraplineBlueprint) {
  const starter=normalizeScraplineBlueprint(fallback)??newScraplineBlueprint();
  try {return (key&&parseScraplineBlueprint(storage?.getItem(key)??''))||starter;}
  catch{return starter;}
}

export default function ScraplineWorkshop({onExit,blueprintKey,initialMode,initialBlueprint,storage,research,onResearchAward}:{
  onExit:()=>void;blueprintKey?:string;storage:ScraplineStorage|null;initialMode?:'test'|'combat';initialBlueprint?:ScraplineBlueprint;
  research?:ScraplineResearch;onResearchAward?:(event:ResearchAward)=>boolean;
}){
  const [editor,setEditor]=useState(()=>makeScraplineEditor(loadDraft(storage,blueprintKey,initialBlueprint)));
  const [testDrive,setTestDrive]=useState<null|'test'|'combat'>(()=>{
    const build=inspectScraplineBlueprint(editor.now);
    return initialMode==='test'||initialMode==='combat'&&build.combatReady&&build.capacity<=1500&&(!research||!lockedScraplineParts(editor.now,research).length)?initialMode:null;
  });
  const [cursor,setCursor]=useState<ScraplineCell>({x:1,y:0,z:0});
  const frame=useRef<HTMLDivElement>(null),viewport=useRef<HTMLDivElement>(null);
  const [hover,setHover]=useState<null|ScraplineCell>(null);
  const [drawer,setDrawer]=useState<null|'blueprint'|'engineering'|'help'|'inventory'>(null);
  const [firstPerson,setFirstPerson]=useState(true),[captured,setCaptured]=useState(false);
  const [cursorRelease,setCursorRelease]=useState(0),[filter,setFilter]=useState('');
  const [category,setCategory]=useState<'all'|ScraplineCatalogCategory>('all');
  const [controls,setControls]=useState(()=>readScraplineControls(storage));
  const [capacityTier,setCapacityTier]=useState<number>(1500);
  const pose=useRef<ScraplineConstructionPose|null>(null);
  const captureRelease=()=>setCursorRelease(n=>n+1);
  function openDrawer(next:NonNullable<typeof drawer>){
    if(captured)captureRelease();
    setDrawer(value=>value===next?null:next);
  }
  const [fullscreen,setFullscreen]=useState(false);
  useEffect(()=>{
    const update=()=>setFullscreen(document.fullscreenElement===frame.current);
    document.addEventListener('fullscreenchange',update);
    return ()=>document.removeEventListener('fullscreenchange',update);
  },[]);
  const toggleFullscreen=async()=>{
    try{
      if(document.fullscreenElement===frame.current)await document.exitFullscreen();
      else if(frame.current?.requestFullscreen)await frame.current.requestFullscreen();
      else setStatus('Fullscreen is unavailable in this browser.');
    }catch{setStatus('Fullscreen is unavailable in this window.');}
    viewport.current?.focus({preventScroll:true});
  };
  const [tool,setTool]=useState<Tool>('cube'),[rotation,setRotation]=useState(0),[paint,setPaint]=useState(0);
  const [mirror,setMirror]=useState<readonly ScraplineAxis[]>([]),[selected,setSelected]=useState<ReadonlySet<string>>(()=>new Set());
  const [clipboard,setClipboard]=useState<ReturnType<typeof copyScrapline>>([]),[status,setStatus]=useState('Aim at a face to attach a part.');
  const byCell=useMemo(()=>new Map(editor.now.map(part=>[scraplineKey(part),part])),[editor.now]);
  const design=useMemo(()=>inspectScraplineBlueprint(editor.now),[editor.now]);
  const locked=research?lockedScraplineParts(editor.now,research??EMPTY_RESEARCH):[];
  const canFight=design.combatReady&&design.capacity<=capacityTier&&!locked.length;
  function flipMirror(axis:ScraplineAxis){setMirror(values=>values.includes(axis)?values.filter(a=>a!==axis):[...values,axis]);}
  function cycleHotbar(direction:number){
    if(!direction)return;
    const i=modules.findIndex(m=>tool===m.id);
    setTool(modules[(Math.max(0,i)+Math.sign(direction)+modules.length)%modules.length]!.id);
  }
  const move=(at:ScraplineCell)=>setCursor(withBounds(at));
  const select=(at:ScraplineCell,withShift=false)=>{
    move(at);
    if(withShift){
      const k=scraplineKey(at);
      if(!byCell.has(k)||core(at))return;
      setSelected(old=>{const next=new Set(old);if(next.has(k))next.delete(k);else next.add(k);return next;});
    }
  };
  function apply(next:ScraplineEdit[]) {
    const changed=editScrapline(editor,next);
    if(!changed){setStatus('Edit rejected: keep blocks within bounds and connected to the core.');return;}
    setEditor(changed);setStatus(changed===editor?'No change.':'Blueprint updated.');
  }
  function place(at:ScraplineCell,operation:Tool=tool){
    if(operation==='paint'){
      const sources=selected.size?editor.now.filter(p=>selected.has(scraplineKey(p))):[at];
      const cells=new Set(sources.flatMap(p=>mirroredScraplineEdits({x:p.x,y:p.y,z:p.z,part:null},mirror)).map(scraplineKey));
      const edits=[...cells].flatMap(key=>{
        const old=byCell.get(key);
        return old&&old.paint!==paint?[{x:old.x,y:old.y,z:old.z,part:{...old,paint}}]:[];
      });
      if(!edits.length){setStatus('Aim at a part to paint it, or pick a different color.');return;}
      apply(edits);setStatus(edits.length===1?'Part painted.':edits.length+' parts painted.');return;
    }
    if(core(at)){setStatus('The control core stays in place.');return;}
    const item={...at,part:operation==='remove'?null:{...at,kind:operation,rotation,paint}};
    apply(mirroredScraplineEdits(item,mirror));
  }
  function copy(){
    const items=copyScrapline(editor.now,selected,cursor);
    setClipboard(items);setStatus(items.length?items.length+' parts copied.':'Shift-select connected parts first.');
  }
  function paste(){
    if(!clipboard.length){setStatus('Clipboard is empty.');return;}
    const next=pasteScrapline(editor,clipboard,cursor);
    if(!next){setStatus('Paste must fit without overlapping parts and connect to the core.');return;}
    setEditor(next);setStatus(clipboard.length+' parts pasted.');
  }
  function rotate(axis:ScraplineAxis='y',step=1){
    const picked=editor.now.filter(p=>p.kind!=='core'&&selected.has(scraplineKey(p)));
    if(!picked.length){setRotation(r=>turnScraplineRotation(r,axis,step));return;}
    apply(picked.map(p=>({x:p.x,y:p.y,z:p.z,part:{...p,rotation:turnScraplineRotation(p.rotation,axis,step)}})));
  }
  function save() {
    try {
      if(!blueprintKey||!storage)throw Error();
      const text=serializeScraplineBlueprint(editor.now);if(!text)throw Error();
      storage.setItem(blueprintKey,text);setStatus('Blueprint saved in this browser.');
    }catch{setStatus('Local storage is unavailable. Use Export blueprint.');}
  }
  function download() {
    const text=serializeScraplineBlueprint(editor.now);if(!text){setStatus('Blueprint could not be exported.');return;}
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const a=Object.assign(document.createElement('a'),{href:url,download:'scrapline-blueprint.json'});
    a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    setStatus('Blueprint exported as JSON.');
  }
  function reopen(){
    let next;
    try{next=blueprintKey?parseScraplineBlueprint(storage?.getItem(blueprintKey)??''):null;}catch{}
    if(!next){setStatus('No saved blueprint on this browser.');return;}
    setEditor(old=>({now:next,undo:[...old.undo.slice(-31),old.now],redo:[]}));
    setSelected(new Set());setStatus('Saved blueprint loaded. Undo restores the previous draft.');
  }
  function keyDown(event:KeyboardEvent<HTMLElement>){
    const target=event.target as HTMLElement;
    if(target.closest('input,textarea,select')||event.defaultPrevented)return;
    const k=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
    if(mod&&!event.altKey){
      if(k==='z'){event.preventDefault();setEditor(event.shiftKey?redoScrapline:undoScrapline);}
      if(k==='y'){event.preventDefault();setEditor(redoScrapline);}
      if(k==='c'&&selected.size){event.preventDefault();copy();}
      if(k==='v'&&clipboard.length){event.preventDefault();paste();}
      if(k==='s'){event.preventDefault();save();}
      return;
    }
    if(event.altKey)return;
    if(k==='tab'&&captured){event.preventDefault();openDrawer('inventory');return;}
    const hotkey=modules[k==='0'?9:Number(k)-1];
    if(hotkey&&/^[0-9]$/.test(k)){event.preventDefault();setTool(hotkey.id);return;}
    if(k==='f'&&!event.repeat){event.preventDefault();setTool('pulse');return;}
    if(k==='m'&&!event.repeat){event.preventDefault();flipMirror('x');}
    if((k==='r'||k==='q'||k==='e')&&!event.repeat){
      event.preventDefault();rotate(k==='q'?'x':k==='e'?'z':'y',event.shiftKey?-1:1);
    }
    if(k==='backquote'||event.code==='Backquote'){event.preventDefault();setRotation(0);}
    if(k==='x'&&!event.repeat){event.preventDefault();setTool('remove');}
    if(k==='p'&&!event.repeat){event.preventDefault();setTool('paint');}
    if(target!==viewport.current)return;
    if(k==='pageup'||k==='pagedown'||k.startsWith('arrow')){
      event.preventDefault();
      setHover(null);
      select(withBounds({
        x:cursor.x+Number(k==='arrowright')-Number(k==='arrowleft'),
        y:cursor.y+Number(k==='pageup')-Number(k==='pagedown'),
        z:cursor.z+Number(k==='arrowdown')-Number(k==='arrowup'),
      }),event.shiftKey);
    }
    if(k==='enter'&&!event.repeat){event.preventDefault();event.shiftKey?select(cursor,true):place(cursor);}
    if((k==='delete'||k==='backspace')&&!event.repeat){event.preventDefault();place(cursor,'remove');}
  }
  const brush=firstPerson?hover:hover??cursor;
  const ghost=useMemo(()=>{
    if(!brush||tool==='paint'||tool==='remove'||core(brush)||byCell.has(scraplineKey(brush)))return null;
    const part:ScraplinePart={...brush,kind:tool,paint,rotation};
    const edit={...brush,part};
    return {part,valid:!!editScrapline(editor,mirroredScraplineEdits(edit,mirror))};
  },[brush,byCell,editor,mirror,paint,rotation,tool]);
  function direct(at:ScraplineCell,occupied:ScraplineCell|undefined,pointer?:{button:number;shiftKey:boolean}){
    viewport.current?.focus({preventScroll:true});
    if(pointer?.button===1){
      const own=occupied?byCell.get(scraplineKey(occupied)):undefined;
      if(own&&own.kind!=='core'){setTool(own.kind);setRotation(own.rotation);setPaint(own.paint);}
      return;
    }
    const operation=pointer?.button===2?'remove':tool;
    const aim=operation==='paint'||operation==='remove'||pointer?.shiftKey?occupied??at:at;
    select(aim,pointer?.shiftKey);
    if(pointer?.shiftKey)return;
    if(operation!=='remove'&&operation!=='paint'&&byCell.has(scraplineKey(aim))){
      setStatus('Use a visible face or empty cell to add a part.');return;
    }
    place(aim,operation);
  }
  const start=(mode:'test'|'combat')=>{if(mode==='combat'&&!canFight)return;setHover(null);setCaptured(false);setTestDrive(mode);};
  const drawerButton=(name:NonNullable<typeof drawer>,label:string)=><button type="button" aria-expanded={drawer===name}
    onClick={()=>openDrawer(name)}>{label}</button>;
  const target=byCell.get(scraplineKey(cursor));
  return <div ref={frame} className="sc-workshop-frame" onContextMenu={event=>event.preventDefault()}>
    {testDrive?<ScraplineDriveReview blueprint={editor.now} combat={testDrive==='combat'} onResearchAward={onResearchAward} onExit={()=>setTestDrive(null)}/>:
    <div className="sc-workshop-interaction" onKeyDown={keyDown}>
    <AetherGameStage title="Scrapline" className="sc-workshop" onEscape={()=>{
      if(captured)captureRelease();else if(drawer)setDrawer(null);else if(selected.size)setSelected(new Set());
    }}
    scene={<ScraplineAssemblyView build={editor.now} cursor={hover??cursor} layer={cursor.y} viewportRef={viewport} ghost={ghost} pose={pose} controls={controls} firstPerson={firstPerson}
      cursorRelease={cursorRelease} onWheel={cycleHotbar} onCapture={value=>{setCaptured(value);if(value)viewport.current?.focus({preventScroll:true});}}
      onTogglePerspective={()=>{setHover(null);setCaptured(false);setFirstPerson(old=>!old);}}
      onSelect={(cell,pointer)=>direct(cell,byCell.has(scraplineKey(cell))?cell:undefined,pointer)}
      onFacePick={({cell,adjacent},pointer)=>direct(adjacent,cell,pointer)}
      onHover={(cell,pick)=>setHover(old=>{
        const next=pick&&(tool==='remove'||tool==='paint')?pick.cell:cell;
        return next&&old&&scraplineKey(next)===scraplineKey(old)?old:next;
      })}/>}
    hud={<main className="sc-console">
      <header className="sc-top">
        <div className="sc-identity"><span className="sc-insignia" aria-hidden="true">S</span><div><h1>Scrapline</h1><p>Workshop · Local</p></div></div>
        <div className="sc-readiness" data-ready={canFight}><strong>{locked.length&&design.ready?'Research required':canFight?'Ready to deploy':design.capacity>capacityTier?'Over construction capacity':design.ready&&!design.pulses?'Fit an upright pulse repeater':design.flightReady?'Ready for flight test':'Build in progress'}</strong>
          <span>{editor.now.length} {editor.now.length===1?'part':'parts'} · {design.capacity}/{capacityTier} cap · {fixed(design.mass)} mass</span></div>
        <div className="sc-row sc-actions"><button type="button" onClick={()=>start('test')}>Test drive</button>
          <button type="button" className="sc-action-primary" title={locked.length?'Research in the launch bay: '+locked.map(displayName).join(', '):undefined} disabled={!canFight} onClick={()=>start('combat')}>Enter bot skirmish</button>
          <button type="button" onClick={()=>void toggleFullscreen()}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
          <button type="button" onClick={onExit}>Exit workshop</button></div>
      </header>
      <nav className="sc-drawer-nav sc-row" aria-label="Workshop menus">
        {drawerButton('inventory','Inventory')}{drawerButton('blueprint','Blueprint')}{drawerButton('engineering','Engineering')}{drawerButton('help','Controls')}
      </nav>
      {drawer?<aside className="sc-drawer" aria-label={drawer==='blueprint'?'Blueprint controls':drawer==='engineering'?'Engineering diagnostics':drawer==='inventory'?'Component inventory':'Workshop controls'}>
        {drawer==='inventory'?<>
          <h2>Components</h2>
          <label className="sc-controls-field">Search<input value={filter} onChange={event=>setFilter(event.currentTarget.value)}
            placeholder="Search parts" type="search"/></label>
          <div className="sc-row" aria-label="Component categories">
            <button type="button" aria-pressed={category==='all'} onClick={()=>setCategory('all')}>All</button>
            {scraplineCatalogGroups.map(group=><button type="button" key={group.id} aria-pressed={category===group.id}
              onClick={()=>setCategory(group.id)}>{group.label}</button>)}
          </div>
          <ul className="sc-component-rows">{modules.filter(v=>(category==='all'||category===scraplineCatalog[v.id].category)&&
              (v.label+' '+scraplineCatalog[v.id].summary).toLowerCase().includes(filter.trim().toLowerCase())).map(v=>{
            const info=scraplineCatalog[v.id];
            return <li key={v.id}><button type="button" aria-pressed={tool===v.id} onClick={()=>{setTool(v.id);setDrawer(null);}}>
              <ScraplineCatalogThumbnail kind={v.id} className="sc-catalog-thumb"/>
              <span><strong>{v.label}</strong><small>{info.capacity} cap · {info.mass} mass · {info.occupiedCells} cell</small>
                <small>{info.summary}</small>{research&&lockedScraplineParts([{kind:v.id,x:0,y:0,z:0,rotation:0,paint:0}],research).length?<small>Workshop and practice only until researched.</small>:null}</span>
            </button></li>;
          })}</ul>
        </>:drawer==='blueprint'?<>
          <h2>Blueprint</h2><p>Personal blueprints stay on this browser unless you export them.</p>
          <div className="sc-row">
            <button type="button" onClick={save}>Save locally</button>
            <button type="button" onClick={reopen}>Load saved</button>
            <button type="button" onClick={download}>Export blueprint</button>
            <button type="button" onClick={()=>{setEditor(old=>({now:newScraplineBlueprint(),undo:[...old.undo.slice(-31),old.now],redo:[]}));setSelected(new Set());setClipboard([]);setStatus('Blank blueprint opened. Undo restores the previous draft.');}}>New blank draft</button>
            <label className="sc-import">Import blueprint<input type="file" accept=".json,application/json" onChange={async event=>{
              const input=event.currentTarget,file=input.files?.[0];input.value='';if(!file)return;
              if(file.size>160_000){setStatus('Import is too large.');return;}
              try{
                const next=parseScraplineBlueprint(await file.text());
                if(!next){setStatus('This file is not a valid Scrapline blueprint.');return;}
                setEditor(old=>({now:next,undo:[...old.undo.slice(-31),old.now],redo:[]}));
                setSelected(new Set());setClipboard([]);setStatus('Blueprint imported. Undo restores the previous draft.');
              }catch{setStatus('This blueprint file could not be opened.');}
            }}/></label>
          </div>
        </>:drawer==='engineering'?<>
          <h2>Engineering</h2><p>{design.ready?'Propulsion and power budget checked.':design.flightReady?'Test this airframe in the proving ground. Skirmish currently supports ground builds.':'Fit two ground drive modules, or a thruster and two aerofoils. Check available power.'}</p>
          <dl><dt>Parts</dt><dd>{editor.now.length} / {SCRAPLINE_PART_LIMIT}</dd>
            <dt>Mass</dt><dd>{fixed(design.mass)}</dd>
            <dt>Energy</dt><dd>{design.powerDraw} draw / {design.powerSupply} available</dd>
            <dt>Center of mass</dt><dd>{fixed(design.centerOfMass.x)}, {fixed(design.centerOfMass.y)}, {fixed(design.centerOfMass.z)}</dd>
            <dt>Inertia (estimated)</dt><dd>{fixed(design.inertia.x)} / {fixed(design.inertia.y)} / {fixed(design.inertia.z)}</dd>
            <dt>Drive parts</dt><dd>{design.wheels} wheel · {design.tracks} track · {design.hover} hover</dd>
            <dt>Airframes</dt><dd>{design.wings} aerofoil · {design.thrusters} thruster</dd>
            <dt>Capacity</dt><dd>{design.capacity} / {capacityTier}</dd>
          </dl>
          <label className="sc-controls-field">Local skirmish class <select value={capacityTier} onChange={event=>setCapacityTier(Number(event.currentTarget.value))}>
            {SCRAPLINE_CAPACITY_TIERS.map(t=><option key={t} value={t}>{t.toLocaleString()} capacity</option>)}
          </select></label>
        </>:<>
          <h2>Workshop controls</h2>
          <dl><dt>Build</dt><dd>Look at a face. Left-click attaches, right-click removes, middle-click copies the part. Alt-click selects.</dd>
            <dt>Flight</dt><dd>WASD · Space up · Left Ctrl down · Shift boost · Alt precision. Esc releases mouse.</dd>
            <dt>Hotkeys</dt><dd>Wheel or 1–8 selects parts. Q/R/E turns local X/Y/Z; hold Shift to reverse. Tab opens Inventory.</dd>
            <dt>Orbit</dt><dd>Optional inspection: drag to orbit and scroll to zoom.</dd>
            <dt>Keyboard build</dt><dd>Focus the assembly surface. Arrows move · Page Up/Down changes height · Enter applies · Delete removes.</dd>
            <dt>History</dt><dd>Ctrl/⌘ Z undo · Ctrl/⌘ Shift Z redo · Ctrl/⌘ C / V copy and paste · Ctrl/⌘ S save.</dd>
          </dl>
          {([
            ['speed','Flight speed',2,18,.5],['sensitivity','Mouse sensitivity',.25,3,.05],['repeat','Hold-placement rate (0 = off)',0,14,1],
          ] as const).map(([field,label,min,max,step])=><label key={field} className="sc-controls-field">{label} <output>{controls[field]}</output>
            <input type="range" min={min} max={max} step={step} value={controls[field]} onChange={event=>{
              const next={...controls,[field]:Number(event.currentTarget.value)};
              setControls(next);saveScraplineControls(storage,next);
            }}/></label>)}
        </>}
      </aside>:null}
      <footer className="sc-bottom">
        <div className="sc-build-status"><p role="status">{status}</p>
          <span aria-label="Assembly cursor">Cell {cursor.x}, {cursor.y}, {cursor.z} · {target?displayName(target.kind):'empty'} · {selected.size} selected</span></div>
        <div className="sc-tools-controls sc-row">
          {(['x','y','z'] as const).map(axis=><button type="button" key={axis} aria-pressed={mirror.includes(axis)} onClick={()=>flipMirror(axis)}>Mirror {axis.toUpperCase()}</button>)}
          {(['x','y','z'] as const).map((axis,i)=><button type="button" key={axis} onClick={()=>rotate(axis)}>Turn {axis.toUpperCase()} <kbd>{'QRE'[i]}</kbd></button>)}
          <button type="button" disabled={!editor.undo.length} onClick={()=>setEditor(undoScrapline)}>Undo</button>
          <button type="button" disabled={!editor.redo.length} onClick={()=>setEditor(redoScrapline)}>Redo</button>
          {selected.size?<><button type="button" onClick={copy}>Copy</button><button type="button" onClick={()=>setSelected(new Set())}>Clear selection</button></>:null}
          {clipboard.length?<button type="button" onClick={paste}>Paste</button>:null}
          {tool==='paint'?<div className="sc-paint-swatches" role="group" aria-label="Paint color">
            {SCRAPLINE_PAINTS.map(({name,color},i)=><button type="button" key={name} title={name}
              aria-label={name+' paint'} aria-pressed={paint===i} onClick={()=>setPaint(i)}>
              <span style={{backgroundColor:'#'+color.toString(16).padStart(6,'0')}} aria-hidden="true"/>
            </button>)}
          </div>:null}
        </div>
        <div className="sc-palette" role="group" aria-label="Part library">
          {modules.map((part,index)=><button type="button" className="sc-slot" aria-label={part.label} aria-pressed={tool===part.id} key={part.id} onClick={()=>setTool(part.id)}>
            <kbd>{part.id==='pulse'?'F':(index+1)%10}</kbd><ScraplineCatalogThumbnail kind={part.id} className="sc-hotbar-thumb"/><strong>{part.id==='battery'?'Energy':part.id==='wing'?'Aerofoil':part.id}</strong></button>)}
          <button type="button" className="sc-slot sc-slot-utility" aria-pressed={tool==='remove'} onClick={()=>setTool('remove')}><kbd>X</kbd><span aria-hidden="true">×</span><strong>Remove</strong></button>
          <button type="button" className="sc-slot sc-slot-utility" aria-pressed={tool==='paint'} onClick={()=>setTool('paint')}><kbd>P</kbd><span aria-hidden="true">◈</span><strong>Paint</strong></button>
        </div>
      </footer>
    </main>}/>
    </div>}
  </div>;
}
