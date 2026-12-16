import {createCampaign,advanceCampaign,saveCampaign,loadCampaign} from '../../../backend/src/services/activities/andromeda/campaign.mjs';
import {GALAXY_LIMITS} from '../../../backend/src/services/activities/andromeda/galaxy.mjs';

const median=values=>values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];
for(const rivals of [0,4]) {
  const samples=[];
  let state,serialized;
  for(let trial=0;trial<4;trial++){
    state=createCampaign({seed:'Meridian',systemCount:GALAXY_LIMITS.maxSystems,rivals,victoryYear:0});
    const start=performance.now();
    for(let i=0;i<1200;i++)state=advanceCampaign(state);
    const simulate=performance.now()-start;
    serialized=JSON.stringify(saveCampaign(state));
    const read=performance.now();
    loadCampaign(JSON.parse(serialized));
    const replay=performance.now()-read;
    if(trial)samples.push({simulate,replay});
  }
  console.log({rivals,systems:GALAXY_LIMITS.maxSystems,months:state.round,colonies:state.owners.filter(Boolean).length,
    saveBytes:Buffer.byteLength(serialized),simulateMedianMs:Math.round(median(samples.map(s=>s.simulate))),
    restoreMedianMs:Math.round(median(samples.map(s=>s.replay)))});
}
