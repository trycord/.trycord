# Aether Resonance spatial-audio path

The first optional world-space audio path is in `frontend/src/features/activities/clientResonance.ts`. Existing `clientAudioMixer.ts` still owns the older activity tone buses and hard-coded stereo pan; no title and no Trycord chat/voice consumer is migrated.

- A game provides its own Web Audio context and may wire the mount into an existing gain bus using `mountAetherResonance(context, { destination, visibility: document, maxVoices, volume })`. The caller owns creating, resuming after input, suspending and closing the context. The mount never changes native `AudioListener` state.
- Send camera/player pose to `setListener({ position, forward, up })`. Position and distances use the same scene units. Each one-shot `playBuffer({ buffer, position, gain, referenceDistance, rolloff, maxDistance })` returns a handle for `setPosition(point)` and `stop()`. Accepts mono or stereo buffers; mono downmix means the result is a point emitter, not a stereo bed.
- Listener-relative bearing feeds Web Audio's equal-power stereo panner. The shared path applies inverse-distance gain and soft max-range taper; pose changes use a 12 ms target time constant. Independent mounts can keep independent listener poses when sharing the same audio context.
- Default cap is 12 active one-shots, configurable 1–32. Requests over capacity are rejected (no stealing or delayed queue). End callbacks, explicit stops, hidden-view handling (when a visibility source is supplied) and disposal release connections. Supply per-voice and bus gain to preserve mix headroom.
- Stereo pan / distance fade is not HRTF surround, Doppler, reflections, occlusion, reverb, procedural cockpit mixing, asset streaming or a claim that existing games sound different. This module has no backend dependencies or server work.

Run `npm run test:parity -- aether-client-resonance` in `frontend`. With Playwright and a Chromium binary, `CHROME_BIN=/path/to/chromium node scripts/qa/aether-resonance.cjs` uses real OfflineAudioContext sample buffers to verify left/right, distance attenuation, and moving listener/emitter state.
