import { useEffect, useRef, useState } from 'react';
import { useRelayPreference } from './RelayGameViewport';
import { makeRelayEffect, relayEffectRate, type RelayEffect } from './relaySoundDesign';

type Part = { hz: number; end: number; level: number; duration: number; at?: number; wave: OscillatorType };
export type RelayAudioBus = 'effects' | 'environment' | 'music' | 'interface';
export type RelayAudioMix = Record<RelayAudioBus, number>;
type Position = { x: number; z: number };
export type RelaySoundPosition = { source: Position; listener: Position & { yaw: number } };
const cues = {
  impact: [], flyby: [],
  tag: [{ hz: 510, end: 171, level: .19, duration: .085, wave: 'triangle' }, { hz: 170, end: 83, level: .16, duration: .096, wave: 'sine' }],
  confirm: [{ hz: 622, end: 622, level: .13, duration: .095, wave: 'sine' }, { hz: 831, end: 831, level: .11, duration: .14, at: .06, wave: 'sine' }],
  step: [{ hz: 105, end: 48, level: .14, duration: .078, wave: 'triangle' }],
  jump: [{ hz: 128, end: 224, level: .12, duration: .11, wave: 'triangle' }],
  landing: [{ hz: 91, end: 41, level: .19, duration: .13, wave: 'triangle' }, { hz: 164, end: 69, level: .055, duration: .08, wave: 'sine' }],
  tick: [{ hz: 420, end: 419, level: .12, duration: .08, wave: 'sine' }],
  finish: [{ hz: 392, end: 392, level: .11, duration: .24, wave: 'sine' }, { hz: 494, end: 494, level: .1, duration: .3, at: .11, wave: 'sine' }, { hz: 587, end: 587, level: .1, duration: .38, at: .22, wave: 'sine' }],
  relay: [{ hz: 293, end: 296, level: .13, duration: .16, wave: 'sine' }, { hz: 440, end: 445, level: .13, duration: .22, at: .07, wave: 'triangle' }, { hz: 587, end: 587, level: .09, duration: .26, at: .15, wave: 'sine' }],
  pickup: [{ hz: 554, end: 623, level: .12, duration: .085, wave: 'triangle' }, { hz: 932, end: 932, level: .09, duration: .13, at: .053, wave: 'sine' }],
  receive: [{ hz: 322, end: 142, level: .16, duration: .135, wave: 'triangle' }, { hz: 96, end: 62, level: .19, duration: .17, wave: 'sine' }],
  ui: [{ hz: 449, end: 410, level: .095, duration: .065, wave: 'sine' }],
} satisfies Record<string, Part[]>;
type Cue = keyof typeof cues;
const limits: Record<Cue, number> = { tag: 130, impact: 85, flyby: 210, confirm: 170, step: 285, jump: 220, landing: 150, tick: 350, finish: 700, relay: 350, pickup: 220, receive: 150, ui: 90 };
const sampleCues=new Set<Cue>(['tag','impact','flyby','step','landing']);
const busFor: Partial<Record<Cue, RelayAudioBus>> = { step: 'environment', jump: 'environment', landing: 'environment', tick: 'interface', ui: 'interface' };
const gainKey = 'trycord.relay.audio-volume';
const mixKey = 'trycord.relay.audio-mix.v1';
export const DEFAULT_RELAY_MIX: RelayAudioMix = { effects: .85, environment: .35, music: 0, interface: .65 };
const layerNames = Object.keys(DEFAULT_RELAY_MIX) as RelayAudioBus[];
function clamp(value: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}
export function normalizeRelayMix(input: unknown): RelayAudioMix {
  const values = input && typeof input === 'object' ? input as Partial<RelayAudioMix> : {};
  return {
    effects: clamp(values.effects ?? NaN, DEFAULT_RELAY_MIX.effects),
    environment: clamp(values.environment ?? NaN, DEFAULT_RELAY_MIX.environment),
    music: clamp(values.music ?? NaN, DEFAULT_RELAY_MIX.music),
    interface: clamp(values.interface ?? NaN, DEFAULT_RELAY_MIX.interface),
  };
}

export function relaySpatial({ source, listener }: RelaySoundPosition) {
  const dx = source.x - listener.x, dz = source.z - listener.z;
  const distance = Math.hypot(dx, dz);
  if (!Number.isFinite(distance) || !Number.isFinite(listener.yaw) || distance < .001) return { gain: 1, pan: 0 };
  // World forward is (sin yaw, cos yaw); right is (cos yaw, -sin yaw).
  const right = dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw);
  return { gain: 1 / (1 + (distance / 9) ** 2), pan: Math.max(-1, Math.min(1, right / distance)) * .8 };
}

function isHidden() { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; }

function makeLoop(ctx: AudioContext, kind: 'environment' | 'music') {
  const seconds = kind === 'environment' ? 3 : 8;
  // These loops are deliberately low-frequency/quiet. Lower sample rate
  // avoids generating a full-size recording on a phone.
  const rate = 12000, buffer = ctx.createBuffer(1, seconds * rate, rate);
  const channel = buffer.getChannelData(0);
  let seed = 113, a = 0, b = 0;
  const pitches = [130.81, 164.81, 146.83, 110];
  for (let i = 0; i < channel.length; i++) {
    const t = i / rate;
    const seam = Math.min(1, t / .22, (seconds - t) / .22);
    if (kind === 'environment') {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      a = .955 * a + .045 * (seed / 2147483648 - 1);
      b = .993 * b + .007 * a;
      channel[i] = seam * (a * .028 + b * .024 + Math.sin(t * Math.PI * 2 * 57) * .007);
    } else {
      const phrase = Math.trunc(t / 2), beat = t % 2, pitch = pitches[phrase] ?? pitches[0]!;
      const envelope = Math.min(1, beat / .19, (2 - beat) / .34);
      channel[i] = seam * envelope * (.033 * Math.sin(2 * Math.PI * pitch * beat)
        + .019 * Math.sin(2 * Math.PI * pitch * 1.5 * beat)
        + .008 * Math.sin(2 * Math.PI * pitch * 2 * beat));
    }
  }
  return buffer;
}

export class RelayAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses: Partial<Record<RelayAudioBus, GainNode>> = {};
  private loops: Partial<Record<'environment' | 'music', AudioBufferSourceNode>> = {};
  private buffers: Partial<Record<'environment' | 'music', AudioBuffer>> = {};
  private effects = new Map<string,AudioBuffer>();
  private sampleSeq=0;
  private recent: Partial<Record<Cue, number>> = {};
  private playing = false;
  private enabled: boolean;
  private volume: number;
  private mix: RelayAudioMix;
  constructor(enabled: boolean, volume: number, mix = DEFAULT_RELAY_MIX) {
    this.enabled = enabled;
    this.volume = clamp(volume, .30);
    this.mix = normalizeRelayMix(mix);
  }

  settings(enabled: boolean, volume: number, mix = this.mix) {
    this.enabled = enabled;
    this.volume = clamp(volume, .30);
    this.mix = normalizeRelayMix(mix);
    this.visibilityChanged();
  }

  setPlaying(active: boolean) {
    this.playing = active;
    this.syncLoops();
  }

  visibilityChanged = () => {
    const ctx = this.context;
    if (ctx && this.master) {
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      if (isHidden() || !this.enabled) this.master.gain.setValueAtTime(0, ctx.currentTime);
      else this.master.gain.setTargetAtTime(this.volume, ctx.currentTime, .02);
      for (const layer of layerNames) this.buses[layer]?.gain.setTargetAtTime(this.mix[layer], ctx.currentTime, .02);
    }
    this.syncLoops();
  };

  private syncLoops() {
    const ctx = this.context;
    for (const kind of ['environment', 'music'] as const) {
      const old = this.loops[kind], bus = this.buses[kind];
      if (!this.playing || !this.enabled || !this.volume || !this.mix[kind] || isHidden() || !ctx || ctx.state !== 'running' || !bus) {
        if (old) { this.loops[kind] = undefined; try { old.stop(); old.disconnect(); } catch { /* already stopped */ } }
      } else if (!old) {
        try {
          const source = ctx.createBufferSource();
          source.buffer = this.buffers[kind] ?? (this.buffers[kind] = makeLoop(ctx, kind));
          source.loop = true;
          source.connect(bus);
          source.start();
          this.loops[kind] = source;
        } catch { /* audio is optional */ }
      }
    }
  }

  // Call only from an explicit game or settings gesture. Nothing mounts audio automatically.
  unlock(cue?: Cue) {
    if (!this.enabled || isHidden() || typeof AudioContext === 'undefined') return;
    try {
      if (!this.context) {
        const ctx = this.context = new AudioContext();
        const master = this.master = ctx.createGain();
        master.gain.value = this.volume;
        master.connect(ctx.destination);
        for (const layer of layerNames) {
          const bus = this.buses[layer] = ctx.createGain();
          bus.gain.value = this.mix[layer];
          bus.connect(master);
        }
      }
      const active = this.context;
      const ready = () => {
        if (active !== this.context) return;
        this.syncLoops();
        if (cue) this.play(cue);
      };
      if (active.state !== 'running') void active.resume().then(ready, () => {});
      else ready();
    } catch { /* unsupported or unavailable audio */ }
  }

  play(cue: Cue, position?: RelaySoundPosition | number) {
    const ctx = this.context, group = busFor[cue] ?? 'effects', bus = this.buses[group];
    if (!this.enabled || !this.volume || !this.mix[group] || !ctx || !bus || ctx.state !== 'running' || isHidden()) return;
    const at = typeof position === 'number' ? position : performance.now();
    if (at - (this.recent[cue] ?? -Infinity) < limits[cue]) return;
    this.recent[cue] = at;
    const spatial = typeof position === 'object' ? relaySpatial(position) : { gain: 1, pan: 0 };
    try {
      const pan = spatial.pan && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      if (pan) { pan.pan.value = spatial.pan; pan.connect(bus); }
      if(sampleCues.has(cue)){
        const variant=this.sampleSeq++%3,key=cue+':'+variant;
        let buffer=this.effects.get(key);
        if(!buffer){
          const sample=makeRelayEffect(cue as RelayEffect,variant);
          buffer=ctx.createBuffer(1,sample.length,relayEffectRate);
          buffer.getChannelData(0).set(sample);this.effects.set(key,buffer);
        }
        const source=ctx.createBufferSource(), level=ctx.createGain();
        source.buffer=buffer;level.gain.value=spatial.gain*(cue==='flyby'?.54:.92);
        source.connect(level);level.connect(pan||bus);
        source.onended=()=>{source.disconnect();level.disconnect();pan?.disconnect();};
        source.start();
        return;
      }
      const parts: readonly Part[] = cues[cue];
      let remaining = parts.length;
      for (const part of parts) {
        const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
        const start = ctx.currentTime + (part.at ?? 0), end = start + part.duration;
        oscillator.type = part.wave;
        oscillator.frequency.setValueAtTime(part.hz, start);
        oscillator.frequency.exponentialRampToValueAtTime(part.end, end);
        envelope.gain.setValueAtTime(.0001, start);
        envelope.gain.linearRampToValueAtTime(Math.max(.0001, part.level * spatial.gain), start + .012);
        envelope.gain.exponentialRampToValueAtTime(.0001, end);
        oscillator.connect(envelope);
        envelope.connect(pan || bus);
        oscillator.onended = () => {
          oscillator.disconnect(); envelope.disconnect();
          if (--remaining === 0) pan?.disconnect();
        };
        oscillator.start(start);
        oscillator.stop(end + .008);
      }
    } catch { /* optional playback; an unavailable device isn't a game error */ }
  }

  close() {
    const ctx = this.context;
    this.context = null;
    this.syncLoops();
    this.master = null;
    this.buses = {};
    this.buffers = {};
    this.recent = {};
    this.effects.clear();
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }
}

export function useRelayAudio() {
  const [enabled, setEnabled] = useRelayPreference('audio', true);
  const [volume, setVolume] = useState(() => {
    try { const saved = localStorage.getItem(gainKey); if (saved !== null) return clamp(Number(saved), .30); } catch { /* optional */ }
    return .30;
  });
  const [mix, setMix] = useState(() => {
    try { return normalizeRelayMix(JSON.parse(localStorage.getItem(mixKey) || 'null')); } catch { return normalizeRelayMix(null); }
  });
  const result = useRef<RelayAudio | null>(null);
  if (!result.current) result.current = new RelayAudio(enabled, volume, mix);
  const audio = result.current;
  useEffect(() => {
    document.addEventListener('visibilitychange', audio.visibilityChanged);
    return () => { document.removeEventListener('visibilitychange', audio.visibilityChanged); audio.close(); };
  }, [audio]);
  const choose = (flag: boolean) => {
    setEnabled(flag); audio.settings(flag, volume, mix);
    if (flag) audio.unlock('ui');
  };
  const adjust = (input: number) => {
    const value = clamp(input, volume);
    setVolume(value); audio.settings(enabled, value, mix);
    try { localStorage.setItem(gainKey, String(value)); } catch { /* session only */ }
  };
  const adjustMix = (layer: RelayAudioBus, input: number) => {
    const next = { ...mix, [layer]: clamp(input, mix[layer]) };
    setMix(next); audio.settings(enabled, volume, next);
    try { localStorage.setItem(mixKey, JSON.stringify(next)); } catch { /* session only */ }
  };
  return { audio, enabled, volume, mix, choose, adjust, adjustMix };
}
