import {expect,it,vi} from 'vitest';
import {aetherResonanceSpatialValues,mountAetherResonance,type ResonanceVector} from '../../src/features/activities/clientResonance';

const p=(x:number,y=0,z=0):ResonanceVector=>({x,y,z});
const listener={position:p(0),forward:p(0,0,-1)} as const;
function fixture(){
  const nodes:{disconnect:ReturnType<typeof vi.fn>}[]=[];
  const sources:ReturnType<typeof source>[]=[];
  const param=()=>({value:0,cancelScheduledValues:vi.fn(),setValueAtTime:vi.fn(),setTargetAtTime:vi.fn()});
  const node=()=>{const x={connect:vi.fn(),disconnect:vi.fn()};nodes.push(x);return x;};
  const source=()=>({...node(),start:vi.fn(),stop:vi.fn(),onended:null as (()=>void)|null});
  const gain=()=>({...node(),gain:param()});
  const pan=()=>({...node(),pan:param()});
  const close=vi.fn();
  const context={destination:node(),createGain:gain,createStereoPanner:pan,close,
    createBufferSource:()=>{const s=source();sources.push(s);return s;},currentTime:.15,state:'running'} as unknown as BaseAudioContext;
  return {context,nodes,sources,close};
}
const buffer={numberOfChannels:1,duration:.5} as AudioBuffer;

it('uses listener-local handedness and ignores vertical-only displacement for balance',()=>{
  expect(aetherResonanceSpatialValues(listener,p(2))?.pan).toBe(1);
  expect(aetherResonanceSpatialValues(listener,p(-2))?.pan).toBe(-1);
  expect(aetherResonanceSpatialValues(listener,p(0,2))?.pan).toBe(0);
  expect(aetherResonanceSpatialValues({...listener,forward:p(0,0,1)},p(2))?.pan).toBe(-1);
  expect(aetherResonanceSpatialValues({...listener,position:p(6)},p(4))?.pan).toBe(-1);
  expect(aetherResonanceSpatialValues({...listener,forward:p(0,1),up:p(0,1)},p(2))).toBeNull();
});

it('attenuates with distance smoothly and stays finite for invalid selection',()=>{
  const values=(x:number)=>aetherResonanceSpatialValues(listener,p(x),{referenceDistance:2,maxDistance:10});
  expect(values(1)?.gain).toBe(1);
  expect(values(4)?.gain).toBeCloseTo(.5);
  expect(values(9.8)?.gain).toBeLessThan(.02);
  expect(values(10)?.gain).toBe(0);
  expect(values(Infinity)).toBeNull();
});

it('rejects new sources at the cap and frees slots after natural end or explicit stop',()=>{
  const {context,sources}=fixture(),graph=mountAetherResonance(context,{maxVoices:2});
  const a=graph.playBuffer({buffer,position:p(1)})!,b=graph.playBuffer({buffer,position:p(-1)})!;
  expect(a.active).toBe(true);expect(graph.count).toBe(2);
  expect(graph.playBuffer({buffer,position:p(1)})).toBeNull();
  expect(a.setPosition(p(NaN))).toBe(false);expect(a.setPosition(p(0))).toBe(true);
  sources[0]!.onended!();
  expect(a.active).toBe(false);expect(graph.count).toBe(1);
  expect(sources[0]!.disconnect).toHaveBeenCalledOnce();
  b.stop();b.stop();
  expect(graph.count).toBe(0);expect(sources[1]!.stop).toHaveBeenCalledOnce();
  graph.dispose();
});

it('tears down private activity nodes on background and disposal without closing the supplied context',()=>{
  const {context,close}=fixture();
  const listeners=new Set<()=>void>();
  const doc={hidden:false,addEventListener(_:string,fn:()=>void){listeners.add(fn);},
    removeEventListener(_:string,fn:()=>void){listeners.delete(fn);}};
  const graph=mountAetherResonance(context,{visibility:doc as unknown as Document});
  const voice=graph.playBuffer({buffer,position:p(2)})!;
  doc.hidden=true;for(const listener of listeners)listener();
  expect(graph.count).toBe(0);expect(voice.active).toBe(false);
  expect(graph.playBuffer({buffer,position:p(2)})).toBeNull();
  doc.hidden=false;for(const listener of listeners)listener();
  graph.setVolume(0);expect(graph.playBuffer({buffer,position:p(2)})).toBeNull();
  graph.setVolume(1);expect(graph.playBuffer({buffer,position:p(2)})?.active).toBe(true);
  graph.dispose();graph.dispose();
  expect(graph.playBuffer({buffer,position:p(0)})).toBeNull();
  expect(graph.setListener(listener)).toBe(false);expect(listeners.size).toBe(0);expect(close).not.toHaveBeenCalled();
});
