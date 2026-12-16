import { CAMPAIGN_RULES, type CampaignView } from '../../../../backend/src/services/activities/andromeda/campaign.mjs';

const sign=(n:number)=>n>=0?'+'+n:String(n);

export function AndromedaEconomyLedger({view,systemName}:{view:CampaignView;systemName:(id:number)=>string}) {
  const sources=view.colonies.reduce((total,colony)=>({
    alloy:total.alloy+colony.alloy,
    science:total.science+colony.science,
    energy:total.energy+colony.energy,
    minerals:total.minerals+colony.minerals,
  }),{alloy:0,science:0,energy:0,minerals:0});
  const rows=[
    {name:'Alloy',bank:view.alloy,net:view.income.alloy},
    {name:'Science',bank:view.science,net:view.income.science},
    ...(view.expandedEconomy?[
      {name:'Energy',bank:view.energy,net:view.income.energy},
      {name:'Minerals',bank:view.minerals,net:view.income.minerals},
    ]:[]),
  ];
  return <section className="tc-andromeda-ledger">
    <h3>Resource ledger</h3>
    <table aria-label="Stockpiles and monthly forecast"><thead><tr><th scope="col">Resource</th><th scope="col">Held</th><th scope="col">Net/mo</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.name}><th scope="row">{row.name}</th><td>{row.bank}</td><td>{sign(row.net)}</td></tr>)}</tbody>
    </table>
    <h3>Monthly sources</h3>
    {view.colonies.length?<p>Colonies: {sign(sources.alloy)} alloy · {sign(sources.science)} science{view.expandedEconomy?<>
      {' · '}{sign(sources.energy)} energy · {sign(sources.minerals)} minerals</>:null}</p>:null}
    {view.foundries?<p>Foundries: +{view.foundries*CAMPAIGN_RULES.income.foundry.alloy} alloy</p>:null}
    {view.miningStations.length?<ul aria-label="Orbital mining production">
      {view.miningStations.map(station=><li key={station.systemId}>
        <strong>{systemName(station.systemId)} mining station</strong>
        <span>{!station.enabled?'Disabled · zero production and upkeep':station.online?
          `+${station.minerals} minerals · −${station.energy} energy / month`:
          'Unpowered · no production forecast'}</span>
      </li>)}
    </ul>:null}
    <p>Construction costs are deducted when you confirm an order.</p>
  </section>;
}
