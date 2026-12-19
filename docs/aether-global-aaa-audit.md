# Aether global graphics audit and first common contract

Scope: read-only audit of local integration base 96c0b9c9 and the adjacent
Activity, Velocity workshop, Relay and Scrapline branches, followed by pure
material-planning code in an isolated branch. Branch-local features and old
documentation are not proof of production deployment. This is not a report
that the global AAA brief has been implemented.

## Reuse the active renderer boundaries

| Area | Already in this source | Gate before expanding |
| --- | --- | --- |
| Real-time browser 3D | Shared lifecycle in clientThreeRenderer.ts: Three WebGPU candidate with timeout and WebGL2 replacement, bounded framebuffer, canvas ownership and context-loss recovery. Client-space renderer uses it for Andromeda. Scrapline's workshop/range and the Velocity workshop review force WebGL2. | Keep one shared Three host. Audit feature parity and measure both backends before asking Activities to switch. Fallback must be explicit, not a fake 3D canvas. |
| Existing browser world renderer | Relay owns relayWebGL.ts. Bridge and Blackout use clientWorldRenderer.ts to share that WebGL2/world path with a Canvas fallback. Legacy Velocity source still exists at this base, including vehicle modules that may be useful for Scrapline. | Preserve tested legacy features until equivalent in a mounted route. Velocity is replaced by Scrapline in product direction; do not resurrect a standalone Velocity release or remove reusable working code. |
| Dedicated non-3D surfaces | Sovereign and Containment contain SVG maps/instruments in this base. Their art should follow gameplay needs, not forced backend parity. | Compare actual readable states and presentation zoom. Do not mark new three-dimensional maps from shader-only review. |
| Authored materials | Relay shares generated color/relief arrays and explicit upload budgets with related renderer paths. Scrapline has actual sRGB albedo, linear packed roughness/metalness and tangent normals for its paint/rail/rubber, and reference hangar art. Both are game-specific bindings today. | Reuse texture/color semantics without changing either binding or silently choosing one global decoder/shader. Test title art across palette, near/mid/far distance, glare and motion. |
| Asset contracts | clientAssets.ts: same-origin fixed manifest paths, per-ID lease/byte bounds and request deduplication. clientRiggedAssets.ts adds GLB decode, independent rig state and shared resource disposal. clientGlbEnvelope.ts and clientTextureDimensions.ts enforce image/accessor constraints. Relay's operative mounts now import the loader; older notes saying no adopter are historical. | Extend these paths; do not introduce a second fetch/decode pool. Standalone PBR texture upload, generic packed material binding, archive streaming, KTX2, hot reload and editor asset import not demonstrated here. |
| Quality and pacing | clientRenderQuality.ts already has meaningful quality presets and frame-spacing governor; clientSceneLoop.ts handles activity invalidation/visibility. Selected games use those helpers. | Distinguish frame spacing, GPU time and server tick cost. Do not build a new shader/texture profile UI until it actually drives tested bindings. |
| Other worktree evidence | A previously reviewed Terraforge branch has separate voxel geometry/worker/first-person paths; that source and a previous asset-library experiment are not part of this active integration tree. Other branches alone do not prove availability on Trycord. | Recover verified assets/code when available, preserve separate world streaming and storage designs; no cross-branch merge or production rollout assumed. |

Existing presentation routes can evolve independently. Per-game immersive
level art, global dynamic shadow quality, SSAO/SSR, PBR light/probe parity,
volumetrics, global environment/time/weather systems, terrain synthesis, tight
frame budgets, physical-device graphics verification, a universal scene
editor, network authority, ecosystem releases and a global shipping pipeline
are **not delivered** by this contract. The Pi runs hosting, chat, assets and
game simulation as separately verified; it does not render these scenes.

## Material semantics and intentionally unsupported features

clientMaterialContract.ts plans a material without touching a renderer. It
declares independently bounded resolution variants, role color spaces, and
textureless scalar fallback. It uses clientTextureDimensions.ts for PNG/JPEG/
WebP header checks. A caller that proceeds must pass selected file limits to
the existing same-origin clientAssets.ts pool, handle aborts, and own its
renderer's texture binding/lifecycle. A successful plan is not a successful
GPU upload, image decode or shader feature test.

- Base color and emissive are sRGB textures. Normal/detail normal, ORM,
  height, layer mask, clearcoat, anisotropy, transmission and thickness
  are data channels and stay linear. ORM packs occlusion R, roughness G
  and metalness B, not albedo or alpha. Existing procedural bindings are
  not changed. Future adapter docs must also state emitted tangent-normal
  conventions and how detail normals blend.
- Roughness/metalness factors remain within [0,1]. Base RGB and emissive are
  independent; emissive is bounded and not used to fake ambient light.
  The planner does not implement energy-conserving shading. The later
  adapter must validate BRDF and light/environment response, including
  correct diffuse reduction for metals and layered/specular energy.
- Explicit capabilities gate advanced maps. If unsupported, leave out
  advanced texture work and return the unsupported feature names. Scalar
  fallback is documented, not rendered as an imitation. Detail-normal,
  height/parallax, clearcoat, anisotropy, approximated subsurface,
  transmission, layer/mask/decals, terrain blending and weather are
  declarations only until an adapter supplies tested behavior. No virtual
  geometry displacement, analytic decal projection, physically real
  subsurface integration, or interoperable weather payload is implied.
- Authoring guidance: 512–1024 minor, 2K standard, 4K hero, exceptionally
  8K Cinematic source. This initial runtime planner caps decoded maps at
  1024/2048/4096 edges depending on tier; 8K here is **source metadata**.
  Existing local ClientQuality controls map Potato/Low to performance,
  Medium/High/Adaptive to standard, and Ultra to cinematic when budgets
  allow. Missing maps fall down; a pressure bound falls down entire tiers,
  then to scalar material. Adaptive resolution is not an asset churn loop.
- The budget sums maximum transferred bytes and complete RGBA8 mips across
  selected maps, conservatively counting possible aliases. That is not
  observed GPU allocation. Compression, target formats, sampler and
  GPU layouts, render targets, shadows, geometry residency, and a
  total active-scene/page budget require separately measured handling.

## First acceptance and follow-up

Existing and new unit tests verify budgets, color/data split, fixed
downward variants, texture-size enforcement, exact mip estimation,
known unresolved features and fallback. The file-based planner remains separate from the renderer. The first route pilot
uses the common Three binding for Scrapline paint, alloy and rubber maps
only; it shares role semantics with the planner and preserves existing
lease, texture generation, and upload ownership. Next, record browser per-scene
budgets and compare the same live scene
at three distances under WebGL2. Verify cancellation, unsupported
features, context loss and return to app, then check WebGPU and
representative physical devices. Do not touch production or rewrite
multiple Activities until those gates pass.
