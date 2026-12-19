import { RELAY_COMBAT_SLOTS, type RelayCombatKit } from './relayEquipmentKeys';
import { taggerName, type Tagger } from './relayModels';
import RelayLoading from './RelayLoading';

export type MatchHud = {ember:number;frost:number;seconds:number;waiting?:boolean;round?:number;living?:readonly [number,number]};

export function RoundTime({ seconds }: { seconds: number }) {
  const remaining = Math.max(0, Math.ceil(seconds));
  const formatted = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  return <time className="tc-relay-timer" data-low={remaining <= 10} dateTime={'PT' + remaining + 'S'}
    aria-label={remaining + ' seconds remaining'}>{formatted}</time>;
}

export function PracticeHud({hit,total,seconds}:{hit:number;total:number;seconds:number}){
  return <div className="tc-relay-score is-solo" aria-label="Score and time">
    <div><span className="tc-relay-score-label">Practice</span><strong>{hit}/{total} targets</strong></div>
    <div className="tc-relay-targets" data-many={total>8||undefined} aria-hidden="true">
      {Array.from({length:total},(_,i)=><span key={i} data-tagged={i<hit}/>)}
    </div>
    <RoundTime seconds={seconds} />
  </div>;
}

export function VersusHud({score}:{score:MatchHud|null}){
  if(!score||score.waiting)return <RelayLoading compact stage={score ? "staging" : "sync"} />;
  return <div className="tc-relay-score is-versus" aria-label="Match score and time">
    <div className="tc-relay-score-team" data-team="ember"><span className="tc-relay-score-label">Ember</span><strong>{score.ember}</strong>
      {score.living?<span className="tc-relay-alive">{score.living[0]} alive</span>:null}</div>
    <div className="tc-relay-round-clock">{score.round?<span className="tc-relay-score-round">Round {score.round}</span>:null}<RoundTime seconds={score.seconds}/></div>
    <div className="tc-relay-score-team" data-team="frost"><span className="tc-relay-score-label">Frost</span><strong>{score.frost}</strong>
      {score.living?<span className="tc-relay-alive">{score.living[1]} alive</span>:null}</div>
  </div>;
}

export function rechargeSegments(remainingMs: number, cycleMs: number) {
  if (!Number.isFinite(remainingMs) || !Number.isFinite(cycleMs) || remainingMs < 0 || cycleMs < 0) return null;
  if (remainingMs === 0) return 5;
  if (cycleMs === 0) return null;
  return Math.floor(Math.max(0, 1 - remainingMs / cycleMs) * 5);
}

const labels={primary:'Primary',secondary:'Sidearm',melee:'Melee'} as const;
function SlotIcon({slot}:{slot:keyof RelayCombatKit}){
  return <svg viewBox="0 0 32 16" aria-hidden="true" focusable="false">
    <path d={slot==='primary'?'M2 5h23l2-1h4v3h-5l-7 2-1 5h-4l-1-5H7l-4 3H1z':slot==='secondary'?'M6 3h22v5H16l-2 6H8l1-6H6z':'m4 12 4-4 2 .3L21 2h8l-3 5-13 5-1 2-5 1z'}/>
  </svg>;
}
export function RelayEquipmentHud({name,support,integrity,energy,range,kit,active,onPick,credits}:{
  name:string; support?:string; range?:string; integrity:number|'intact'|'down'|null; energy:number|null;
  kit?:RelayCombatKit; active?:Tagger; onPick?:(item:Tagger)=>void; credits?:number;
}){
  const charge=energy===null?'Unavailable':energy===5?'Ready':'Recharging';
  const critical=typeof integrity==='number'&&integrity>0&&integrity<=25;
  return <section className="tc-relay-loadout-hud" aria-label="Player and equipment status">
    {integrity!==null||support?<div className="tc-relay-vitals">
      {integrity!==null?<div className="tc-relay-integrity" data-down={integrity==='down'||integrity===0} data-critical={critical||undefined}>
        <span>Integrity</span><strong>{typeof integrity==='number'?(integrity===0?'Down · 0%':`${integrity}%`):integrity==='down'?'Down':'Intact'}</strong>
        {critical?<small>Critical</small>:null}
      </div>:null}
      {support?<small>{support}</small>:null}
    </div>:null}
    {credits!==undefined?<span className="tc-relay-credits" aria-label={credits+' credits'}>{credits.toLocaleString()} CR</span>:null}
    <div className="tc-relay-slot-stack">
      {kit?<ol aria-label="Equipment slots">{RELAY_COMBAT_SLOTS.map((slot,i)=>{
        const id=kit[slot],picked=id===active;
        const entry=<><kbd>{i+1}</kbd><SlotIcon slot={slot}/><span><small>{labels[slot]}</small><b>{taggerName[id]}</b></span></>;
        return <li key={slot} data-equipped={picked}>
          {onPick?<button type="button" aria-label={labels[slot]+': '+taggerName[id]} aria-pressed={picked} onClick={()=>onPick(id)}>{entry}</button>:
            <div aria-current={picked?'true':undefined}>{entry}</div>}
        </li>;
      })}</ol>:<strong className="tc-relay-single-gear">{name}</strong>}
      <div className="tc-relay-charge"><span>{charge}</span>{range?<span>{range}</span>:null}{energy!==null?
        <span className="tc-relay-energy" aria-hidden="true">{Array.from({length:5},(_,i)=><i key={i} data-filled={i<energy}/>)}</span>:null}</div>
    </div>
  </section>;
}
