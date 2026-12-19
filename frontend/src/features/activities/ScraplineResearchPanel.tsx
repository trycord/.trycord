import {useState} from 'react';
import {SCRAPLINE_RESEARCH,type ResearchId,type ScraplineResearch} from './scraplineResearch';
import {ScraplineCatalogThumbnail} from './ScraplineCatalogThumbnail';
import './scrapline-research.css';

export default function ScraplineResearchPanel({state,onUnlock}:{state:ScraplineResearch;onUnlock:(id:ResearchId)=>void}){
  const [picked,setPicked]=useState<ResearchId>('traction');
  const links={traction:[38,39],hover:[24,65],airflow:[62,39],impulse:[76,65]} as const;
  return <div className="sc-research">
    <div className="sc-research-header"><span>ASSEMBLY DIVISION / R&amp;D</span><strong aria-live="polite">{state.points} RP</strong></div>
    <p>Complete a skirmish or certify a build at the proving ground to earn research. All parts stay open in the Workshop and in practice.</p>
    <div className="sc-research-map" aria-label="Technology map">
      <svg viewBox="0 0 100 90" preserveAspectRatio="none" aria-hidden="true">
        <path className="ground" d="M50 13L38 39M50 13L24 65"/>
        <path className="flight" d="M50 13L62 39L76 65"/>
      </svg>
      <span className="sc-map-branch left">GROUND</span><span className="sc-map-branch right">FLIGHT</span>
      <div className="sc-research-hex root" style={{left:'50%',top:'14.44%'}}><span>START</span></div>
      {SCRAPLINE_RESEARCH.map(node=>{
        const ready=state.points>=node.cost&&node.requires.every(dep=>state.learned.includes(dep));
        const locked=state.learned.includes(node.id)?'researched':ready?'available':'locked';
        const [x,y]=links[node.id];
        return <button key={node.id} type="button" className={'sc-research-hex '+node.branch.toLowerCase()}
          data-state={locked} style={{left:x+'%',top:(y/90*100)+'%'}}
          aria-label={'Inspect '+node.label+' · '+locked} aria-pressed={picked===node.id}
          onClick={()=>setPicked(node.id)}>
          <ScraplineCatalogThumbnail kind={node.part}/>
          <span>{node.label}</span>
        </button>;
      })}
    </div>
    <div className="sc-research-paths">{(['Ground','Flight'] as const).map(branch=><section key={branch} aria-label={branch+' research'}>
      <h3>{branch} systems</h3>
      {SCRAPLINE_RESEARCH.filter(node=>node.branch===branch).map(node=>{
        const learned=state.learned.includes(node.id);
        const missing=node.requires.find(dep=>!state.learned.includes(dep));
        const needed=SCRAPLINE_RESEARCH.find(dep=>dep.id===missing)?.label;
        return <article key={node.id} className="sc-research-node" data-learned={learned} data-requires={node.requires.length!==0} data-selected={picked===node.id}>
          <div className="sc-research-part"><ScraplineCatalogThumbnail kind={node.part}/><div><h4>{node.label}</h4>
            <small>{node.branch==='Flight'?'Hybrid skirmish permit':'Local skirmish permit'}</small></div></div>
          <p>{node.description}</p>
          <button type="button" disabled={learned||!!needed||state.points<node.cost} aria-label={learned?node.label+' researched':'Research '+node.label} onClick={()=>onUnlock(node.id)}>
            {learned?'Researched':needed?'Requires '+needed:'Research · '+node.cost+' RP'}</button>
        </article>;
      })}
    </section>)}</div>
    <div className="sc-research-cert">One-time certifications: 15 km/h on the ground · 1 m above ground in flight.</div>
  </div>;
}
