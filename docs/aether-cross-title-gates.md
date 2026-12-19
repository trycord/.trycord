# Aether cross-title gates

Parallel title branches share engine contracts and must not share live mutable
match state, renders, input focus, saves, or permission decisions.

| Boundary | Shared responsibility | Title-owned responsibility |
| --- | --- | --- |
| Viewport and input | Activity stage, visibility, pointer capability, close/reopen and abort contracts | Actual controls, touch support, menu navigation, pointer capture and explicit desktop-only policy |
| Rendering | Shared Three adapter, backend recovery, material conventions and local diagnostics where a title uses them | Artwork, geometry, camera and quality budgets; Relay keeps its separate custom renderer |
| Simulation | Fixed-clock timing and bounded client work where used | Rules, server authority, match/session timing, physics, recovery and saves |
| Access | Signed-in routing, instance authorizations and platform metadata | Preview opt-ins, game rules, migration compatibility and feature toggles |

## Run before joining an engine or title branch

1. Match the source revision to the build. Run `npm run build` and the title’s
   relevant parity suites from `frontend/`. Check disabled preview routes in
   the **same built revision**, not in a different deployment.
2. Run `node scripts/qa/aether-three-profile.mjs` with `CHROME_BIN` and Playwright
   available. It uses two real WebGL2 contexts: resize/recover one while
   preserving the other's pixels and buffer, then close one and prove the other
   still renders. The shared helper fixture does **not** substitute for running
   real game routes.
3. Exercise the modified signed-in route and an unaffected title, then return
   to the Activities library and reopen. Check desktop controls, touch support
   or desktop-only guidance, and no leakage of local saves across accounts.
   Useful mounted harnesses: `activities-platforms.cjs`,
   `scrapline-workshop.cjs`, `scrapline-garage.cjs`, `aether-cockpit.cjs`,
   `andromeda-3d.cjs`, `relay-practice.cjs`, and `relay-versus.cjs`
   under `frontend/scripts/qa/`. Read flags and route prerequisites in each
   harness; do not enable preview flags on production for testing.
4. Record the runtime and tested renderer, whether GPU rendering was emulated,
   phase/seed/map, evidence and known gaps. Client submit timing is not FPS,
   GPU time or Raspberry Pi throughput. Do not equate release proof with a
   merge or require a Pi restart to test a client viewport.

## Source inventory at the reviewed Scrapline checkpoint

- Relay, Bridge, Andromeda, Containment, Blackout and Sovereign have source and
  signed-in routes in this tree. Their server gates and mobile readiness are
  per-title, not inherited from the renderer.
- Scrapline is still an opt-in desktop preview and uses the Velocity entitlement
  in this tree. Standard builds still retain the existing Velocity route; this
  document does not change it.
- Terraforge source and shared voxel components are not in the reviewed tree.
  Earlier first-person, sector-grid and voxel patches and the block-avatar kit
  exist separately as recoverable artifacts. Recover and validate them on a
  dedicated branch before claiming a route, build integration or multiplayer.
- Metropolis is a planned lane. No source, active route or titled artifact was
  found in this review. A specification is not a playable Activity.
