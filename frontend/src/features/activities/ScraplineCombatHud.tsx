import './scrapline-combat-hud.css';

type Snapshot={
  x:number;y:number;z:number;yaw:number;speed:number;wheels:number;hover:number;tracks:number;canPivot:boolean;
  wings:number;thrusters:number;altitude:number;airborne:boolean;
  charge:number;capacity:number;topSpeed:number;
};
type Score={player:number;bot:number;time:number;outcome:string|null;signal:string;roundParts:number;botParts:number;ready:number;pulseOnline:boolean};
type Rival={x:number;z:number}|null;
const clock=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const mapCoord=(p:number,extent:number)=>64+Math.max(-1,Math.min(1,p/extent))*54;
function TacticalMap({x,z,yaw,rival,extent}:{x:number;z:number;yaw:number;rival:Rival;extent:number}){
  return <svg className="sc-tactical-map" aria-label="Arena radar" role="img" viewBox="0 0 128 128">
    <defs><pattern id="sc-radar-grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#799aa0" strokeOpacity=".33"/></pattern></defs>
    <rect x="7" y="7" width="114" height="114" fill="url(#sc-radar-grid)" stroke="#66878f" strokeWidth="1"/>
    <path d="M12 12h12m-12 0v12m104-12H104m12 0v12m0 92v-12m0 12h-12m-92 0h12m-12 0v-12" stroke="#aabead" fill="none"/>
    <text x="64" y="15" textAnchor="middle" fill="#cfded4" fontSize="7">N</text>
    {rival?<circle cx={mapCoord(rival.x,extent)} cy={mapCoord(-rival.z,extent)} r="3" fill="#ff755f"/>:null}
    <g transform={`translate(${mapCoord(x,extent)} ${mapCoord(-z,extent)}) rotate(${yaw*180/Math.PI})`}>
      <path d="M0 -7L4 5L0 3L-4 5Z" fill="#ebf3e8" stroke="#121b21" strokeWidth="1"/>
    </g>
  </svg>;
}

export function ScraplineCombatHud({view,score,rival,extent,combat,flightRig,notice,onExit,onRestart,onFault,onRepair}:{
  view:Snapshot;score:Score;rival:Rival;extent:number;combat:boolean;flightRig:boolean;notice:string;
  onExit:()=>void;onRestart:()=>void;onFault:()=>void;onRepair:()=>void;
}){
  const charge=view.capacity>0?Math.max(0,Math.min(1,view.charge/view.capacity)):0;
  return <div className="sc-combat-hud">
    <div className="sc-combat-top">
      <div className="sc-combat-banner">
        <small>{combat?'SOLO SKIRMISH':'PRACTICE'}</small><strong>{combat?'Red Basin':'Proving ground'}</strong>
      </div>
      {combat?<div className="sc-combat-score" aria-label="Skirmish score"><b>{score.player}</b><time>{clock(score.time)}</time><b>{score.bot}</b></div>:null}
      <button type="button" onClick={onExit}>Return to workshop <kbd>ESC</kbd></button>
    </div>
    {combat?<div className="sc-combat-reticle" aria-hidden="true"><i/><i/><i/><i/></div>:null}
    {combat&&score.outcome?<section className="sc-combat-result" aria-label="Match results">
      <small>SKIRMISH COMPLETE</small>
      <h2>{score.outcome==='player'?'Victory':score.outcome==='bot'?'Defeat':'Draw'}</h2>
      <p>{score.player} : {score.bot} · Modules knocked out</p>
      <div><button type="button" onClick={onRestart}>Play again</button><button type="button" onClick={onExit}>Return to workshop</button></div>
    </section>:null}
    <div className="sc-combat-bottom">
      <div className="sc-combat-vehicle">
        <div className="sc-combat-speed"><output aria-label="Speed">{Math.round(view.speed*3.6)}</output> <span>KM/H</span></div>
        <div className="sc-combat-energy">
          <small>ENERGY</small><meter aria-label="Energy" min={0} max={1} value={charge}/><span>{Math.round(charge*100)}%</span>
        </div>
        {flightRig?<p><output aria-label="Altitude">{view.altitude.toFixed(1)}</output> m AGL · {view.airborne?'Airborne':'Grounded'}</p>:null}
        <p>{flightRig?`${view.wings} aerofoil · ${view.thrusters} thruster`:view.tracks?`${view.tracks} tracks · ${view.canPivot?'pivot ready':'pivot unavailable'}`:`${view.wheels} wheels · ${view.hover} hover`}{combat?` · ${score.roundParts} parts online`:''}</p>
      </div>
      <div className="sc-combat-controls">
        {combat?<>
          <div className="sc-combat-pulse"><kbd>F</kbd><strong>{score.pulseOnline?'Pulse':'Repeater offline'}</strong>{score.pulseOnline?<meter aria-label="Pulse cooldown" min={0} max={1} value={score.ready}/>:null}</div>
          <span className="sc-combat-event" aria-label="Last pulse">{score.signal}</span>
        </>:<div className="sc-combat-tools">
          <button type="button" onClick={onFault}>Simulate drive failure</button>
          <button type="button" onClick={onRepair}>Repair test craft</button>
        </div>}
        <span role="status">{notice}</span>
      </div>
      <TacticalMap x={view.x} z={view.z} yaw={view.yaw} rival={rival} extent={extent}/>
    </div>
  </div>;
}
