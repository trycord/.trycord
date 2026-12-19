# Relay energy equipment rules

This is fictional gameplay balance. Arc Pistol is the quick, lighter
energy pulse; Ion Pistol is slower, longer-range and harder-hitting.
Coil LMG is the lighter sustained support option; Forge HMG is slower
and stronger. All four use existing swept projectile collision with
server-owned cadence, launch damage, speed and range. The existing five
loadouts keep their original gameplay values.

Arc Blade resolves a short, facing-limited contact on trigger. The
nearest eligible, visible target wins, with a stable identity tiebreaker;
cover, wall faces and raised terrain still block contact. A swing creates
no travelling bolt and has a single damage recipient at most. Misses
still use recharge. Practice and Team Tag share the geometry resolver;
Team Tag independently excludes ally, protected and defeated seats.

Weapon swaps change later attacks but cannot reset a pending recharge.
Practice exposes its last attack's recharge duration for a truthful
progress meter. There is no separate ammunition, reload, or melee
movement mechanic in this patch.

Loadout-enabled Team Tag snapshots advertise `equipmentVersion:2` only
when the shared contact resolver exists. The existing `projectileVersion`
is unchanged; Bolt snapshots already carry velocity. Round Tag
intentionally omits the equipment capability and still owns the
original five-item buy table and equipment lock.

Validation includes real authenticated disposable lobby WebSocket
frames, shared simulation tests, and local Practice model tests.
Visual art, input affordances and full browser gameplay are separate
integration work; no production deployment occurred in this pass.
