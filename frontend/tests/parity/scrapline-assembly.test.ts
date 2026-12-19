import {expect,it} from 'vitest';
import {
  changeScraplineBlueprint,damageScraplineAssembly,inspectScraplineBlueprint,newScraplineBlueprint,
  normalizeScraplineBlueprint,parseScraplineBlueprint,scraplineCellKey,scraplineParts,serializeScraplineBlueprint,
  SCRAPLINE_BOUNDS,SCRAPLINE_MAX_PARTS,type ScraplineBlueprint,type ScraplineKind,type ScraplinePart,
} from '../../src/features/activities/scraplineAssembly';

const part=(kind:ScraplineKind,x=0,y=0,z=0):ScraplinePart=>({x,y,z,kind,rotation:0,paint:0});
const put=(value:ScraplinePart)=>({x:value.x,y:value.y,z:value.z,part:value});
const drop=(x:number,y:number,z:number)=>({x,y,z,part:null});
const core=()=>newScraplineBlueprint()[0]!;

it('assembles on all six faces atomically, rejects diagonal-only pieces and keeps the core fixed',()=>{
  const base=newScraplineBlueprint();
  const floor=part('armor',0,-1,0),wall=part('wedge',0,-1,1);
  const ceiling=part('battery',0,1,0),wheel=part('wheel',1,0,0);
  expect(changeScraplineBlueprint(base,[put(wall)])).toBeNull();
  const joined=changeScraplineBlueprint(base,[put(wall),put(floor),put(ceiling),put(wheel)])!;
  expect(joined).toHaveLength(5);
  expect(changeScraplineBlueprint(joined,[drop(0,-1,0)])).toBeNull();
  expect(changeScraplineBlueprint(joined,[drop(0,-1,0),drop(0,-1,1)])).toHaveLength(3);
  expect(changeScraplineBlueprint(base,[drop(0,0,0)])).toBeNull();
  expect(changeScraplineBlueprint(base,[put(part('cube'))])).toBeNull();
  expect(changeScraplineBlueprint(base,[put(part('core',1))])).toBeNull();
  expect(changeScraplineBlueprint(base,[put({...core(),rotation:3,paint:7})])?.[0]?.paint).toBe(7);
  expect(changeScraplineBlueprint(base,[put(wheel),put(part('armor',1))])).toBeNull();
  expect(changeScraplineBlueprint(base,[{...put(wheel),z:1}])).toBeNull();
  expect(base).toEqual([core()]);
});

it('computes deterministic center, bounds, mass, box inertia and power from connected placements',()=>{
  const coreOnly=inspectScraplineBlueprint([core()]);
  expect(coreOnly.centerOfMass).toEqual({x:0,y:0,z:0});
  expect(coreOnly.inertia).toEqual({x:8/6,y:8/6,z:8/6});
  const wheels=[core(),part('wheel',-1),part('wheel',1)] as const;
  const report=inspectScraplineBlueprint(wheels);
  expect(report.mass).toBe(14);
  expect(report.centerOfMass).toEqual({x:0,y:0,z:0});
  expect(report.inertia.x).toBeCloseTo(14/6);
  expect(report.inertia.y).toBeCloseTo(14/6+6);
  expect(report.inertia.z).toBeCloseTo(14/6+6);
  expect(report.bounds).toEqual({min:{x:-1,y:0,z:0},max:{x:1,y:0,z:0}});
  expect(report.dimensions).toEqual({x:3,y:1,z:1});
  expect(report).toMatchObject({wheels:2,hover:0,powerDraw:2,powerSupply:2,ready:true,connected:true});
  expect(inspectScraplineBlueprint([...wheels].reverse())).toEqual(report);
  const powered=[core(),part('hover',1),part('hover',-1)];
  expect(inspectScraplineBlueprint(powered).ready).toBe(false);
  expect(inspectScraplineBlueprint([...powered,part('battery',0,1)]).ready).toBe(true);
  expect(inspectScraplineBlueprint([core(),part('wheel',2)]).connected).toBe(false);
  expect(inspectScraplineBlueprint([]).dimensions).toEqual({x:0,y:0,z:0});
});

it('serializes a canonical versioned grid, and rejects malformed or disconnected archives',()=>{
  const build=[part('cube',0,0,1),core(),{...part('armor',-1),rotation:2,paint:7}];
  const saved=serializeScraplineBlueprint(build)!;
  expect(serializeScraplineBlueprint([...build].reverse())).toBe(saved);
  expect(parseScraplineBlueprint(saved)).toEqual([...build].sort((a,b)=>a.x-b.x||a.y-b.y||a.z-b.z));
  const encode=(parts:unknown,version:unknown=1)=>JSON.stringify({version,parts});
  for(const sample of [
    '',1,'{',{},encode(build,2),encode([core(),core()]),encode([part('core',1)]),
    encode([core(),part('cube',2)]),encode([core(),part('wheel',1.5)]),
    encode([core(),part('cube',SCRAPLINE_BOUNDS.maxX+1)]),encode([core(),part('cube',0,SCRAPLINE_BOUNDS.minY-1)]),
    encode([core(),{...part('wheel',1),rotation:24}]),encode([core(),{...part('wheel',1),paint:-1}]),
    encode([core(),{...part('wheel',1),kind:'constructor'}]),encode([core(),{...part('wheel',1),other:1}]),
    JSON.stringify({version:1,parts:build,owner:'unexpected'}),' '.repeat(116_001),
  ])expect(parseScraplineBlueprint(sample)).toBeNull();
  expect(serializeScraplineBlueprint([part('cube',1)])).toBeNull();
});

it('accepts 1,024 connected cells and rejects a capacity breach without partial state',()=>{
  const tiles:ScraplinePart[]=[];
  for(let y=0;y<4;y++)for(let z=0;z<16;z++)for(let x=0;x<16;x++)
    tiles.push(part(x||y||z?'cube':'core',x,y,z));
  expect(tiles.length).toBe(SCRAPLINE_MAX_PARTS);
  expect(normalizeScraplineBlueprint(tiles)).toHaveLength(SCRAPLINE_MAX_PARTS);
  expect(parseScraplineBlueprint(serializeScraplineBlueprint(tiles))).toHaveLength(SCRAPLINE_MAX_PARTS);
  expect(changeScraplineBlueprint(tiles,[put(part('beam',16))])).toBeNull();
  expect(changeScraplineBlueprint(tiles,[drop(15,3,15),put(part('beam',16))])).toHaveLength(SCRAPLINE_MAX_PARTS);
});

it('accumulates localized health, reports split islands separately, and never mutates the saved grid',()=>{
  const blueprint:ScraplineBlueprint=[core(),part('beam',1),part('wheel',2),part('armor',2,1),part('battery',0,-1)];
  const once=damageScraplineAssembly(blueprint,[{x:1,y:0,z:0,damage:12},{x:2,y:0,z:0,damage:5}])!;
  expect(once.blueprint).toHaveLength(5);
  expect(once.health[scraplineCellKey(1,0,0)]).toBe(scraplineParts.beam.health-12);
  expect(once.health[scraplineCellKey(2,0,0)]).toBe(scraplineParts.wheel.health-5);
  const cut=damageScraplineAssembly(once.blueprint,[{x:1,y:0,z:0,damage:22}],once.health)!;
  expect(cut.broken.map(value=>value.kind)).toEqual(['beam']);
  expect(cut.blueprint.map(value=>value.kind)).toEqual(['battery','core']);
  expect(cut.islands).toEqual([[part('wheel',2),part('armor',2,1)]]);
  expect(cut.health[scraplineCellKey(2,0,0)]).toBeUndefined();
  expect(cut.coreDestroyed).toBe(false);
  expect(blueprint).toEqual([core(),part('beam',1),part('wheel',2),part('armor',2,1),part('battery',0,-1)]);
});

it('returns stable islands when simultaneous shots break the core, and rejects invalid hits or health',()=>{
  const build=[core(),part('armor',0,0,-1),part('wheel',-1),part('wheel',1)];
  const hits=[{x:0,y:0,z:0,damage:80},{x:0,y:0,z:0,damage:80},{x:1,y:0,z:0,damage:50}];
  const damage=damageScraplineAssembly(build,hits)!;
  expect(damage).toEqual(damageScraplineAssembly([...build].reverse(),[...hits].reverse()));
  expect(damage).toMatchObject({coreDestroyed:true,blueprint:[],islands:[[part('wheel',-1)],[part('armor',0,0,-1)]]});
  expect(damage.broken.map(value=>value.kind)).toEqual(['core','wheel']);
  expect(damageScraplineAssembly(build,[{x:0,y:0,z:0,damage:-1}])).toBeNull();
  expect(damageScraplineAssembly(build,[{x:0,y:0,z:0,damage:Infinity}])).toBeNull();
  expect(damageScraplineAssembly(build,[{x:0,y:0,z:0,damage:1}],{'0:0:0':151})).toBeNull();
  expect(damageScraplineAssembly(build,[{x:2,y:0,z:0,damage:1}])?.broken).toEqual([]);
});
