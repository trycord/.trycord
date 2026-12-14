import { taggerName, type Tagger } from './relayModels';

export default function RelayTaggerPicker({ value, onChange }: { value:Tagger; onChange:(value:Tagger)=>void }) {
  return <label className="tc-relay-tagger">Tagger
    <select className="ui-input" value={value} onChange={event=>{
      const selected=event.currentTarget.value;
      if(Object.hasOwn(taggerName,selected))onChange(selected as Tagger);
    }}>
      {Object.entries(taggerName).map(([id,name])=><option value={id} key={id}>{name}</option>)}
    </select>
  </label>;
}
