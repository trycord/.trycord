import type {ScraplineBlueprint,ScraplineKind} from './scraplineAssembly';
import type {ScraplineStorage} from './scraplineHostStorage';

export const SCRAPLINE_RESEARCH=[
  {id:'traction',label:'Tracked traction',branch:'Ground',part:'track',cost:2,requires:[],description:'Counter-rotating tracks pivot a balanced chassis in place.'},
  {id:'hover',label:'Hover suspension',branch:'Ground',part:'hover',cost:2,requires:[],description:'Pods suspend a chassis just above the ground.'},
  {id:'airflow',label:'Aerofoils',branch:'Flight',part:'wing',cost:1,requires:[],description:'Wing orientation and forward speed determine the lift available.'},
  {id:'impulse',label:'Impulse thrust',branch:'Flight',part:'thruster',cost:1,requires:['airflow'],description:'This module pushes in the direction it is mounted.'},
] as const;
export type ResearchId=typeof SCRAPLINE_RESEARCH[number]['id'];
export type ResearchAward='road-test'|'flight-test'|'round'|'victory';
export type ScraplineResearch=Readonly<{points:number;learned:readonly ResearchId[];certs:readonly string[]}>;
export const EMPTY_RESEARCH:ScraplineResearch=Object.freeze({points:0,learned:[],certs:[]});
const key=(scope:string)=>scope+':research:1';
export function readScraplineResearch(scope:string|undefined,storage:ScraplineStorage|null):ScraplineResearch{
  if(!scope||!storage)return EMPTY_RESEARCH;
  try{
    const v=JSON.parse(storage.getItem(key(scope))??'null');
    if(!v||typeof v!=='object'||!Number.isSafeInteger(v.points))return EMPTY_RESEARCH;
    const learned:ResearchId[]=[];
    for(const n of SCRAPLINE_RESEARCH){
      if(Array.isArray(v.learned)&&v.learned.includes(n.id)&&n.requires.every(dep=>learned.includes(dep)))learned.push(n.id);
    }
    const certs:string[]=[];
    for(const name of ['road-test','flight-test'])if(Array.isArray(v.certs)&&v.certs.includes(name))certs.push(name);
    return {points:Math.max(0,Math.min(v.points,99)),learned,certs};
  }catch{return EMPTY_RESEARCH;}
}
function save(scope:string|undefined,storage:ScraplineStorage|null,state:ScraplineResearch){
  if(!scope||!storage)return false;
  try{storage.setItem(key(scope),JSON.stringify(state));return true;}catch{return false;}
}
export function earnScraplineResearch(scope:string|undefined,storage:ScraplineStorage|null,event:ResearchAward):ScraplineResearch|null{
  const state=readScraplineResearch(scope,storage);
  const cert=event==='road-test'||event==='flight-test';
  if(cert&&state.certs.includes(event))return null;
  const next={...state,points:Math.min(99,state.points+(event==='round'?1:2)),certs:cert?[...state.certs,event]:state.certs};
  return save(scope,storage,next)?next:null;
}
export function unlockScraplineResearch(scope:string|undefined,storage:ScraplineStorage|null,id:ResearchId):ScraplineResearch|null{
  const state=readScraplineResearch(scope,storage),node=SCRAPLINE_RESEARCH.find(n=>n.id===id);
  if(!node||state.learned.includes(id)||state.points<node.cost||!node.requires.every(dep=>state.learned.includes(dep)))return null;
  const next={...state,points:state.points-node.cost,learned:[...state.learned,id]};
  return save(scope,storage,next)?next:null;
}
export function lockedScraplineParts(build:ScraplineBlueprint,research:ScraplineResearch):ScraplineKind[]{
  return SCRAPLINE_RESEARCH.filter(node=>!research.learned.includes(node.id)&&build.some(part=>part.kind===node.part)).map(node=>node.part);
}
