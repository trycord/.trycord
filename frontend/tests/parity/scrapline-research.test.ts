import {describe,expect,it} from 'vitest';
import {EMPTY_RESEARCH,earnScraplineResearch,lockedScraplineParts,readScraplineResearch,unlockScraplineResearch} from '../../src/features/activities/scraplineResearch';
import type {ScraplineKind} from '../../src/features/activities/scraplineAssembly';
const part=(kind:ScraplineKind)=>({kind,x:0,y:0,z:0,rotation:0,paint:0});
function fake(){
  const data=new Map<string,string>();
  return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};
}
describe('Scrapline research',()=>{
  it('awards each certification once, earns round points and isolates host accounts',()=>{
    const store=fake();
    expect(earnScraplineResearch('account:a',store,'road-test')?.points).toBe(2);
    expect(earnScraplineResearch('account:a',store,'road-test')).toBeNull();
    expect(earnScraplineResearch('account:a',store,'round')?.points).toBe(3);
    expect(earnScraplineResearch('account:a',store,'victory')?.points).toBe(5);
    expect(readScraplineResearch('account:b',store)).toEqual(EMPTY_RESEARCH);
  });
  it('charges only reachable unresearched nodes and checks actual deployment parts',()=>{
    const store=fake();
    earnScraplineResearch('a',store,'flight-test');
    expect(unlockScraplineResearch('a',store,'impulse')).toBeNull();
    expect(unlockScraplineResearch('a',store,'airflow')?.points).toBe(1);
    expect(unlockScraplineResearch('a',store,'impulse')?.points).toBe(0);
    expect(unlockScraplineResearch('a',store,'impulse')).toBeNull();
    expect(lockedScraplineParts([part('wing'),part('thruster'),part('track'),part('wheel')],readScraplineResearch('a',store))).toEqual(['track']);
  });
  it('does not trust corrupted progress, and does not award when storage fails',()=>{
    const store=fake();
    store.setItem('a:research:1','{"points":900,"learned":["impulse","not-a-node"],"certs":["road-test","round"]}');
    expect(readScraplineResearch('a',store)).toEqual({points:99,learned:[],certs:['road-test']});
    expect(earnScraplineResearch('a',null,'road-test')).toBeNull();
    expect(unlockScraplineResearch(undefined,store,'traction')).toBeNull();
  });
});
