export const DISTRICTS = Object.freeze(Object.fromEntries(Object.entries({
  agriculture:{alloy:18,minerals:6,science:0,rounds:2,food:4},
  housing:{alloy:16,minerals:8,science:0,rounds:2,housing:4},
  industry:{alloy:24,minerals:10,science:0,rounds:3,alloyOutput:5,technology:'industrialEcology'},
  research:{alloy:22,energy:8,science:0,rounds:3,scienceOutput:5,technology:'surveyNetwork'},
}).map(([id,value])=>[id,Object.freeze(value)])));

export const DISTRICT_LIMIT=12;
export function establishColony(home=false) {
  return { home,population:home?8:2,growth:0,districts:{agriculture:0,housing:0,industry:0,research:0} };
}
export function colonyMetrics(colony) {
  const {population,districts:d}=colony;
  const food=(colony.home?10:2)+d.agriculture*DISTRICTS.agriculture.food;
  const housing=(colony.home?12:5)+d.housing*DISTRICTS.housing.housing;
  const jobs=8+2*(d.industry+d.research);
  // Industrial supply draws one extra unit per district before households.
  const foodDemand=population+d.industry;
  const workforce=Math.max(0,Math.min(population,jobs,food-d.industry));
  return {
    population,food,foodDemand,foodBalance:food-foodDemand,housing,jobs,workforce,
    alloy:Math.floor((8+d.industry*DISTRICTS.industry.alloyOutput)*workforce/jobs),
    science:Math.floor((3+d.research*DISTRICTS.research.scienceOutput)*workforce/jobs),
    energy:Math.floor((5+d.research*2)*Math.min(workforce,4)/4),
    minerals:Math.floor((6+d.industry*3)*Math.min(workforce,6)/6),
    districtCount:Object.values(d).reduce((a,b)=>a+b,0),
  };
}
export function growColony(colony) {
  const out=colonyMetrics(colony);
  if(out.foodBalance<0)return {...colony,population:Math.max(1,colony.population-1),growth:0};
  if(out.foodBalance===0||colony.population>=out.housing)return colony.growth?{...colony,growth:0}:colony;
  const growth=colony.growth+Math.min(3,out.foodBalance);
  return growth<12?{...colony,growth}:{...colony,population:colony.population+1,growth:growth-12};
}
