# Aether voxel foundation

A new opt-in engine module, not a game route. Shared code lives beside existing
Aether simulations under `backend/src/services/activities/voxels/`. It has no
DOM, persistence driver, renderer, or game-specific dependency. Existing
Activities do not import it, and their routes and permissions are unchanged.

- 16³ integer chunk coordinates and negative-world addressing.
- Deterministic terrain revision 1 with seed, opaque strata and ore.
- Greedy indexed mesh with material IDs and outward winding. Optional boundary
  occupancy removes adjacent faces without rendering neighbors into this chunk.
- Versioned bit-width-bounded RLE block snapshots with strict decode and an
  explicit terrain revision. This is a codec, not a save system or wire protocol.

Four tests cover cross-order generation, chunk boundaries/winding, surface area
against a brute-force reference, and snapshot validation. On one disposable
x86-64 Linux Node 24.24 run (144 chunks after 30 warmup, generating/meshing/RLE,
y=0, no neighbor callback), p50 was 0.185 ms/chunk and p95 was 0.295 ms/chunk,
averaging 146 quads and 859 snapshot bytes from 8192 bytes of raw block IDs.
This does not measure renderer, disk, transport or Raspberry Pi throughput.
A solid isolated chunk becomes six quads, not one mesh per block.

Existing Velocity regression check on the source base separately fails before
execution: the tests import a `velocity/chameleon.mjs` not present on main.
Do not declare all game overhauls ready, synthesize replacement vehicle files,
or push unrelated branches from this voxel slice.

## Next acceptance gates

1. Aether: bounded voxel Worker queue and cancel/stale response controls;
   neighbor invalidation across edited borders; material-aware renderer
   adapter, voxel collision/raycast, budgets and recovery checks.
2. Terraforge local playable: mine, place, craft, reload edited terrain and the
   inventory, in a real independent Activity viewport; retain original art.
3. Multiplayer: permission-scoped, authoritative edits; two authenticated
   players see the same edit; reconnect and server restart preserve the world;
   per-world limits protect messaging. No production deployment by default.
4. Survival/Creative/Adventure/Hardcore; resources, equipment, farming,
   fishing, smelting; wildlife, settlements/trading; time/weather/seasons;
   automation and transportation; world ownership, claims, backup/restore;
   original PBR graphics, accessibility and tuning; invitations, voice and
   Marketplace content. None of these are implemented by the chunk module.

Verify actual Pi use separately. Pi Zero is experimental and untested.
