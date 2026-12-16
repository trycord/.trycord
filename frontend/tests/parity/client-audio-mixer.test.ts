// @vitest-environment jsdom
import {expect, test, vi} from 'vitest';
import {createClientAudioMixer} from '../../src/features/activities/clientAudioMixer';

test('bounds concurrent cues, hides and releases voices, and closes the local graph once', () => {
  const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(false);
  const param=()=>({value:1,setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()});
  const node=()=>({connect:vi.fn(),disconnect:vi.fn()});
  const makeGain=()=>({...node(),gain:param()});
  const makeOsc=()=>({...node(),frequency:param(),start:vi.fn(),stop:vi.fn(),onended:null as null|(()=>void)});
  const output=makeGain(),effect=makeGain(),environment=makeGain();
  const osc=makeOsc(), panner={...node(),pan:param()};
  const ctx={state:'running',currentTime:3,destination:node(),close:vi.fn().mockResolvedValue(undefined),
    createGain:vi.fn().mockReturnValueOnce(output).mockReturnValueOnce(effect).mockReturnValueOnce(environment).mockImplementation(makeGain),
    createOscillator:vi.fn().mockReturnValueOnce(osc).mockImplementation(makeOsc),createStereoPanner:vi.fn(()=>panner)};
  const mix=createClientAudioMixer(ctx as unknown as AudioContext,document,1);
  try{
    const tone={wave:'sine' as const,start:50,end:70,peak:.08,length:.4,pan:2};
    expect(mix.play('effects',tone)).toBe(true);
    expect(panner.pan.value).toBe(.85);
    expect(panner.connect).toHaveBeenCalledWith(effect);
    expect(mix.play('environment',tone)).toBe(false);
    hidden.mockReturnValue(true); document.dispatchEvent(new Event('visibilitychange'));
    expect(osc.disconnect).toHaveBeenCalledOnce();
    expect(output.gain.value).toBe(0);
    expect(mix.play('effects',tone)).toBe(false);
    mix.setVolume(.25);
    hidden.mockReturnValue(false); document.dispatchEvent(new Event('visibilitychange'));
    expect(output.gain.value).toBe(.25);
    expect(mix.play('environment',tone)).toBe(true);
    expect(panner.connect).toHaveBeenLastCalledWith(environment);
  }finally{mix.dispose();mix.dispose();hidden.mockRestore();}
  expect(ctx.close).toHaveBeenCalledOnce();
  expect(output.disconnect).toHaveBeenCalledOnce();
});
