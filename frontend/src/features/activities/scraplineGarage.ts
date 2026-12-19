import {parseScraplineBlueprint,serializeScraplineBlueprint,type ScraplineBlueprint} from './scraplineAssembly';

export const SCRAPLINE_GARAGE_LIMIT=8;
export const SCRAPLINE_SLOT_NAME_LIMIT=32;
export const SCRAPLINE_ORIGINAL_SLOT='original';
const maxIndexLength=4096;
const slotId=/^[a-z0-9-]{1,48}$/;
import type {ScraplineStorage as StorageLike} from './scraplineHostStorage';
type Slot=Readonly<{id:string;name:string}>;
type Index=Readonly<{version:1;active:string;slots:readonly Slot[]}>;
type IndexStatus='ready'|'unavailable'|'invalid';
export type ScraplineGarageSlot=Slot&Readonly<{build:ScraplineBlueprint|null;draftStatus:'saved'|'blank'|'invalid'}>;
export type ScraplineGarage=Readonly<{status:IndexStatus;active:string;slots:readonly ScraplineGarageSlot[]}>;
export type ScraplineGarageChange=
  |Readonly<{type:'select'|'duplicate';id:string}>
  |Readonly<{type:'rename';id:string;name:string}>
  |Readonly<{type:'create';name:string}>;
type MutationResult=Readonly<{ok:true;garage:ScraplineGarage}|{ok:false;message:string}>;
const fallback:Index=Object.freeze({version:1,active:SCRAPLINE_ORIGINAL_SLOT,
  slots:Object.freeze([{id:SCRAPLINE_ORIGINAL_SLOT,name:'Original draft'}])});

export const scraplineGarageKey=(scope:string)=>scope+':garage:index:1';
export const scraplineGarageDraftKey=(scope:string,id:string)=>id===SCRAPLINE_ORIGINAL_SLOT?scope:scope+':garage:blueprint:1:'+id;
export function sanitizeScraplineSlotName(input:unknown):string{
  if(typeof input!=='string')return '';
  const plain=input.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim();
  return [...plain].slice(0,SCRAPLINE_SLOT_NAME_LIMIT).join('').trimEnd();
}
const normalizedName=(name:string)=>name.toLowerCase();
function decode(text:string):Index|null{
  if(text.length>maxIndexLength)return null;
  try{
    const index=JSON.parse(text);
    if(!index||index.version!==1||typeof index.active!=='string'||!Array.isArray(index.slots)||
      !index.slots.length||index.slots.length>SCRAPLINE_GARAGE_LIMIT)return null;
    const ids=new Set<string>(),names=new Set<string>(),slots:Slot[]=[];
    for(const slot of index.slots){
      if(!slot||typeof slot.id!=='string'||!slotId.test(slot.id)||ids.has(slot.id))return null;
      const name=sanitizeScraplineSlotName(slot.name),key=normalizedName(name);
      if(!name||name!==slot.name||names.has(key))return null;
      ids.add(slot.id);names.add(key);slots.push({id:slot.id,name});
    }
    if(!ids.has(SCRAPLINE_ORIGINAL_SLOT)||!ids.has(index.active))return null;
    return {version:1,active:index.active,slots};
  }catch{return null;}
}
function readIndex(scope:string|undefined,storage?:StorageLike|null):{status:IndexStatus;index:Index;store?:StorageLike}{
  if(!scope||storage===null)return {status:'unavailable',index:fallback};
  try{
    const store=storage??localStorage;
    const raw=store.getItem(scraplineGarageKey(scope));
    const index=raw===null?fallback:decode(raw);
    return index?{status:'ready',index,store}:{status:'invalid',index:fallback,store};
  }catch{return {status:'unavailable',index:fallback};}
}
function readSlot(scope:string|undefined,id:string,storage?:StorageLike|null):Pick<ScraplineGarageSlot,'build'|'draftStatus'>{
  try {
    const raw=scope&&storage?storage.getItem(scraplineGarageDraftKey(scope,id)):null;
    const build=raw===null?null:parseScraplineBlueprint(raw);
    return {build,draftStatus:build?'saved':raw===null?'blank':'invalid'};
  }catch{return {build:null,draftStatus:'invalid'};}
}
export function readScraplineGarage(scope:string|undefined,storage?:StorageLike|null):ScraplineGarage{
  const {status,index,store}=readIndex(scope,storage);
  return {status,active:index.active,slots:index.slots.map(slot=>({...slot,...readSlot(scope,slot.id,store)}))};
}
function copyName(name:string,slots:readonly Slot[]):string{
  const used=new Set(slots.map(slot=>normalizedName(slot.name)));
  for(let i=1;i<=SCRAPLINE_GARAGE_LIMIT+1;i++){
    const ending=i===1?' copy':' copy '+i;
    const head=[...name].slice(0,SCRAPLINE_SLOT_NAME_LIMIT-ending.length).join('').trimEnd();
    const candidate=head+ending;
    if(!used.has(normalizedName(candidate)))return candidate;
  }
  return 'Blueprint copy';
}

export function changeScraplineGarage(scope:string|undefined,change:ScraplineGarageChange,storage?:StorageLike|null,makeId:()=>string=()=>crypto.randomUUID()):MutationResult{
  const {status,index,store}=readIndex(scope,storage);
  if(!scope||!store||status!=='ready')return {ok:false,message:status==='invalid'?
    'The local garage index could not be read. Its records were left unchanged.':'Browser storage is not available.'};
  const match=change.type==='create'?undefined:index.slots.find(slot=>slot.id===change.id);
  if(change.type!=='create'&&!match)return {ok:false,message:'This slot no longer exists.'};
  let next=index,createdDraftKey:string|undefined;
  try{
    switch(change.type){
      case 'select':
        next={...index,active:change.id};
        break;
      case 'rename':{
        const name=sanitizeScraplineSlotName(change.name);
        if(!name)return {ok:false,message:'Enter a chassis name.'};
        if(index.slots.some(slot=>slot.id!==change.id&&normalizedName(slot.name)===normalizedName(name))){
          return {ok:false,message:'Another slot already uses that name.'};
        }
        next={...index,slots:index.slots.map(slot=>slot.id===change.id?{...slot,name}:slot)};
        break;
      }
      case 'create':
      case 'duplicate':{
        if(index.slots.length>=SCRAPLINE_GARAGE_LIMIT)return {ok:false,message:'This garage has reached its local slot limit.'};
        const name=change.type==='create'?sanitizeScraplineSlotName(change.name):copyName(match!.name,index.slots);
        if(!name)return {ok:false,message:'Enter a chassis name.'};
        if(index.slots.some(slot=>normalizedName(slot.name)===normalizedName(name)))return {ok:false,message:'Another slot already uses that name.'};
        const id=makeId(),draftKey=scraplineGarageDraftKey(scope,id);
        if(!slotId.test(id)||id===SCRAPLINE_ORIGINAL_SLOT||index.slots.some(slot=>slot.id===id)||store.getItem(draftKey)!==null){
          return {ok:false,message:'Could not allocate a new local slot. Try again.'};
        }
        if(change.type==='duplicate'){
          const {build}=readSlot(scope,change.id,store);
          const text=build&&serializeScraplineBlueprint(build);
          if(!text)return {ok:false,message:'Save a valid blueprint in this slot before duplicating it.'};
          store.setItem(draftKey,text);
          createdDraftKey=draftKey;
        }
        next={...index,active:id,slots:[...index.slots,{id,name}]};
        break;
      }
    }
    store.setItem(scraplineGarageKey(scope),JSON.stringify(next));
    return {ok:true,garage:readScraplineGarage(scope,store)};
  }catch{
    if(createdDraftKey){try{store.removeItem(createdDraftKey);}catch{/* Existing slots never overwritten. */}}
    return {ok:false,message:'Could not save this garage change. Existing blueprints were left in place.'};
  }
}
