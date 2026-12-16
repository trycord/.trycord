import { ActivityNativeDisplayButton } from './ActivityViewport';
import {ActivitySoundToggle,useClientTurnAudio} from './clientTurnAudio';
import {useState,type FormEvent} from 'react';
import {ACTION_DESCRIPTIONS,SCENARIO_CHOICES,SCENARIO_ID,STATION_ACTIONS,advanceScenario,createScenario,loadScenario,projectScenario,saveScenario,
  type EchoAction,type PrismAction,type ScenarioId,type ScenarioState,type Station} from '../../../../backend/src/services/activities/containment/scenario.mjs';
import './containment-activity.css';

const phases={balance:'Bring the signal into band',weave:'Rebuild the lattice',hold:'Hold coherence'};
const bands=['#6ed3c9','#a4a8f4','#e0b56d','#ee9376'];
const staffing:Record<string,Station[]>={prism:['prism'],echo:['echo'],both:['prism','echo'],observe:[]};
export default function ContainmentActivity({saveKey,onExit}:{saveKey:string;onExit:()=>void}) {
  const [scenario,setScenario]=useState<ScenarioState|null>(null);
  const [menu,setMenu]=useState(true);
  const [seed,setSeed]=useState(42);
  const [selected,setSelected]=useState<ScenarioId>(SCENARIO_ID);
  const [roles,setRoles]=useState('prism');
  const [prism,setPrism]=useState<PrismAction>('wait');
  const [echo,setEcho]=useState<EchoAction>('wait');
  const [notice,setNotice]=useState('');
  const [hasSave,setHasSave]=useState(()=>{try{return !!localStorage.getItem(saveKey);}catch{return false;}});
  const view=scenario?projectScenario(scenario):null;
  const audio=useClientTurnAudio('containment',!menu&&!!view);
  const shown=menu||!view?createScenario({seed:0,scenario:selected}):view;
  const chamber=SCENARIO_CHOICES[shown.scenario];
  const measures=[shown.glow,shown.dissonance,shown.lattice,shown.fracture];
  const setPlay=(state:ScenarioState)=>{setScenario(state);setMenu(false);setPrism('wait');setEcho('wait');setNotice('');};
  function begin(event:FormEvent){
    event.preventDefault();
    try { setPlay(createScenario({seed,staffed:staffing[roles],scenario:selected})); }
    catch { setNotice('Choose a whole number seed between 0 and 4,294,967,295.'); }
  }
  function advance(){
    if(!scenario)return;
    const result=advanceScenario(scenario,{...(scenario.staffed.includes('prism')?{prism}:{}),...(scenario.staffed.includes('echo')?{echo}:{})});
    if(result.ok){setScenario(result.state);setNotice('');const outcome=result.state.result;audio.play(outcome==='won'?'win':outcome==='lost'?'loss':'turn');}
    else setNotice('Select a valid action at each staffed station.');
  }
  function save() {
    if(!scenario)return;
    try{localStorage.setItem(saveKey,JSON.stringify(saveScenario(scenario)));setHasSave(true);setNotice('Saved on this device.');}
    catch{setNotice('This device could not save the scenario.');}
  }
  function load() {
    try{const item=localStorage.getItem(saveKey);if(!item)throw new Error();setPlay(loadScenario(JSON.parse(item)));}
    catch{setNotice('The device save could not be loaded.');}
  }
  return <section className="tc-containment" aria-label="Containment activity">
    <div className="tc-containment-chamber">
      <svg viewBox="0 0 760 260" role="img" aria-label="Live lattice coherence display">
        <defs><pattern id="tc-containment-grid" width="38" height="26" patternUnits="userSpaceOnUse"><path d="M38 0H0V26" fill="none" stroke="#26403b" strokeWidth="1"/></pattern></defs>
        <rect width="760" height="260" fill="url(#tc-containment-grid)"/>
        {[0,1,2,3].map(i=>{
          const sign=i%2===0?1:-1,r=24+measures[i]!*.69;
          const points=Array.from({length:7},(_,j)=>{
            const a=j*2*Math.PI/6+sign*shown.round*.10+i*.29;
            return (380+Math.cos(a)*r*1.72)+','+(130+Math.sin(a)*r);
          });
          return <polyline key={i} points={points.join(' ')} fill="none" stroke={bands[i]} strokeWidth={2+(i===2?3:0)} opacity={.57+measures[i]!* .004}/>;
        })}
        <path d="M140 130H260m240 0h120M380 16v35m0 158v35" fill="none" stroke="#93b9aa" strokeDasharray="3 7"/>
        <circle cx="380" cy="130" r={8+measures[2]!*.10} fill={measures[3]!>68?'#ed9378':'#a9e3ce'}/>
      </svg>
      <span>CHAMBER {chamber.chamber} / {chamber.name.toUpperCase()}</span>
    </div>
    {menu||!view?<div className="tc-containment-console">
      <h2>Containment</h2><p>Work the Prism and Echo stations to steady a fictional signal lattice.</p>
      <p id="containment-scenario-description">{chamber.description}</p>
      <form onSubmit={begin} className="tc-containment-actions">
        <label>Scenario<select aria-describedby="containment-scenario-description" value={selected} onChange={event=>setSelected(event.currentTarget.value as ScenarioId)}>
          {Object.entries(SCENARIO_CHOICES).map(([id,choice])=><option key={id} value={id}>{choice.name}</option>)}
        </select></label>
        <label>Scenario seed<input type="number" value={seed} min={0} max={4294967295} required onChange={event=>setSeed(event.currentTarget.valueAsNumber)}/></label>
        <label>Crew assignment<select value={roles} onChange={event=>setRoles(event.currentTarget.value)}>
          <option value="prism">Operate Prism · crew handles Echo</option><option value="echo">Operate Echo · crew handles Prism</option>
          <option value="both">Operate both stations</option><option value="observe">Observe crew only</option>
        </select></label>
        <button type="submit">{scenario?'Start a new scenario':'Start scenario'}</button>
      </form>
      <div className="tc-containment-actions">
        {scenario?<button type="button" onClick={()=>setMenu(false)}>Resume</button>:null}
        {hasSave?<button type="button" onClick={load}>Load local save</button>:null}
        <ActivityNativeDisplayButton />
        <button type="button" onClick={onExit}>Return to Trycord</button>
      </div>
      {notice?<p role="status">{notice}</p>:null}
    </div>:<div className="tc-containment-console">
      <header><div><h2>{view.result==='won'?'Lattice stabilized':view.result==='lost'?'Containment lost':phases[view.phase]}</h2>
        <p>Round {view.round} · {view.remainingRounds} remaining · {view.goal.current} / {view.goal.target} {view.goal.measure}</p></div>
        <div className="tc-containment-actions"><ActivitySoundToggle audio={audio}/><button type="button" onClick={save}>Save</button><button type="button" onClick={()=>setMenu(true)}>Menu</button></div>
      </header>
      <dl className="tc-containment-meters">{['Glow','Dissonance','Lattice','Fracture'].map((name,i)=><div key={name}><dt>{name}</dt><dd>
        <meter aria-label={name} min={0} max={100} value={measures[i]} /> {measures[i]}</dd></div>)}</dl>
      {view.forecast?<p>Next disturbance: Glow {view.forecast.glow>0?'+':''}{view.forecast.glow}, Dissonance {view.forecast.dissonance>0?'+':''}{view.forecast.dissonance}. Safe band: Glow {view.balanceBand.glowMin}–{view.balanceBand.glowMax}, Dissonance {view.balanceBand.dissonanceMax} or less.</p>:null}
      {view.result==='running'?<div className="tc-containment-actions">
        {view.staffed.includes('prism')?<label>Prism<select value={prism} onChange={event=>setPrism(event.currentTarget.value as PrismAction)}>
          {STATION_ACTIONS.prism.map(action=><option key={action}>{action}</option>)}</select><small>{ACTION_DESCRIPTIONS.prism[prism]}</small></label>:<p>Prism: crew controlled</p>}
        {view.staffed.includes('echo')?<label>Echo<select value={echo} onChange={event=>setEcho(event.currentTarget.value as EchoAction)}>
          {STATION_ACTIONS.echo.map(action=><option key={action}>{action}</option>)}</select><small>{ACTION_DESCRIPTIONS.echo[echo]}</small></label>:<p>Echo: crew controlled</p>}
        <button type="button" onClick={advance}>Resolve round</button>
      </div>:null}
      {notice?<p role="status">{notice}</p>:null}
      {view.report.length?<details open><summary>Chamber report</summary><ul>{view.report.map((row,i)=><li key={row.code+i}>{row.text}</li>)}</ul></details>:null}
    </div>}
  </section>;
}
