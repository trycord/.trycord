import { relayMap, relayMaps } from './relayMaps';

export default function RelayMapPicker({ value, onChange, disabled, mapIds }: {
  value?: string; onChange?: (id: string) => void; disabled?: boolean; mapIds?: readonly string[];
}) {
  const options=mapIds ? relayMaps.filter(map=>mapIds.includes(map.id)) : relayMaps;
  const map=relayMap(value);
  return <div className="tc-relay-map">
    <svg viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
      <rect x="4" y="4" width={map.width-8} height={map.height-8} fill="#222831" stroke={map.accent} strokeWidth="8"/>
      {map.walls.map(wall=><rect key={`${wall.x}:${wall.y}`} x={wall.x} y={wall.y} width={wall.w} height={wall.h} fill="#9ca5af"/>)}
      {[54,map.width-54].map(x=><circle key={x} cx={x} cy={map.height/2} r="12" fill={map.accent}/>)}
    </svg>
    <div>
      {onChange ? <label className="tp-field">Map
        <select className="ui-input" aria-label="Map" value={map.id} disabled={disabled} onChange={event=>onChange(event.currentTarget.value)}>
          {options.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label> : <strong>{map.name}</strong>}
      <p className="tb-muted">{map.description}</p>
    </div>
  </div>;
}
