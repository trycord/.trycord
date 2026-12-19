# Aether motion audit: Bridge and Andromeda

Source baseline: 49a41bee in the local integrated preview. This pass adds
one Bridge mechanic's presentation; it does not migrate Andromeda, claim
all-game animation, or advertise a motion feature to Metropolis.

## Bridge

- Authority lives in backend/src/services/activities/bridge/simulation.mjs
  (solo and crew use the same validated ship state). Engine/coolant/shield/
  communications allocations, temperature, phase, approach, and recovery
  already change for real. They are not keys a decorative animation writes.
- BridgeViewport uses the existing clientSceneLoop and clientWorldRenderer;
  the same authored faces reach the current WebGL2 and Canvas paths. Station
  camera focus already eases orientation unless reduced motion, while keeping
  its positional cut to avoid crossing furniture. Exterior vessel geometry
  moves with actual phase/leg and mesh LOD. Emergency fill and panel lights
  already reflect actual status. The rear hatch is modeled sealed; there is
  no secondary walk-through room or hatch-interlock state in this base.
- First new motion: at Engineering mount, an actual coolant-bus diagnostic
  is shown on the console. The viewport samples ship elapsed time and
  allocated coolant units to open twin shutters and vary rotor speed; cutting
  power coasts it to rest and closes the intake. The status text and segment
  indicators use the real allocation, with the existing high-heat threshold
  for warning. This is a read-only depiction, not a second coolant simulation.
- The pose is driven by already-arriving mission updates, not a new
  animation interval, GPU surface or backend tick. The view clamps a long
  snapshot gap, freezes during pause/terminal frames, and under reduced
  motion preserves the status and aperture without turning the rotor. Replay
  resets the pose with mission time. No gameplay, matchmaking or network
  changes; no new sound, cockpit model, room door, seat rig or crew capture.
  Crew uses the same component, but this pass's full browser proof is solo,
  not a remote two-player session.

## Andromeda

- AndromedaActivity derives the actual mining industry's travel/build
  projection and online/offline station state from its campaign model. The HUD
  progress is calendar/round based. In-system geometry reflects the active,
  offline or under-construction style through andromedaOrbitalStation.ts;
  the construction vessel is currently drawn at its current system's
  contextual location, not animated along a simulated world-space route.
- The real galaxy and stellar scenes draw through clientSpaceRenderer.ts and
  the Aether Three host. Orbit guides, deterministic haze/belt patterns
  and selected-object transforms exist. Current kinetic ship effects in
  andromedaShipPreview.ts are opt-in visual tests from the in-system preview,
  not authoritative fleet fire, simulated combat, damage, or transport.
- A later real motion pass should start with the live industry job: animate
  a deterministic local construction phase or online indicator only from
  existing assignment/calendar state, stop on pause/leave, and preserve
  static accessibility. Do not invent campaign ship trajectories, docking
  constraints, formations, orbital motion or fleet battle animation until
  corresponding authoritative positions/actions and transition contracts
  actually exist.

## Verification

Run the Bridge cooling/geometry/simulation/unit suites and the normal
frontend build. On a Chrome/Chromium host with playwright-core available:

```sh
CHROME_BIN=/path/to/chromium node frontend/scripts/qa/aether-bridge-cooling-motion.cjs
```

This fixture opens the actual authenticated Bridge entry on disposable
SQLite, adjusts the existing engineering controls, and verifies changing
WebGL2 pixels, stable reduced-motion/offline frames, power restoration,
and stable paused frames. It does not measure native GPU performance,
real touch devices, real voice, or deployed behavior.
