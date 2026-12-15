import {useId} from 'react';
import {Button} from '../../ui/primitives';
import {type SignalOutcome, type signalView} from './relaySignalMission';
import './relay-round-results.css';

type View=ReturnType<typeof signalView>;
const time=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
export function RelaySignalHud({view,seconds,arm}:{view:View;seconds:number;arm:()=>void}){
  const arrow=view.bearing===0?'↑':Math.abs(view.bearing)===6?'↓':view.bearing>0?'→':'←';
  const action=view.stage<2?'Link station':'Extract';
  return <section className="tc-relay-score is-solo tc-relay-signal" aria-label="Signal Recovery objective">
    <div><small className="tc-relay-score-label">Signal Recovery · {Math.min(3,view.stage+1)}/3</small>
      <strong>{view.name}</strong>
      {view.charging?<span className="tc-relay-signal-state" role="status">Hold position · {view.progress}%</span>:
        <span className="tc-relay-signal-state">{view.ready?'In range':<><span aria-hidden="true">{arrow} </span>
          {view.bearing===0?'Ahead':Math.abs(view.bearing)===6?'Behind':view.bearing>0?'Right':'Left'} · {view.metres}m</>}</span>}
      {view.exposed?<span className="tc-relay-signal-state" role="status">Interference · find cover or disable the drone</span>:null}
    </div>
    {view.ready?<button className="tc-relay-signal-act" type="button" onClick={arm}>{action} <kbd>E</kbd></button>:null}
    <time className="tc-relay-timer" data-low={seconds<=10} dateTime={'PT'+seconds+'S'} aria-label={seconds+' seconds remaining'}>{time(seconds)}</time>
  </section>;
}
const results:Record<SignalOutcome,string>={recovered:'Signal recovered',timeout:'Extraction window closed',interference:'Suit signal lost'};
export function RelaySignalResults({view,seconds,replay,exit}:{view:View;seconds:number;replay?:()=>void;exit:()=>void}){
  const id=useId();
  return <section className="tc-relay-results" aria-labelledby={id}>
    <header><p className="tc-relay-results-kicker">Signal Recovery · Ember Yard</p>
      <div role="status"><h2 id={id}>{results[view.outcome??'timeout']}</h2></div></header>
    <dl className="tc-relay-result-stats">
      <div><dt>Uplinks recovered</dt><dd>{Math.min(2,view.stage)} <span>of 2</span></dd></div>
      <div><dt>Time remaining</dt><dd>{time(seconds)}</dd></div>
      <div><dt>Integrity</dt><dd>{view.integrity}%</dd></div>
    </dl>
    <div className="tc-relay-result-actions">
      {replay?<Button onClick={replay}>{view.outcome==='recovered'?'Replay mission':'Retry mission'}</Button>:null}
      <Button tone="quiet" onClick={exit}>Back to main menu</Button>
    </div>
  </section>;
}
