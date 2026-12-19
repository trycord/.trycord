import {expect,it} from 'vitest';
import {newScraplineBlueprint,serializeScraplineBlueprint} from '../../src/features/activities/scraplineAssembly';
import {
  changeScraplineGarage,readScraplineGarage,sanitizeScraplineSlotName,
  scraplineGarageDraftKey,scraplineGarageKey,SCRAPLINE_GARAGE_LIMIT,SCRAPLINE_ORIGINAL_SLOT,
} from '../../src/features/activities/scraplineGarage';

function memoryStorage(){
  const data=new Map<string,string>();
  return {data,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},
    removeItem:(key:string)=>{data.delete(key);}};
}
const scope='trycord.scrapline.blueprint.1:instance:account';
const draft=serializeScraplineBlueprint(newScraplineBlueprint())!;
const create=(name:string)=>({type:'create',name} as const);

it('discovers the existing exact account draft without migrating or changing it',()=>{
  const storage=memoryStorage();
  storage.setItem(scope,draft);
  expect(readScraplineGarage(scope,storage)).toMatchObject({status:'ready',active:SCRAPLINE_ORIGINAL_SLOT,
    slots:[{id:SCRAPLINE_ORIGINAL_SLOT,name:'Original draft',draftStatus:'saved',build:newScraplineBlueprint()}]});
  expect(scraplineGarageDraftKey(scope,SCRAPLINE_ORIGINAL_SLOT)).toBe(scope);
  expect(storage.data.size).toBe(1);
});

it('creates an independent local draft key, selects on reload, and leaves original untouched when saving',()=>{
  const storage=memoryStorage();
  storage.setItem(scope,draft);
  expect(changeScraplineGarage(scope,create('  Crawler  '),storage,()=> 'test-crawler').ok).toBe(true);
  expect(readScraplineGarage(scope,storage)).toMatchObject({active:'test-crawler',slots:[{draftStatus:'saved'},{name:'Crawler',draftStatus:'blank'}]});
  const newKey=scraplineGarageDraftKey(scope,'test-crawler');
  storage.setItem(newKey,serializeScraplineBlueprint([...newScraplineBlueprint(),{x:1,y:0,z:0,kind:'wheel',rotation:0,paint:0}])!);
  expect(readScraplineGarage(scope,storage).slots[1]!.build).toHaveLength(2);
  expect(storage.getItem(scope)).toBe(draft);
  expect(changeScraplineGarage(scope,{type:'select',id:SCRAPLINE_ORIGINAL_SLOT},storage).ok).toBe(true);
  expect(readScraplineGarage(scope,storage).active).toBe(SCRAPLINE_ORIGINAL_SLOT);
  expect(readScraplineGarage(scope+'-other',storage).slots).toMatchObject([{draftStatus:'blank'}]);
  expect(readScraplineGarage(scope+'-other',storage).active).toBe(SCRAPLINE_ORIGINAL_SLOT);
});

it('duplicates a saved blueprint and supports independent rename and component changes',()=>{
  const storage=memoryStorage();
  storage.setItem(scope,draft);
  const duplicate=(id:string)=>changeScraplineGarage(scope,{type:'duplicate',id:SCRAPLINE_ORIGINAL_SLOT},storage,()=>id);
  expect(duplicate('copy-one').ok).toBe(true);
  expect(duplicate('copy-two').ok).toBe(true);
  expect(readScraplineGarage(scope,storage).slots.map(slot=>slot.name)).toEqual(['Original draft','Original draft copy','Original draft copy 2']);
  expect(changeScraplineGarage(scope,{type:'rename',id:'copy-one',name:'  Ash  Crawler '},storage).ok).toBe(true);
  expect(readScraplineGarage(scope,storage).slots[1]!.name).toBe('Ash Crawler');
  expect(storage.getItem(scraplineGarageDraftKey(scope,'copy-one'))).toBe(draft);
  expect(changeScraplineGarage(scope,{type:'rename',id:'copy-two',name:'ASH CRAWLER'},storage).ok).toBe(false);
  expect(storage.getItem(scope)).toBe(draft);
});

it('bounds labels and visible slot count, rejects duplicate names, and never overwrites orphan draft keys',()=>{
  const storage=memoryStorage();
  expect(sanitizeScraplineSlotName('  Ａ\u202EB\u0000 C  ')).toBe('A B C');
  expect([...sanitizeScraplineSlotName('🔥'.repeat(38))]).toHaveLength(32);
  expect(changeScraplineGarage(scope,create(' '),storage,()=> 'a').ok).toBe(false);
  expect(changeScraplineGarage(scope,create('original DRAFT'),storage,()=> 'a').ok).toBe(false);
  storage.setItem(scraplineGarageDraftKey(scope,'orphan'),draft);
  expect(changeScraplineGarage(scope,create('Keep orphan'),storage,()=> 'orphan').ok).toBe(false);
  for(let i=1;i<SCRAPLINE_GARAGE_LIMIT;i++){
    expect(changeScraplineGarage(scope,create('Build '+i),storage,()=>String(i)).ok).toBe(true);
  }
  expect(changeScraplineGarage(scope,create('Too many'),storage,()=> 'too-many').ok).toBe(false);
  expect(readScraplineGarage(scope,storage).slots).toHaveLength(SCRAPLINE_GARAGE_LIMIT);
});

it('protects corrupt or future metadata and lets the legacy data remain readable',()=>{
  const storage=memoryStorage();
  storage.setItem(scope,draft);
  const key=scraplineGarageKey(scope);
  const unknown=JSON.stringify({version:2,active:'custom',slots:[{id:'custom',name:'Do not replace'}]});
  storage.setItem(key,unknown);
  expect(readScraplineGarage(scope,storage)).toMatchObject({status:'invalid',slots:[{draftStatus:'saved'}]});
  expect(changeScraplineGarage(scope,create('Replacement'),storage,()=> 'replacement').ok).toBe(false);
  expect(storage.getItem(key)).toBe(unknown);
  expect(storage.getItem(scope)).toBe(draft);
});

it('rolls back a newly-written duplicate when the local index write fails',()=>{
  const storage=memoryStorage();
  storage.setItem(scope,draft);
  const withQuota={...storage,setItem:(key:string,value:string)=>{
    if(key===scraplineGarageKey(scope))throw Error('Quota exhausted');
    storage.setItem(key,value);
  }};
  expect(changeScraplineGarage(scope,{type:'duplicate',id:SCRAPLINE_ORIGINAL_SLOT},withQuota,()=> 'new-id').ok).toBe(false);
  expect(storage.getItem(scraplineGarageDraftKey(scope,'new-id'))).toBeNull();
  expect(storage.getItem(scope)).toBe(draft);
  expect(readScraplineGarage(undefined,storage).status).toBe('unavailable');
});
