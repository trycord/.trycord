# Aether foundation: browser scene lifecycle

Bridge, Blackout and Velocity already use the same WebGL 2 world renderer, compositing to a local 2D canvas and retaining a software fallback. Relay owns that renderer today. Andromeda, Sovereign and Containment draw their maps and instruments with SVG and HTML; Sketch Together uses Canvas. These activities do not need to converge on a single graphics backend.

The first shared Aether component, `frontend/src/features/activities/clientSceneLoop.ts`, schedules presentation frames for the Bridge cockpit and Blackout first-person view. Multiple resize, state and input events coalesce into one pending animation frame. A callback requests another frame only while movement needs it. A hidden document cancels the queued frame and releases held inputs. Returning to the document schedules a fresh frame without carrying elapsed time across the pause. Disposing a viewport removes listeners and resize observation; the viewport still disposes its own GPU resources.

The scheduler does not own mission ticks, AI, controls or network state. Existing presets, save formats, admission and multiplayer authority are unchanged. No WebGPU, new quality settings or asset pipeline is introduced by this slice.

Validation: run the `client-scene-loop`, `bridge-activity`, `blackout-scene` and `sovereign-blackout-decisions` tests plus the production frontend build. Browser tests should include the real activity routes, standing still and moving, resize, a visibility cycle and disposal. A headless WebGL run using SwiftShader checks functionality rather than native GPU speed. The previous Relay CPU callback benchmark is documented in [Relay overhaul](relay-overhaul.md).

For the authenticated cockpit browser smoke, build first and run
`CHROME_BIN=/path/to/chromium node frontend/scripts/qa/aether-cockpit.cjs` from the
checkout (make `playwright-core` available like the other browser QA scripts).
Add `--software` to disable WebGL. Both paths were checked against disposable
SQLite instances: keyboard look changed rendered pixels, a simulated hidden
document suppressed draws, returning repainted and resizing changed the canvas
width. This was not a physical-device or GPU performance test.

## RC15 reference run

The existing two-client Relay QA ran against a disposable SQLite server in
headless Chromium 145 at 1440 × 900. With Canvas 2D forced, the Medium render
callback median was 2.4 ms (p95 6.3–6.6 ms); Low was 1.8–2.1 ms (p95 3.9–6.4
ms). Median frame interval was 16.7 ms on both, with p95 between 16.8 and
33.4 ms. One client's measured snapshot payload was 9.5–9.8 kB/s, and input
was about 1.0 kB/s, excluding wire overhead. Reproduce the primary measurements:

```sh
RELAY_RENDERER=canvas2d RELAY_PROFILE=1 QA_PORT=10193 CHROME_BIN=/path/to/chromium \
  node frontend/scripts/qa/relay-versus.cjs
```

These are single-host reference measurements, not GPU timings, backend-only
CPU/RAM measurements or evidence of improved Relay performance. Relay was
not migrated in this slice. An existing context-loss QA script stopped at an
outdated admin selector before gameplay; context-loss recovery still needs
an updated end-to-end check.

## Next migration gate

Separate the shared world-renderer interface from Relay-specific presentation
before introducing a WebGPU implementation. Keep the existing WebGL 2 and
Canvas fallbacks until feature parity is verified, and test with real device
GPUs and narrow touch viewports. Expand only settings that a renderer actually
implements. Keep Activities admission, simulation, voice, and persistence
outside the browser presentation layer.

## World-only renderer boundary

`clientSceneTypes.ts` defines browser draw geometry and the camera without
depending on a game. `clientWorldRenderer.ts` provides a world-only draw and
disposal boundary for Bridge, Blackout and Velocity. The adapter still uses
the existing shared WebGL 2 implementation and exactly the same Canvas
fallback. No shaders, material output, resources, gameplay, or Relay-specific
passes changed. Legacy GPU internals remain in `relayWebGL.ts`; this adapter
does not claim to separate those internals or add a new renderer. The same
cockpit QA harness also checks rendered Velocity input and resizing.

## Bridge scheduler comparison

A rendered solo rescue at 1180 × 840 in Chromium 145 with Canvas 2D forced:
in a three-second stationary visible window, cockpit animation callbacks
fell from 181 (RC15) to 59 (Aether), while paint markers stayed at 60 versus
59. In a separate three-second simulated hidden window, cockpit timer
callbacks fell from 31 to zero, with zero paints in both builds. Keyboard
look still changed the canvas after visibility returned in both builds.

Build each checkout, then run `CHROME_BIN=/path/to/chromium node
frontend/scripts/qa/aether-cockpit-profile.cjs /path/to/checkout` separately
with `playwright-core` available. This counts callbacks from Bridge's compiled
activity and scene-loop modules and uses a synthetic visibility event to
separate scheduler work from the browser's own background throttling. It
does not measure CPU time, memory, GPU performance, or device FPS.

## Opt-in Adaptive resolution for Bridge

Bridge solo and crew expose the same browser-local **Graphics** setting.
Medium remains the default; Potato through Ultra keep their existing scales.
Adaptive starts at Medium's 0.76 scale, steps through a bounded 0.50–1.00
range, and keeps Medium material detail. It lowers resolution after 12
consecutive painted-motion frame intervals of at least 29 ms and raises it
after 120 at or below 19 ms. Idle, hidden, blurred or stale intervals do not
count. Frame spacing is not GPU execution time and may reflect other browser
work; this mode does not promise a target frame rate. Fixed modes never
consult this governor. No render choice is transmitted or used for gameplay.

Only the chosen preset persists in local storage; the current adaptive scale
starts fresh on each viewport. Unavailable storage does not prevent use.
Custom is not exposed because this slice does not implement independent
graphics tuning.

## Integrated capabilities

- Bridge, Blackout and Velocity use the shared world boundary and
  visibility-aware scheduling. With real WebGL context loss induced in
  Chromium, all three switch to Canvas 2D and keep running the same scene.
  After building, run `aether-cockpit.cjs --lose-context` for this path.
- Bridge's Adaptive preset is real and opt-in. The browser test injected
  slow frame intervals and observed the backing width change from 620 to
  539 pixels, then return to 620 when Medium was selected. This verifies
  the governor, not native device performance.
- [Browser audio](aether-audio.md) is integrated in Nightglass, with
  gesture activation, local volume and cleanup; Trycord voice is separate.
- The [asset pool](aether-assets.md) is tested infrastructure. No game
  uses it yet and it does not decode glTF or allocate GPU resources.
- The [Velocity reference replay](velocity-simulation-profile.md)
  preserves deterministic race state on both tracks and measures the
  pure simulation loop separately from browser rendering.

These changes do not migrate every Activity to a new backend. PBR materials,
skeletal animation, general rigid-body physics, broader mobile verification,
and new authoritative networking remain separate work.

The cockpit harness also runs with `--mobile --software`: Chromium at
390×844, coarse pointer, and dispatched touch contacts exercises Bridge and
Blackout walking and Velocity throttle, then checks resize/resume. This is
browser emulation, not physical iOS/Android testing.

## Bridge station-focus motion

Focusing a station moves to the same existing station position, then eases
the camera orientation toward the console over 220 ms. Taking over with
manual look or movement cancels the turn immediately. Choosing a different
station starts from the current orientation. If reduced motion is enabled,
the previous instant behavior applies; enabling it mid-turn finishes
immediately. The effect holds no timer, stops after its final frame, and
does not interpolate across world geometry or alter simulation, collision,
network state or crew permissions.

## Touch input routing and 3D space navigation

Relay, Bridge, Blackout and Velocity share input-capability detection.
Primary coarse input enables touch controls on entry; actual touch, pen,
or mouse interaction can change the mode on hybrid devices. A narrow
desktop viewport alone does not trigger game controls or rotation prompts.
Bridge, Blackout and Velocity do not require landscape; Relay retains its
existing touch landscape prompt.

Andromeda uses the [Aether Three renderer](aether-three-renderer.md) for
both the galactic and stellar views. The browser tries WebGPU, then WebGL 2;
the server does not initialize either. For the playable scope and current
verification, see [Andromeda](andromeda.md). The old decorative starfield
pilot is not used by the game.

## Bridge emergency light

The shared world pass supports one optional local fill with squared-distance
falloff. Bridge uses the same critical heat and hull thresholds as its
instrument displays. The light stays steady; it does not flash, change
gameplay state, or add network traffic. Leaving the warning restores the
normal look. WebGL shades each pixel; Canvas approximates at face centers.
This is decorative fill, not a shadow or PBR system.

The browser fixture renders the existing cockpit through both WebGL 2
(SwiftShader) and Canvas with a normal simulated ship, a critical heat
reading, then a restored ship. It compares pixels and asserts that clearing
the warning produces the original image, with no native GPU speed claim:

```sh
CHROME_BIN=/path/to/chromium node frontend/scripts/qa/aether-bridge-light.cjs
```

## Relay android character pass

Play now uses anatomically proportioned androids for humanoid opponents.
The head is sculpted in profile rings with an artificial brow, jaw, cheek
planes and eye modules. Both detail meshes stay aligned with the previous
gameplay rig. Locomotion drives opposing arm and leg swings; the first-person
pass uses separately fitted segmented grips and cuffs. The existing
reduced-motion behavior and screen-space emitter alignment are unchanged. The existing separate
viewmodel draw pass follows the same separation of player-facing and
world geometry described in [Epic’s first-person rendering documentation](https://dev.epicgames.com/documentation/unreal-engine/first-person-rendering?lang=en-US).
Practice’s hovering target drones are a separate gameplay object.

This is an optimized procedural rendering pass, not a weighted glTF
character pipeline. It does not add imported skeletons, hand/foot IK,
reload functionality, or anatomy-specific hitboxes. These are separate
implementation and gameplay-validation gates; no footage has been updated.

### Anatomy-first android surfaces and detail budget

The previous close mesh used separate plate shapes. The new form connects
the pelvis, waist, rib cage, clavicles, and collar with changing cross-sections
and follows the same principle down each limb. The coarse mesh retains that
body shape with fewer cross-sections and without small armor plates.
[OpenStax’s pectoral girdle reference](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-1-the-pectoral-girdle)
informed the placement of the shoulder mass. [Valve's Half-Life model format](https://github.com/ValveSoftware/halflife/blob/master/engine/studio.h)
is a reference for the distinction between the mesh, texture detail, and
animation. This update does not import Valve assets or add skeletal skinning.

In the Ember reference pose, the new close model is 4,732 triangles
(previously 1,180), while coarse is 510. At most one nearby visible android
gets the close mesh on Medium, two on High, or three on Ultra. Canvas
fallback caps it at one, and Low/Potato keep the coarse path. Hitboxes,
authoritative movement, eye and emitter positions are unchanged.

A local synthetic browser fixture renders nine moving nearby targets.
Sampled JavaScript render-call medians on Canvas 2D for Low/Medium/Ultra
were 6.6/8.6/9.5 ms before and 6.8/6.5/7.4 ms after. These short samples
are not FPS or GPU measurements. Headless WebGL 2 used SwiftShader; in
the final candidate the Ultra median was about 40 ms and p95 exceeded
100 ms on that software renderer. Native GPU and device performance are
not established. Reproduce the comparison with:

```sh
CHROME_BIN=/path/to/chromium node frontend/scripts/qa/relay-android-profile.cjs /path/to/checkout
```

## Graphics presets in Velocity and Blackout

Velocity's pre-race and pause menus and Blackout's expedition menu now use
the same accessible preset control as Bridge. Each activity saves its choice
separately on the device. Medium preserves the previous framebuffer size at
the same viewport and DPR. Blackout and Velocity change resolution only;
their material quality, simulation, timers and controls are independent of
the preset. Adaptive samples consecutive moving or racing frames only.
Custom is omitted until independent settings are implemented.

The mounted preset tests use DOM and a mocked draw surface to measure canvas
dimensions after real menu actions; they are not browser pixel or device FPS
tests.

## Held movement and driving inputs

Bridge, Blackout and Velocity share an action tracker that remembers physical
keys and pointer contacts separately. Releasing a key, losing a touch contact,
or failing pointer capture only removes that source. An action stays held
until its final source releases. Route, pause and visibility resets still
clear all sources; the existing movement, camera and racing simulation are
unchanged. DOM and action tests exercise multi-contact cancellation and
Velocity's W/Up Arrow throttle alias.

## Distance-based geometry detail in Bridge

Bridge now swaps its two exterior vessel models, not only the framebuffer
resolution. Potato/Low use reduced silhouettes; Medium/Adaptive use at most
the existing standard models; High/Ultra can show the new tapered hulls,
raised modules, nacelles and radiator parts as the vessel nears the camera.
The switches are measured from the camera to the vessel and use a deadband;
switching ships or quality starts a fresh selection. Shape swaps do not affect
the ship's placement, playable cockpit, controls or mission simulation.
The reusable selector lives in `clientMeshLod.ts`.

## Dedicated game viewport

The signed-in activity routes for Relay, Bridge, Andromeda, Containment,
Blackout, Sovereign and Velocity mount into the same viewport-sized portal.
The existing app shell stays mounted beneath it, and each game's access
check, UI and exit route remain its own. Embedded voice room launches for
Bridge and Relay and Relay popout use the same presentation. This does not
change any voice or session protocol. The CSS viewport works without
browser fullscreen permission. Where eligible, the browser-fullscreen
control uses an explicit click and exits back to the same CSS viewport
without remounting the running game. Relay keeps its own native display
control; Velocity retains the uninterrupted cockpit without a second bar.

## Integrated activity checkpoint

This development candidate combines the dedicated game viewport with Relay's
shared visibility-aware scene scheduling and the shared optional audio mixer
in Containment and Sovereign. The latter two retain their current interfaces
and simulation. A shared subsystem in a game does not mean that its entire
renderer or input stack has migrated.

The Aether Three host gives WebGPU initialization three seconds, including
adapter and device allocation. When it cannot finish, it tries WebGL 2 before
reporting graphics unavailable. Closing the viewport cancels startup and
releases any allocated device; a device returned late is destroyed rather
than mounted. This is separate from recovery after an active WebGL 2 context
is lost. To reproduce a stalled WebGPU probe against the real Andromeda route,
set `QA_STALL_GPU=1` when running `frontend/scripts/qa/andromeda-3d.cjs`. The
fault is synthetic, but fallback runs the actual 3D scene in Chromium.

Release gates still open: merge with the current product baseline and
verify the complete feature matrix; finish the remaining shared renderer,
physics, audio, input and networking integrations from the Aether brief;
measure asset and frame budgets on real mobile and desktop GPUs; exercise
permissions, voice continuity, reconnection, and cleanup in mounted games.
Do not start game-specific map rebuilds before verifying the engine and its
migrations. A 2D inset or a graphics-unavailable fallback is not the primary
world for a game whose design requires 3D.

Checkpoint verification (Chromium 145, SwiftShader, disposable authenticated
Trycord instances): 36 focused frontend tests and 61 simulation tests passed.
A stalled adapter fell back to an orbitable WebGL 2 galaxy on desktop and
emulated landscape touch. The desktop system view recovered from an induced
WebGL loss, kept the selected body, and returned to the saved campaign.
Bridge, Blackout and Velocity (Finch) passed rendered input, hide/resume and
resize. Relay Practice passed hidden-tab and mouse direction checks; its
full Practice and multiplayer gate is not established by those checks.
Containment and Sovereign each resolved turns with opt-in sound and released
their audio context on returning to the menu. A physical phone, hardware
WebGPU, long-running performance and production deployment were not tested.

### Local Three renderer profiler

An Activity or local fixture can opt a viewport into profiling by passing
`profile: true` to `openAetherThreeRenderer` in a Vite **development** build.
Read it on demand with `getProfileSnapshot()`. The method returns `null` for
normal viewports, production, disposal, or a temporarily unavailable backend.
No Activity turns it on by default and the data never leaves the browser.

- **Render call wall time** brackets the synchronous JS submission. It includes
  any time blocked inside the call, but does not measure asynchronous GPU work.
- **Submit interval** measures gaps between visible profiled calls, not display
  FPS. Idle gaps above 250 ms are excluded and counted; on-demand renderers can
  have sparse interval samples. Both windows retain the latest 180 values with
  nearest-rank p50 and p95. Resizing or replacing a backend resets the window.
- **Drawing buffer** is the actual WebGL pixel buffer or WebGPU canvas backing
  dimensions. **Counters** describe the last submission, including renderer
  passes, and Three's active geometry/texture object counts. Missing counters
  are `null`, not zero. GPU timing, hardware VRAM and asset-load latency are
  unmeasured and are always `null`. These numbers do not benchmark a Pi server.

From `frontend/`, run `node scripts/qa/aether-three-profile.mjs` with
`CHROME_BIN` and Playwright installed. The fixture verifies render counts,
backing dimensions, idle accounting, resize reset, and explicit production
disablement. It attempts both WebGL2 and automatic backend selection, and
reports the backend actually used.
