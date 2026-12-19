# Foundry local training sector

Open a voice channel with Relay Practice enabled, enter Relay, then select
**Loadout → Map → Foundry · local training → Back → Play Practice**. The round
is local to the browser: eight static training targets and 90 seconds to clear
them. No lobby/server map or other Activity changes.

## Authoring scale

Foundry is authored in metres; geometry in the renderer uses one world unit
per metre. The existing collision/projectile contracts use integer arena ticks
at 40 ticks per metre, so Foundry converts at the data boundary rather than
rescaling the other arenas or tuning their balance.

- 60 × 40 m accessible footprint. Stock intake on the west, dispatch on
  the east, furnace exchange to the north, coolant floor to the south.
- 18 m × 3.2 m casting crossover, 0.90 m vertical rise, 4 m access ramp at
  each end. Existing Relay terrain motion and projectile occlusion share the
  same relief, so rendered geometry is not just decorative.
- North, center and south routes are connected. The floor is authored with
  approach cover, cutouts, sidings, marked lanes, high roof ties and a visible
  suspended crane. Thickness, terrain and all rectangular colliders are authored
  as part of this sector; overhead fittings are cosmetic (not climbable).
- Existing modeled eye height is 1.55 m. The existing enhanced motion is required
  for Foundry; other Practice maps retain their own toggle behavior.

## Validation and limits

Production build, focused metric/connected-layout/Practice tests, and an
instrumented mounted Chromium check of tagging and crossing onto the raised
deck. The QA script is `frontend/scripts/qa/relay-foundry-map.cjs`; run from a
built checkout with `CHROME_BIN` set and optional deck and intake screenshot
arguments. Its 1440 × 900 emulated desktop run reached camera Y=2.45 m,
starting at 1.55 m. The 90-sample first-pass software-WebGL frame intervals
were 152.7 ms median and 323.2 ms p95 on the shared cloud host, not a physical
client or Pi benchmark. No performance acceptance claim is made.
This is one compact 60 × 40 m rehearsal sector, below the requested 150 × 150 m
category minimum. No networked map, mode objectives, stairs, bots, animated
machinery, physical device, Pi load, PBR reconstruction, or full eight-target
browser run is claimed.
