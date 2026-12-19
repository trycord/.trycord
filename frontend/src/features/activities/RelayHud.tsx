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

export function RelayEquipmentHud({name, support, integrity, energy, range}: {
  name:string; support?:string; range?:string; integrity:number|'intact'|'down'|null; energy:number|null;
}) {
  const charge = energy===null ? 'Unavailable' : energy===5 ? 'Ready' : 'Recharging';
  const critical=typeof integrity==='number'&&integrity>0&&integrity<=25;
  return <section className="tc-relay-loadout-hud" aria-label="Player and equipment status">
    <strong>{name}</strong>{support ? <small>{support}</small> : null}
    <dl>
      {integrity!==null ? <><dt>Integrity</dt><dd className="tc-relay-integrity" data-down={integrity==='down'||integrity===0} data-critical={critical||undefined}>{typeof integrity==='number'?(integrity===0?'Down · 0%':`${integrity}%`):integrity==='down'?'Down':'Intact'}{critical?<strong className="tc-relay-critical">Critical</strong>:null}</dd></> : null}
      {range?<><dt>Range</dt><dd>{range}</dd></>:null}
      <dt>Energy</dt><dd><span>{charge}</span>{energy!==null ?
        <span className="tc-relay-energy" aria-hidden="true">
          {Array.from({length:5},(_,i)=><i key={i} data-filled={i<energy}/>)}
        </span> : null}</dd>
    </dl>
  </section>;
}
