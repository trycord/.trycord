import { useEffect, useState } from 'react';

type InputMode = 'touch' | 'mouse';
const coarsePrimary = '(pointer: coarse)';
const finePointer = '(any-pointer: fine)';
const portraitQuery = '(orientation: portrait)';

export function defaultClientInput(coarse: boolean, fine: boolean, touchPoints: number): InputMode {
  return coarse || (touchPoints > 0 && !fine) ? 'touch' : 'mouse';
}

function read() {
  if (typeof window === 'undefined') return {mode:'mouse' as InputMode,portrait:false};
  return {
    mode:defaultClientInput(!!window.matchMedia?.(coarsePrimary).matches,
      !!window.matchMedia?.(finePointer).matches, window.navigator.maxTouchPoints ?? 0),
    portrait:window.matchMedia?.(portraitQuery).matches ?? window.innerHeight > window.innerWidth,
  };
}

export function useClientInput(selector?: string) {
  const [capability,setCapability] = useState(read);
  const [latest,setLatest] = useState<InputMode|null>(null);
  function trackPointer(event: {pointerType: string}) {
    if (event.pointerType==='touch'||event.pointerType==='pen') setLatest('touch');
    else if (event.pointerType==='mouse') setLatest('mouse');
  }
  useEffect(()=>{
    const queries=[coarsePrimary,finePointer,portraitQuery].map(query=>window.matchMedia?.(query));
    const refresh=()=>setCapability(read());
    const pointerDown=(event: globalThis.PointerEvent)=>{
      if(selector&&event.target instanceof Element&&event.target.closest(selector)) trackPointer(event);
    };
    queries.forEach(query=>query?.addEventListener?.('change',refresh));
    window.addEventListener('resize',refresh);
    if(selector)window.addEventListener('pointerdown',pointerDown,true);
    return ()=>{
      queries.forEach(query=>query?.removeEventListener?.('change',refresh));
      window.removeEventListener('resize',refresh);
      if(selector)window.removeEventListener('pointerdown',pointerDown,true);
    };
  },[selector]);
  return {touch:(latest??capability.mode)==='touch',portrait:capability.portrait,trackPointer};
}
