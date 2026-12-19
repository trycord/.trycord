# Velocity Modular Lab

The experimental builder is available on an already authenticated local
Trycord instance at `/app/home/velocity?prototype=builder` only when the
existing Velocity feature is enabled. The ordinary Velocity route still
loads the circuit racer. The prototype is temporary in-memory state and
neither reads nor alters saved cars.

A 7 × 7 grid accepts frame, wheel, hover and energy modules touching the
core. Removing a bridge module is rejected if it strands a connected
part. The grid uses a single keyboard tab stop: arrows move focus, Enter
edits, 1–5 chooses a tool, M toggles left/right mirroring, and Ctrl/⌘ Z
undoes the last atomic edit. Neither mirrored placement nor undo bypasses
grid connectivity. At least two movement modules and adequate power enable the bot
arena and the optional non-combat handling drill.

In the arena, one local opponent approaches, aims, and fires fictional
energy tags. Aim using the craft's bearing, move with WASD or arrows, and
hold F or Space to pulse. Barriers block contact. A direct hit removes an
outer module where one shields the core; a disconnected part drops with
it. Fewer movement modules or lower available power can cause limp drive.
A core takes two direct tags after its exposed side is clear. The HUD
shows the current powertrain, damage, speed cap, and actual speed.

The user can return to the original build after the fight. Changes in
the arena affect only copies of the assembly. The optional handling drill
retains four markers, barriers and a 40-second clock.

Run the production build and the `velocity-modular.test.ts` and
`velocity-arena.test.ts` parity files, then
`frontend/scripts/qa/velocity-modular.cjs` with `CHROME_BIN` set.
It mounts the real authenticated route against a disposable SQLite
instance and accepts an optional screenshot directory.

The arena is a 2D desktop-keyboard-first proof in Aether's game stage.
No 3D combat, multiplayer, persistent garage, bots beyond this one
opponent, advanced armor simulation, touch controls or production rollout.
