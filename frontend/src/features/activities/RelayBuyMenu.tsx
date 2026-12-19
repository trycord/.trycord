import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { loadoutProfile, relayRangeLabel } from './relayLoadouts';
import { taggerName, type Tagger } from './relayModels';
import { drawRelayWeaponPreview } from './relayWeaponPreviewRenderer';
import { nextRelayEquipment, relayEquipmentKey, RELAY_SLOTS, relayLegacyGear } from './relayEquipmentKeys';
import { RoundTime } from './RelayHud';
import './relay-tactical.css';

export default function RelayBuyMenu({round,seconds,credits,equipped,prices,pending,error,buy,collapsed,onToggle,onLeave,frost=false}:{
  round:number;seconds:number;credits:number;equipped:Tagger;prices:Partial<Record<Tagger,number>>;
  pending:boolean;error:string;buy:(id:Tagger)=>void;collapsed:boolean;onToggle:()=>void;onLeave:()=>void;frost?:boolean;
}){
  const [picked,setPicked]=useState(equipped);
  const lastWheel=useRef(-Infinity);
  const nav=useRef<HTMLButtonElement>(null);
  const root=useRef<HTMLElement>(null);
  useEffect(()=>{
    const tick=requestAnimationFrame(()=>{
      if(root.current?.contains(document.activeElement)||document.activeElement===document.body)nav.current?.focus({preventScroll:true});
    });
    return ()=>cancelAnimationFrame(tick);
  },[collapsed]);
  const image=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(collapsed)return;
    const frame=requestAnimationFrame(()=>{
      const view=image.current;
      if(!view)return;
      const ctx=view.getContext('2d');
      if(ctx)drawRelayWeaponPreview(ctx,picked,view.width,view.height,{yaw:-.45,pitch:.16},frost);
    });
    return ()=>cancelAnimationFrame(frame);
  },[picked,collapsed,frost]);
  const profile=loadoutProfile(picked);
  const change=(prices[picked]??Infinity)-(prices[equipped]??0);
  const canBuy=!pending&&relayLegacyGear(picked)&&picked!==equipped&&change<=credits;
  function keyboard(event:KeyboardEvent<HTMLElement>){
    if(event.ctrlKey||event.altKey||event.metaKey||event.repeat)return;
    const key=event.key;
    if(key==='Escape'&&!collapsed){event.preventDefault();event.stopPropagation();onToggle();return;}
    if(collapsed)return;
    if(key==='ArrowDown'||key==='ArrowUp'){
      event.preventDefault();
      setPicked(prior=>nextRelayEquipment(prior,key==='ArrowDown'?1:-1));
      return;
    }
    const slot=relayEquipmentKey(key);
    if(slot){event.preventDefault();setPicked(slot);return;}
    // Enter still activates a focused button normally. It accepts a keyboard
    // preview only when focus is on one of the catalog choices.
    if(key==='Enter'&&(event.target as HTMLElement).closest('[data-buy-choice]')){
      event.preventDefault();
      if(canBuy)buy(picked);
    }
  }
  return <section ref={root} className={'tc-round-buy'+(collapsed?' is-collapsed':'')} aria-label="Round Tag buy menu" onKeyDown={keyboard}>
    <div className="tc-round-buy-content">
      <header className="tc-tactical-buy-head">
        <div><p className="tc-tactical-kicker">Round {round} · Equipment</p><h2>{collapsed?'Buy window open':'Buy gear'}</h2></div>
        <div className="tc-tactical-buy-count"><RoundTime seconds={seconds}/><strong>{credits} CR</strong></div>
      </header>
      <button ref={nav} type="button" className="tc-game-menu-action tc-tactical-toggle" aria-keyshortcuts="B" onClick={onToggle}>{collapsed?'Open buy menu':'Close buy menu'} <kbd>B</kbd></button>
      {!collapsed?<><div className="tc-tactical-buy-layout">
        <div className="tc-tactical-catalog" aria-label="Gear choices" onWheel={event=>{
          if(event.ctrlKey||event.metaKey||!event.deltaY||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
          const now=performance.now(),quiet=now-lastWheel.current>135;lastWheel.current=now;
          if(quiet)setPicked(prior=>nextRelayEquipment(prior,event.deltaY));
        }}>
        {RELAY_SLOTS.map((id,i)=>{
          const net=(prices[id]??Infinity)-(prices[equipped]??0);
          const shortage=Math.max(0,net-credits);
          return <button type="button" key={id} data-buy-choice={id} aria-pressed={id===picked} data-affordable={!shortage}
            className="tc-game-menu-action tc-tactical-choice" onClick={()=>setPicked(id)}>
            <kbd>{i+1}</kbd>
            <span>{taggerName[id]}{id===equipped?<small>Equipped</small>:shortage?<small>Need {shortage} more CR</small>:null}</span>
            <b>{id===equipped?'Equipped':net<0?`+${-net} CR back`:`${net} CR`}</b>
          </button>;
        })}</div>
        <section className="tc-tactical-preview" aria-label="Gear preview">
          <p className="tc-tactical-kicker">Selected gear</p><h3>{taggerName[picked]}</h3>
          <canvas className="tc-tactical-gear-image" ref={image} width={480} height={150} role="img" aria-label={taggerName[picked]+' preview'}/>
          <dl><div><dt>Range</dt><dd>{relayRangeLabel(picked)}</dd></div><div><dt>Charge cycle</dt><dd>{profile.cycleMs} ms</dd></div></dl>
          <p role="status">{credits} credits · {taggerName[equipped]} equipped</p>
          <button type="button" className="tc-game-menu-action is-primary" disabled={!canBuy} onClick={()=>buy(picked)}>
            {pending?'Confirming…':picked===equipped?'Already equipped':change>credits?'Not enough credits':change<0?`Equip · refund ${-change} CR`:`Buy ${taggerName[picked]} · ${change} CR`}
          </button>
          {error?<p role="alert">{error}</p>:null}
        </section>
      </div><footer><span><kbd>1–5</kbd> or scroll to preview</span><button type="button" className="tc-game-menu-action" onClick={onLeave}>Back to Relay lobby</button></footer></>:null}
    </div>
  </section>;
}
