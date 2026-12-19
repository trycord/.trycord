import { describe, expect, it } from 'vitest';
import { scraplineAssemblyFittings,workshopLayout, type WorkshopBlock } from '../../src/features/activities/scraplineWorkshopScene';

const block=(p:Partial<WorkshopBlock>):WorkshopBlock=>({x:0,y:0,z:0,kind:'core',rotation:0,paint:0,...p});
describe('Scrapline workshop geometry',()=>{
  it('gives adjacent modules a visible joint and never bridges an empty cell',()=>{
    const layout=workshopLayout([block({}),block({x:1,kind:'wheel'}),block({y:1,kind:'wedge'}),block({z:2,kind:'beam'})]);
    const joins=scraplineAssemblyFittings(layout);
    expect(joins).toHaveLength(2);
    expect(joins).toContainEqual({x:.5,y:layout[0]!.worldY,z:0,axis:0});
    expect(joins).toContainEqual({x:0,y:layout[0]!.worldY+.5,z:0,axis:1});
  });
  it('uses exact independent lattice heights, including underhangs',()=>{
    const [below,base,above]=workshopLayout([block({y:-1}),block({}),block({y:1,kind:'wedge',rotation:3,paint:7})]);
    expect(above!.worldY-base!.worldY).toBeCloseTo(1,10);
    expect(base!.worldY-below!.worldY).toBeCloseTo(1,10);
    expect(above).toMatchObject({kind:'wedge',rotation:3,paint:7});
  });
  it('bounds malformed input and deduplicates occupied cells',()=>{
    expect(workshopLayout([block({y:33}),block({x:-33}),block({rotation:24}),block({kind:'nope'}),
      block({x:32,y:-16,z:-32}),block({}),block({kind:'cube'})])).toHaveLength(2);
  });
  it('will never upload more than 1024 blocks to the renderer',()=>{
    const many=Array.from({length:1400},(_,i)=>block({x:i%65-32,z:Math.floor(i/65)-32}));
    expect(workshopLayout(many)).toHaveLength(1024);
  });
});
