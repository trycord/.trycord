export type RelayEffect='tag'|'impact'|'flyby'|'step'|'landing';

const lengths:Record<RelayEffect,number>={tag:.24,impact:.27,flyby:.16,step:.15,landing:.24};
const tau=Math.PI*2;
export const relayEffectRate=16000;

export function makeRelayEffect(cue:RelayEffect,variant:number):Float32Array {
  const count=Math.floor(lengths[cue]*relayEffectRate),samples=new Float32Array(count);
  let seed=(0x83a51e39+variant*53737+cue.charCodeAt(0)*4679)>>>0;
  let bass=0,mid=0,prev=0;
  for(let i=0;i<count;i++){
    const t=i/relayEffectRate;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const raw=seed/2147483648-1;
    bass=.935*bass+.065*raw;
    mid=.70*mid+.30*raw;
    const high=raw-prev;prev=raw;
    const register=1+variant*.044;
    let v=0;
    if(cue==='tag'){
      const sweep=register*(225*t+23*(1-Math.exp(-t*18)));
      const pressure=Math.sin(tau*sweep+.62*Math.sin(tau*sweep*.47));
      const ch=mid*.44+high*.11;
      v=.27*Math.exp(-t*25)*pressure+.34*ch*Math.exp(-t*43)
        +.11*bass*Math.exp(-t*12)+.08*Math.sin(tau*sweep*1.63)*Math.exp(-t*15);
    }else if(cue==='impact'){
      const ring=Math.sin(tau*t*register*1187)+.63*Math.sin(tau*t*register*1791)+.19*Math.sin(tau*t*2791);
      const body=Math.sin(tau*53*t);
      v=.18*ring*Math.exp(-t*33)+.49*mid*Math.exp(-t*20)+.13*body*Math.exp(-t*25);
    }else if(cue==='flyby'){
      const taper=Math.sin(Math.PI*i/count)**2;
      v=taper*(.22*mid+.15*high+.12*Math.sin(tau*(770*t-1230*t*t)*register));
    }else if(cue==='step'){
      const tread=Math.exp(-t*40)+.5*Math.exp(-Math.abs(t-.044)*110);
      v=tread*(.45*bass+.12*high+.085*Math.sin(tau*117*register*t));
    }else{
      v=.44*bass*Math.exp(-t*17)+.17*mid*Math.exp(-t*31)+.17*Math.sin(tau*(55*t+1.5*(1-Math.exp(-t*10))))*Math.exp(-t*19);
    }
    const fade=Math.min(1,i/25,(count-1-i)/120);
    samples[i]=Math.max(-.84,Math.min(.84,v*fade));
  }
  return samples;
}
