# Scrapline | Aether modular combat sandbox

Scrapline is a separate, desktop-only engineering game design; the review build does not replace live Velocity or change other Activities. Never treat this review as production, a multiplayer launch, or the end of the brief.

## Play the local review

Enable the existing instance Velocity Activity switch. Build the client with VITE_SCRAPLINE_PREVIEW=1, sign in, and open **Activities → Desktop Only → Scrapline** (or /home/scrapline). The default web build does not contain a public Scrapline entry. Mobile OS detection and input preflight apply to both the library and direct route; other titles keep existing controls.

Select individual parts and placements. The 3D assembly bay is a live orbitable view; select the active layer and use the exact grid (or its 3D cell picker plus Apply at cursor). Shift adds occupied cells to a selection. Rotations use Y-axis quarter turns; mirror pairs reflect X and remain one undo. The fixed control core is the only required starting part. Export writes editable, strictly versioned JSON; import rejects oversized, unrecognized, disconnected or malformed files. Local saves are per backend and signed-in account on this browser. Import and new-draft actions can be undone.

The 3D editor and test cameras render client-side via Aether WebGL2. Without WebGL2, editable grid, live simulation and numerical diagnostics remain accessible. World simulation uses metre-like game units and a fixed 60 Hz update. A 1024-part safety ceiling and 65×49×65 coordinate envelope are review constraints, not competitive budgets or progression. A box approximation estimates moments of inertia; disconnected structural regions detach logically rather than turning all blocks into separate rigid bodies. Lose an attached wheel or pad, and drive contacts, acceleration, ride height and/or achievable speed change. Repair resets the temporary craft, not the saved draft.

## What this does not ship

- Only eight initial component types: core, cube, wedge, beam, wheel, hover, battery, armor; artistic panels occupy their one grid cell. No walkers, tracks, aircraft, actuators, shields, advanced sensors or weapon parts in this library.
- Local wheeled/hover handling, one bot skirmish and damage. No flight physics, production authoritative multiplayer, ranked play, team objectives, campaigns, real-time cross-device saves or Pi 5 capacity claim.
- Local file sharing only. No Marketplace publication, rating/versioning, progression or paid upgrades.
- One local proving-ground scene; not the planned map roster, physical weather, terrain destruction or final visual pass.

## Validation

Run the opt-in frontend build, the Scrapline and platform parity tests, and the authenticated frontend/scripts/qa/scrapline-workshop.cjs entry-point checks. These use a disposable SQLite server, signed-in desktop Chrome and touch-only emulation; they never access the production Pi.

The opt-in simulation benchmark uses predictable CPU-only fixtures (48 measured batches of 600 fixed ticks, 5 and 254 parts). Run with SCRAPLINE_SIM_BENCH=1 and frontend parity tests on scrapline-simulation.perf.test.ts. This is not a GPU FPS, release scaling or Pi benchmark. Real physical-client and Pi multiplayer validation remain open.
