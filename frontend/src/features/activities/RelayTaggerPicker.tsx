import { relayBoltRadius } from '../../../../backend/src/services/voice/relay-projectiles.mjs';
import RelayWeaponPreview from './RelayWeaponPreview';
import { taggerName, type Tagger } from './relayModels';
import { loadoutProfile, relayRangeLabel, shotsPerMinute } from './relayLoadouts';

export default function RelayTaggerPicker({ value, onChange, useStats=true, frost=false, projectiles=true, showDamage=true }: { value:Tagger; onChange:(value:Tagger)=>void; useStats?:boolean; frost?:boolean; projectiles?:boolean; showDamage?:boolean }) {
  const profile=loadoutProfile(value);
  return <div className="tc-relay-loadout">
    <label className="tc-relay-tagger">Weapon
      <select className="ui-input" value={value} onChange={event=>{
        const selected=event.currentTarget.value;
        if(Object.hasOwn(taggerName,selected))onChange(selected as Tagger);
      }}>
        {Object.entries(taggerName).map(([id,name])=><option value={id} key={id}>{name}</option>)}
      </select>
    </label>
    <RelayWeaponPreview id={value} frost={frost} />
    {useStats?<div className="tc-relay-weapon-info">
      <strong>{profile.style}</strong>
      <dl aria-label="Weapon stats">
        {showDamage?<div><dt>Damage</dt><dd>{profile.damage} · {Math.ceil(100/profile.damage)} hits at full integrity</dd></div>:null}
        <div><dt>Max range</dt><dd>{relayRangeLabel(value)}</dd></div>
        <div><dt>{projectiles?'Bolt diameter':'Aim tolerance'}</dt>
          <dd>{projectiles?`${(relayBoltRadius(profile.coneDegrees)*.05).toFixed(2)} arena m`:`${profile.coneDegrees}°`}</dd></div>
        <div><dt>Fire rate</dt><dd>{shotsPerMinute(profile.cycleMs)} shots/min · {profile.cycleMs} ms recharge</dd></div>
      </dl>
    </div>:null}
  </div>;
}
