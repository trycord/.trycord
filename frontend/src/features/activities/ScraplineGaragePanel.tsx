import {useEffect,useState} from 'react';
import {SCRAPLINE_GARAGE_LIMIT,SCRAPLINE_ORIGINAL_SLOT,type ScraplineGarage,type ScraplineGarageChange} from './scraplineGarage';
import './scrapline-garage.css';

export default function ScraplineGaragePanel({garage,onChange,onOpen}:{
  garage:ScraplineGarage;onChange:(change:ScraplineGarageChange)=>string;onOpen:()=>void;
}){
  const active=garage.slots.find(slot=>slot.id===garage.active)??garage.slots[0]!;
  const [name,setName]=useState(active.name),[newName,setNewName]=useState('');
  const [notice,setNotice]=useState('');
  const ready=garage.status==='ready',hasRoom=garage.slots.length<SCRAPLINE_GARAGE_LIMIT;
  useEffect(()=>setName(active.name),[active.id,active.name]);
  function change(action:ScraplineGarageChange,success:string){
    const failure=onChange(action);
    setNotice(failure||success);
    return !failure;
  }
  return <div className="sc-garage">
    <p>Chassis slots are saved on this browser for this Trycord account and instance. They do not sync.</p>
    <fieldset className="sc-garage-index" disabled={!ready}>
      <legend>Chassis slots <span>{garage.slots.length}/{SCRAPLINE_GARAGE_LIMIT}</span></legend>
      <div className="sc-garage-list">
      {garage.slots.map(slot=><label key={slot.id} className="sc-garage-slot" data-active={slot.id===garage.active}>
        <input type="radio" name="sc-garage-slot" checked={slot.id===garage.active}
          onChange={()=>change({type:'select',id:slot.id},'Active chassis selected.')}/>
        <strong>{slot.name}</strong>
        <span>{slot.build?slot.build.length+(slot.build.length===1?' component':' components'):
          slot.draftStatus==='invalid'?'Cannot load':'Blank'}</span>
      </label>)}
      </div>
    </fieldset>
    {active.build?<p className="sc-garage-note">{active.name} is on deck. Workshop, Practice and Play use this slot.</p>:
      active.draftStatus==='invalid'?<p className="sc-garage-note">This saved draft could not be read. You can still open the Workshop or choose another slot.</p>:
      <p className="sc-garage-note">{active.id===SCRAPLINE_ORIGINAL_SLOT?'No chassis saved on this browser. ':'This slot has no saved chassis. '}The hangar shows the factory test rig.</p>}
    <div className="sc-garage-actions">
      <button type="button" onClick={onOpen}>Enter Workshop</button>
      <button type="button" disabled={!ready||!hasRoom||!active.build} onClick={()=>change({type:'duplicate',id:active.id},'Chassis duplicated into a new slot.')}>Duplicate saved chassis</button>
    </div>
    <form className="sc-garage-form" onSubmit={event=>{event.preventDefault();change({type:'rename',id:active.id,name},'Slot renamed.');}}>
      <label>Active chassis name <input maxLength={64} disabled={!ready} value={name} onChange={event=>setName(event.currentTarget.value)}/></label>
      <button type="submit" disabled={!ready}>Rename slot</button>
    </form>
    <form className="sc-garage-form" onSubmit={event=>{
      event.preventDefault();
      if(change({type:'create',name:newName},'Blank slot created. Open Workshop to build and save.'))setNewName('');
    }}>
      <label>New chassis name <input maxLength={64} disabled={!ready||!hasRoom} value={newName} onChange={event=>setNewName(event.currentTarget.value)}/></label>
      <button type="submit" disabled={!ready||!hasRoom}>Create blank slot</button>
    </form>
    {!ready?<p role="status">{garage.status==='invalid'?'The saved garage index could not be read. No records were changed.':'Browser storage is not available.'}</p>:
      <p role="status">{notice||(!hasRoom?'Local slot limit reached.':'Use Save locally in Workshop to update this slot.')}</p>}
  </div>;
}
