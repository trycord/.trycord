# Aether particles, first pass

`clientParticleCore.ts` owns the bounded, client-only pool. `clientParticleThree.ts` presents its state in the existing Three/WebGL client. Gameplay code publishes effect requests as a consequence of real events; particles must not create damage, collisions or replicated state. The Raspberry Pi performs no particle work.

- Call `mountAetherParticles(scene, { profile, reducedMotion })` once per scene and `dispose()` on teardown.
- `burst({ kind, origin, direction, color, count, speed, spread, lifetime, size, seed })` accepts four presets: sparks, soft flash, drifting smoke and trail. Color is sRGB hex; position, speed and size use the scene's units; spread is a cone angle in radians; time is seconds. Omit direction for spherical scattering.
- Advance with one bounded display delta per frame (or chosen presentation ticks). An `advance(0)` flushes new effects without aging them. Use `clear()` on scene reset. No DOM access, browser globals, random assets or third-party texture files are needed.
- Low/medium/high/ultra cap live slots at 96/256/560/960 per mounted scene, with smaller per-event caps. Requests above capacity are dropped; no unbounded emitters. Reduced motion disables smoke, caps bursts/live slots, and reduces intensity, motion, and size.
- Instanced camera-facing quads use up to two draw calls per mount: additive light and alpha-blended smoke. Materials include procedural analytic glow, streaks and noise. The soft glow does not require full-screen bloom. Lighting is emissive/illustrative, not a source of dynamic point-light shadows.
- Smoke is not sorted particle-by-particle; no depth soft intersections, geometry collision, HDR bloom/compositor, WebGPU renderer, texture streaming, physical fog or AAA material library are provided by this core. Normal opaque-scene depth occlusion is retained. The module does not claim GPU throughput measurements.

## Verification

Run the five parity tests with `npm run test:parity -- aether-client-particles` from `frontend`. With Playwright and Chromium (set `CHROME_BIN` if needed), `node scripts/qa/aether-particles.cjs` opens two local WebGL2 viewports and verifies actual glow, opaque depth occlusion, fade, reset and independent rendering after one renderer is disposed.

## Continuous Flux ribbons

`mountAetherFluxRibbon(scene, options)` is an additional client-only WebGL2 renderer for a continuous path (as distinct from the soft sprite trail preset). It attaches one additive, depth-tested indexed draw mesh per ribbon; allocate a bounded number only for active effects and dispose them on teardown.

- Feed positions to `sample({x,y,z})` as a source moves. The path spaces accepted points by distance, carries partial travel across frames, and interpolates sample ages on accepted segments. No draw geometry is allocated per input.
- `advance(dtSeconds)` ages and uploads one display frame (zero flushes new samples). Width and opacity taper by sample age. The renderer expands the stored positions into perspective-aware camera-facing geometry; it does not draw repeated billboard stamps.
- Use `breakTrail()` for jumps, emitter switches, or respawns so old segments fade independently. An input displacement over `maxSegment` (default 0.35 scene units) also starts a new section; tune it to the expected fastest displacement. For safety no more than 24 points can be inserted for any sample, and no more than 144 can remain live (72 default). Reduced motion lowers the cap and opacity, draws a thinner/shorter trail and samples less densely.
- The API uses the mounted node's local space (world coordinates when adding directly to an untransformed Scene). This is a cosmetic engine utility, not projectile state. No particle collision, WebGPU material, global bloom, or GPU benchmark claim. One strip may self-overlap on very tight hairpins; emissive blending is intentional.
- Run `npm run test:parity -- aether-client-flux-ribbon` from `frontend`. The client-only fixture `node scripts/qa/aether-flux-ribbon.cjs` requires Playwright/Chromium and validates active, discontinuous, and faded strips on actual WebGL pixels.
