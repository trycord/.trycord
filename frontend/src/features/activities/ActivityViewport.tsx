import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './activity-viewport.css';

const NativeDisplay = createContext({ available:false, native:false, toggle:async()=>{} });
export function useActivityNativeDisplay() { return useContext(NativeDisplay); }
/** Render this inside a game's own settings, menu, or lobby. */
export function ActivityNativeDisplayButton() {
  const {available,native,toggle}=useActivityNativeDisplay();
  return available?<button type="button" onClick={()=>void toggle()}>{native?'Exit browser fullscreen':'Browser fullscreen'}</button>:null;
}


const focusable = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Keep the app and voice session mounted while the current game takes the viewport. */
export function ActivityViewport({title,children}:{title:string;children:ReactNode}) {
  const panel=useRef<HTMLElement>(null);
  const [native,setNative]=useState(false),[available,setAvailable]=useState(false);
  useEffect(()=>{
    const target=panel.current;
    if(!target)return;
    const doc=target.ownerDocument, prior=doc.activeElement;
    const sync=()=>setNative(doc.fullscreenElement===target);
    setAvailable(!!doc.fullscreenEnabled&&typeof target.requestFullscreen==='function');
    sync();
    doc.addEventListener('fullscreenchange',sync);
    if(!target.contains(prior))target.focus({preventScroll:true});
    return ()=>{
      doc.removeEventListener('fullscreenchange',sync);
      if(doc.fullscreenElement===target)void doc.exitFullscreen?.().catch(()=>{});
      if(prior instanceof HTMLElement&&prior.isConnected)prior.focus({preventScroll:true});
    };
  },[]);
  const toggle=async()=>{
    const target=panel.current;
    if(!target)return;
    const doc=target.ownerDocument;
    try{
      if(doc.fullscreenElement===target)await doc.exitFullscreen();
      else if(!doc.fullscreenElement)await target.requestFullscreen();
    }catch{ /* CSS stage stays fullscreen when browser policy denies native mode. */ }
  };
  if(typeof document==='undefined')return null;
  return createPortal(<section ref={panel} className="tc-activity-viewport" role="dialog" aria-modal="true" aria-label={title+' game viewport'} tabIndex={-1}
    onKeyDown={event=>{
      if(event.key!=='Tab'||event.defaultPrevented)return;
      const visible=Array.from(event.currentTarget.querySelectorAll<HTMLElement>(focusable)).filter(node=>node.tabIndex>=0&&node.getClientRects().length&&!node.closest('[inert],[hidden]'));
      const first=visible[0],last=visible.at(-1),selected=event.currentTarget.ownerDocument.activeElement;
      if(!first||!last){event.preventDefault();return;}
      if(event.shiftKey&&(selected===first||selected===event.currentTarget)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&selected===last){event.preventDefault();first.focus();}
    }}>
    <NativeDisplay.Provider value={{available,native,toggle}}>
      <div className="tc-activity-viewport-content">{children}</div>
    </NativeDisplay.Provider>
  </section>,document.body);
}
