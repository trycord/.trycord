# Relay Terminal local training

Open a voice channel with Relay Practice enabled, then go to **Practice
setup → Map → Terminal · local training → Start session**. Timed Practice
offers 14 targets in three minutes; shooting range and free exploration are
also available. The map is deliberately absent from the multiplayer
catalogue and does not change server authority or existing game modes.

The traversable footprint is 150 × 150 m, at one world-render unit per metre
(40 legacy simulation ticks per metre). The west arrivals and east departures
halls link via a raised transfer platform. North and south platforms connect
to baggage, control, maintenance and service rooms. Four access openings
per room create connected indoor paths; buses, covered platforms and utility
fixtures break up the two outside aprons. Outdoor cut-throughs are not
decorative boundaries: the route test floods them from the in-game spawn.

- Transfer deck: 36 × 9 m, 0.90 m high, with two 6 m ramps. A route from
  Arrivals to the deck and out to the open court uses the existing collision
  and terrain model. Other arenas retain their previous movement settings.
- Overhead rooms use 3.45 m ceiling panels. Signs, machinery faces, canopy
  beams and strips are batch-painted client-side. Overhead beams are
  decorative, not a second playable floor. Doors are geometric apertures,
  not animated doors.
- The floor layout names concrete, ceramic, rubber, steel, wet concrete and
  brushed alloy. Ceramic, rubber and wet concrete select their named material
  IDs only when supported by the renderer; the isolated base uses existing
  concrete/tread masks with different palette colors instead. Local wet
  concrete is not real water, reflections or a weather simulation.

## Reproduction and limits

Run the production build and targeted `relay-terminal-map`, `relay-foundry-map`,
`relay-practice`, `relay-arena-art` and `relay-materials` tests. The mounted
fixture, `frontend/scripts/qa/relay-terminal-map.cjs`, takes an optional output
directory for arrival, platform and court screenshots. It drives the real
authenticated Practice route with a disposable backend and software-WebGL2
Chromium, tags one target, traverses from the hall onto the platform and
moves off it into the open-air court.

No hardware or Pi performance acceptance, complete browser target sweep,
stair building, native app, PvP balancing, team spawn, bot navigation or
Tactical/Battlefield size validation is claimed. No code was deployed.
