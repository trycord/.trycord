# Frostline local training

Open Relay in a voice channel with Practice enabled. Choose **Practice setup →
Map → Frostline · local training → Start session**. Timed Practice includes
14 targets and a three-minute clock. Shooting range and free exploration can
also use the map. Frostline stays out of the server-backed map catalogue.

Unlike Terminal's straight transfer axis, Frostline loops from an enclosed
quarantine annex through the raised southern maintenance walk and out into an
open coolant yard. The yard's baffles lead around two plinth-mounted vessels
to the cold lab and north spectrometer court. Storage sheds east and service
shelters south make loops back toward the annex. Offset openings and long
covered galleries break sightlines. All seven shelters and all fourteen
target points are connected from the spawn at current operative clearance.

- Traversable footprint: 150 × 150 m, at one world-render unit per metre
  (40 legacy simulation ticks per metre). The 39 × 7 m maintenance walk has
  a 1.05 m rise and two 6 m traversable ramps.
- Roof panels at 3.45 m cover the shelters. Snowy ridges give the outdoor
  north line a silhouette. Cylindrical cooling/radiator props sit on
  solid collision plinths. Taller roof and radiator artwork is decorative,
  not a playable upper level.
- Interior sample-control floors use ceramic; marked maintenance lanes use
  rubber; the open coolant yard uses wet concrete, outdoors use frosted
  concrete, and vessels/deck/roof use alloy or steel. There is no fluid,
  precipitation, thermal damage or slippery-ice simulation.

## Reproduction

Production build and selective Frostline, Terminal, Foundry, Relay Practice
and material tests. The mounted check is `frontend/scripts/qa/relay-frostline-map.cjs`,
using the ordinary authenticated route, software-WebGL Chromium and an optional
screenshot directory. It selects Frostline, fires three actual Practice
pulses to tag a target, leaves the annex, climbs the ramp, goes off the deck
into the coolant yard, turns to look across it, and pauses.

This does not validate multiplayer spawn balance, bot navigation, hardware
frame-rate budgets, a full browser target sweep, Tactical/Battlefield scale or
production readiness. Nothing is pushed or deployed.
