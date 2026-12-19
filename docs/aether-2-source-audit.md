# Aether 2.0: source audit and migration gates

**Baseline:** `838038d369140ea524ead1295ea00120b9b5fb07`; tree
`81b18287c50c43efbb4ed14282fb003ec13f0bc3`. This is a local review tree,
not proof of a release. The names below are proposed subsystem boundaries,
not claims that packages of those names already exist. **Runtime** means
used by a title in this tree; **preview** means used only behind an opt-in
or in a local test; neither implies deployment.

Frontend paths below are relative to `frontend/src/features/activities/`
unless otherwise stated.

| Area | Source-backed baseline | What is not established |
| --- | --- | --- |
| **Render** | Runtime: `clientThreeRenderer.ts` owns the Three canvas, tries WebGPU and replaces it with WebGL2 on failure, and bounds resize/context recovery. `clientSpaceRenderer.ts` uses it for Andromeda. Bridge/Blackout use `clientWorldRenderer.ts` sharing the Relay world path with fallback; Relay owns `relayWebGL.ts`. Scrapline workshop/range are opt-in WebGL2 consumers. Containment and Sovereign have dedicated SVG surfaces. `clientRenderQuality.ts` and `clientThreeProfiler.ts` provide quality/pacing and local counters. | Cross-backend feature parity on physical devices, formal render graph/clustered forward, shared probe/GI/shadow/SSR/volumetric stack, temporal upscaling, GPU budgets across games. Relay should remain on its renderer until an evidence-backed bridge exists. |
| **Flux** | Preview: `clientParticleCore.ts` creates a bounded CPU pool; `clientParticleThree.ts` presents four kinds with up to two instanced batches. `scraplinePulseVisuals.ts` and `ScraplineDriveReview.tsx` bind it to a real projectile workflow. The simulated projectile and hit are independent of cosmetic effects. | GPU compute, true ribbons/mesh/flipbooks, sub-emitters, collisions, soft depth intersections, distortion and shared HDR post-bloom. Current soft glow is an analytic shader, not a bloom pipeline. No editor or universal consumer adoption. |
| **Surface** | `clientMaterialContract.ts` plans variants, linear versus sRGB roles and byte/decoded mip bounds; it does not upload textures. `clientThreeMaterials.ts` is a runtime Three binding; `scraplineSurfaceLibrary.ts` uses it for the Scrapline preview palette. Red Basin has separate original terrain maps; Relay has title-specific materials and upload diagnostics. | Central residency/eviction and compressed streaming, validated layered BRDFs/weathering, decal projection, parallax, clearcoat/anisotropy/transmission across backends, shared runtime material authoring. |
| **Dynamics** | Runtime: `backend/src/services/activities/physics/vehicle.mjs` exposes the former Velocity vehicle model; Relay has dedicated backend simulation. Preview: `scraplineAssembly.ts`, `scraplineSimulation.ts`, `scraplineFlight.ts`, and `scraplineLocalMatch.ts` run an editable blueprint with a 60 Hz simulation, orientation-sensitive lift/propulsion, local part damage/detachment, and repair. | Shared rigid-body/constraint abstraction, contact/collider parity for arbitrary machines, authoritative Scrapline PvP, whole-game deterministic networking, benchmarked Pi capacity. The 60 Hz constant is a configured step, not measured throughput. |
| **Motion** | Runtime/preview: `clientMotion.ts` supplies distance-phase/frame blending and angle smoothing; Scrapline track motion and former Velocity scenes are consumers. Bridge has `bridgeCoolingMotion.ts` and state-driven presentation; Andromeda has orbital/ship presentation. Relay has title-level locomotion/viewmodel and rigged assets. | Shared authored-animation state machine, retargeter, full IK, ragdoll transitions, facial animation and animation LOD. Existing GLB rig support is not proof of believable full-movement coverage. |
| **World** | Runtime: authored game-owned environments/maps (Relay, Bridge, Blackout, Andromeda). Preview: `scraplineRedBasin.ts` samples the terrain for local physics and render; `scraplineRedBasinScene.ts` handles its art. | Reusable chunk streaming, water/weather/vegetation/floating origin or persisted world runtime. Basin cliffs beyond the playable area are scenery, not promised collision cover. Terraforge's voxel worker/first-person artifacts live outside this baseline. |
| **Resonance** | Runtime: `clientAudioMixer.ts` uses Web Audio with bounded effects/environment voices; `clientTurnAudio.tsx` and Blackout consume it. Relay has separate `relayAudio.ts` and `relaySoundDesign.ts`. | Common spatial emitters, occlusion/zones/reverb, surface-to-footstep binding across titles, shared mechanical mix and verified voice integration. |
| **Intelligence** | Runtime: Relay server bot code/tests. Preview: a local training bot and match rules in `scraplineLocalMatch.ts`. | Shared navmesh/aerial routing, group behavior and measurable AI budgets across arbitrary vehicles and titles. A local opponent is not multiplayer or general navigation. |
| **Fabric** | Runtime: `backend/src/routes/activity.js`, title services and `session-budget.js` implement game-specific admission, authority and bounds. Relay `relayPrediction.ts`/`relayInputAcks.ts` handle title-specific client correction; Bridge has shared crew authority. | Generic entity replication with interest management, shared dedicated-server protocol, session migration or authoritative Scrapline transport. Do not copy cosmetic particle, rig or every-bone state into packets. |
| **Core** | Runtime shared pieces: `AetherGameStage.tsx`, `clientInput.ts`, `clientSceneLoop.ts` and resource lifecycle in the renderer; `clientFixedClock.ts` provides bounded fixed/client clock logic. Title-owned state and authority remain independent. | Universal ECS, worker scheduler, unified serializable scenes/save contracts. Introduce only the APIs consumed by real title code; no empty subsystem hierarchy. |
| **Studio** | Renderer diagnostics, `RelayGraphicsDiagnostics.tsx`, browser QA harnesses and offline asset recipes exist. | No integrated scene/material/VFX/animation/terrain editor found in this tree. Start with a developer-only in-engine effect lab plus counters, not a public settings shell. |
| **Assets** | `clientAssets.ts` bounds same-origin manifest entries/leases and deduplicates loads; `clientRiggedAssets.ts`, `clientGlbEnvelope.ts` and `clientTextureDimensions.ts` add validated GLB decode/texture limits. Relay mounts use the rig path. `frontend/scripts/art/scrapline-red-basin-materials.py` is an editable original map recipe. | End-to-end source/licensing manifests for every title, normal baking/export QA, KTX2/Basis transcoding, streamed texture residency and shared LOD generation. A planner's mip estimate is not measured GPU allocation. |
| **Platform/WASM** | Three host provides browser GPU abstraction; `ActivityPlatformGate.tsx`/`activityCatalog.ts` gate desktop versus mobile; `scraplineHostStorage.ts` and `scraplineAuthEntry.ts` are seams for host services, not an external auth implementation. | No evidence here of a portable native runtime/backend, generic native auth or measured Aether-wide WASM acceleration. Electron/wrapper/native targets are future candidates, not browser APIs. |

**Release mismatch to handle explicitly:** In this baseline, the desktop
Scrapline preview uses `VITE_SCRAPLINE_PREVIEW=1` and the existing Velocity
entitlement; unflagged catalog builds still expose legacy Velocity. Keep that
compatibility visible in QA and settle the replacement through a controlled
release gate, not by bringing back Velocity as a new product. Terraforge and
Metropolis are not playable routes in this tree; recover Terraforge's separate
work, and treat Metropolis as planned until source and a mounted route exist.
Blackout, Containment and Sovereign remain in the cross-title preservation set.

## Acceptance and measured evidence

- Existing `docs/aether-particle-engine.md` records profile capacities of
  **96/256/560/960** live particles and **up to two** instanced draw batches
  per mounted scene. These are configuration/implementation bounds, not
  observed FPS or GPU throughput. Its Chromium harness checks visible glow,
  depth occlusion, fade/reset and independent context lifetime on WebGL2.
- Existing `docs/scrapline-red-basin.md` records a mounted 35-part
  Goldfinch blueprint save → workshop → flight → return and two original
  terrain material sets with 1024² maps. Neither proves title-wide quality,
  multiplayer, or server headroom.
- `docs/aether-standalone.md` records software WebGL2 viewport measurements
  (75%/100% gave 960/1280 backing pixels for a 1280px-wide Andromeda desktop
  viewport) and a disposable two-account Bridge mission/session check.
  This is prior checkpoint evidence, not a fresh run on this tree.
- Capture actual route and source revision, hardware/backend, profile and
  image/recording. Measure cold/warm asset transfer and startup, p50/p95
  client frame time, GPU timings where supported, draw calls, effect caps,
  texture estimates and authoritative server p95 tick/peak memory separately.
  Use an unaffected title alongside the pilot, context-loss/restore checks,
  and account/reopen isolation. No physical-device, WebGPU-effect, or Pi
  performance numbers are inferred from software-WebGL captures.

## Sequence: parallel changes with shared gates

1. **Freeze the baseline**, per-title renderer/authority paths and visible
   failures. Add diagnostics to existing consumers and establish a mounted
   Scrapline Proving Ground/Red Basin replay; keep media and launch proof real.
2. **Connect Render, Surface and Flux** through narrow capability, budget and
   effect-event contracts. On Scrapline, show the same authored craft and
   firing event on WebGL2 and WebGPU wherever supported; preserve CPU fallback,
   paintable wing edges, clean pale forms and readable saturated effects.
   Test zero/low/high effects for invariant hit and damage timing. This is
   stylized art with modern fidelity, not gritty realism for Scrapline or a
   palette change for the other titles.
3. **Run bounded Dynamics and Motion tracks** while retaining current fixed
   step and blueprint identity. Test force direction, flight/ground handling,
   detach/repair, track and wing presentation with asset/animation events.
   Do not expose a simulated rigid-body integration until replay, colliders,
   generated-body lifetimes and fallback match the exercised rules.
4. **Build World, Resonance, Intelligence and Fabric from concrete consumers**:
   sampled arena terrain, propulsion/surface audio, valid-blueprint opponents,
   and authoritative sessions/replication. Snapshot game state, not graphics.
   Keep communication latency and resource limits under mixed load as explicit
   Pi gates before tuning match capacity.
5. **Promote tools only after real use:** effect/material previews, asset
   validation, renderer/collider diagnostics. Migrate one route at a time,
   retaining title-owned rules and menus; abstract identity/storage/transport
   behind host interfaces for eventual Scrapline independence, without
   shipping standalone distribution now.

## Physics/WASM candidate benchmark, not a migration decision

Keep the existing TypeScript simulation as the control. Prototype a narrow
compound-body/query/constraint adapter only after collecting its profile.
Compare [Rapier JS](https://www.rapier.rs/docs/user_guides/javascript/determinism/)
and [JoltPhysics.js](https://github.com/jrouwe/JoltPhysics.js/)
([native constraints and runtime notes](https://jrouwe.github.io/JoltPhysics/index.html)).
Confirm package/build variant, supported features, licensing and release
integration before selection. Rapier documents specific build, ordering and
input requirements for reproducible simulation; neither library proves
application-level determinism. Compare the same blueprints, fixed timestep,
input/event replay, collider topology and detach/restore rules on desktop
browsers and the actual Pi. Record warm/cold startup, package bytes, p50/p95
steps and maximum catch-up, working memory, transfer and marshaling overhead,
repeatability hashes for relevant gameplay outputs, and identical gameplay
assertions. Check worker/thread startup and deployment requirements separately.
Use opt-in adapters and one client/server data contract; move only measured
bottlenecks to WASM without putting graphics on the Pi.
