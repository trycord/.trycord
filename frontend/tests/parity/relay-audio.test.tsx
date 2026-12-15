// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import RelayAudioSettings from '../../src/features/activities/RelayAudioSettings';
import { DEFAULT_RELAY_MIX, normalizeRelayMix, RelayAudio, relaySpatial, useRelayAudio } from '../../src/features/activities/relayAudio';

const audioNode = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
function parameter() {
  return { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
}
class TestContext {
  static instances: TestContext[] = [];
  buffers: ReturnType<typeof audioNode>[] = [];
  gains: ReturnType<typeof parameter>[] = [];
  oscillators: ReturnType<typeof audioNode>[] = [];
  pans: ReturnType<typeof parameter>[] = [];
  currentTime = 0;
  destination = audioNode();
  state = 'running';
  close = vi.fn().mockResolvedValue(undefined);
  createGain() { const gain = parameter(); this.gains.push(gain); return { ...audioNode(), gain }; }
  createOscillator() {
    const oscillator = { ...audioNode(), frequency: parameter() };
    this.oscillators.push(oscillator); return oscillator;
  }
  createBufferSource() { const source = audioNode(); this.buffers.push(source); return source; }
  createBuffer(_channels: number, width: number) { return { getChannelData: () => new Float32Array(width) }; }
  createStereoPanner() { const pan = parameter(); this.pans.push(pan); return { ...audioNode(), pan }; }
  constructor() { TestContext.instances.push(this); }
}

afterEach(() => {
  cleanup(); localStorage.clear();
  TestContext.instances = [];
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it('centres local sounds, pans either side in listener space, and attenuates distant sounds', () => {
  const listener = { x: 0, z: 0, yaw: 0 };
  expect(relaySpatial({ source: { x: 0, z: 0 }, listener })).toEqual({ gain: 1, pan: 0 });
  expect(relaySpatial({ source: { x: -5, z: 0 }, listener }).pan).toBeLessThan(0);
  expect(relaySpatial({ source: { x: 5, z: 0 }, listener }).pan).toBeGreaterThan(0);
  expect(relaySpatial({ source: { x: 20, z: 0 }, listener }).gain)
    .toBeLessThan(relaySpatial({ source: { x: 5, z: 0 }, listener }).gain);
  expect(relaySpatial({ source: { x: 0, z: -6 }, listener: { ...listener, yaw: Math.PI / 2 } }).pan).toBeGreaterThan(0);
});

it('requires activation, routes real layers, and stops every active loop while hidden, muted, inactive or unmounted', () => {
  let hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => hidden ? 'hidden' : 'visible');
  vi.stubGlobal('AudioContext', TestContext);
  const audio = new RelayAudio(true, .3);
  audio.setPlaying(true);
  audio.play('landing');
  expect(TestContext.instances).toHaveLength(0);
  audio.unlock();
  const ctx = TestContext.instances[0]!;
  expect(ctx.buffers).toHaveLength(1);
  audio.play('tag', { source: { x: -3, z: 1 }, listener: { x: 0, z: 0, yaw: 0 } });
  expect(ctx.pans[0]!.value).toBeLessThan(0);
  expect(ctx.buffers[1]!.start).toHaveBeenCalledOnce();
  expect(ctx.oscillators).toHaveLength(0);
  audio.settings(true, .3, { ...DEFAULT_RELAY_MIX, music: .2, interface: 0 });
  expect(ctx.buffers).toHaveLength(3);
  const emitted = ctx.oscillators.length;
  audio.play('ui');
  expect(ctx.oscillators).toHaveLength(emitted);
  hidden = true; audio.visibilityChanged();
  expect(ctx.buffers[0]!.stop).toHaveBeenCalledOnce();
  expect(ctx.buffers[2]!.stop).toHaveBeenCalledOnce();
  audio.play('finish');
  expect(ctx.oscillators).toHaveLength(emitted);
  hidden = false; audio.visibilityChanged();
  expect(ctx.buffers).toHaveLength(5);
  audio.settings(false, .7);
  expect(ctx.buffers[3]!.stop).toHaveBeenCalledOnce();
  expect(ctx.buffers[4]!.stop).toHaveBeenCalledOnce();
  audio.settings(true, .7);
  audio.setPlaying(false);
  expect(ctx.buffers[5]!.stop).toHaveBeenCalledOnce();
  expect(ctx.buffers[6]!.stop).toHaveBeenCalledOnce();
  audio.close();
  expect(ctx.close).toHaveBeenCalledOnce();
});

it('restores master and per-layer controls independently, ignoring invalid values', () => {
  localStorage.setItem('trycord.relay.audio-volume', '.55');
  localStorage.setItem('trycord.relay.audio-mix.v1', '{"effects":-1,"music":0.4,"environment":"no"}');
  const Settings = () => <RelayAudioSettings sound={useRelayAudio()} />;
  const first = render(<Settings />);
  expect((screen.getByRole('slider', { name: 'Master volume' }) as HTMLInputElement).value).toBe('55');
  expect((screen.getByRole('slider', { name: 'Music' }) as HTMLInputElement).value).toBe('40');
  expect((screen.getByRole('slider', { name: 'Effects' }) as HTMLInputElement).value).toBe('0');
  expect(normalizeRelayMix({ effects: Infinity }).effects).toBe(DEFAULT_RELAY_MIX.effects);
  fireEvent.change(screen.getByRole('slider', { name: 'Music' }), { target: { value: '70' } });
  first.unmount();
  render(<Settings />);
  expect((screen.getByRole('slider', { name: 'Music' }) as HTMLInputElement).value).toBe('70');
  expect((screen.getByRole('slider', { name: 'Master volume' }) as HTMLInputElement).value).toBe('55');
});
