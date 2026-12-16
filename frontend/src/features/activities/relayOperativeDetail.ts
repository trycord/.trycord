/** Visual-only detail budgeting. Stable tie-breaks retain the existing target order. */
export function relayDetailedOperatives(candidates:readonly {index:number;distanceSquared:number}[], detail:number,software=false):ReadonlySet<number>{
  const slots=detail<2?0:detail===2||software?1:detail===3?2:3;
  if(slots===0||candidates.length===0)return noDetail;
  return new Set([...candidates]
    .sort((a,b)=>a.distanceSquared-b.distanceSquared||a.index-b.index)
    .slice(0,slots).map(candidate=>candidate.index));
}
const noDetail:ReadonlySet<number>=new Set();
