# Terraforge: Ember Basin

Ember Basin is a single-player building preview on Aether. It is not in the
production bundle or the Activities catalog and is not a new server capability.
Run the normal Vite development app with `VITE_TERRAFORGE_PREVIEW=1`, sign in to a
development instance, and open `/home/terraforge`. That flag has no effect on a
production build. Without the flag, the route does not mount.

- A finite, seeded 112 × 48 × 112 voxel world streams a window of up to
  27 shared Aether chunks.
- Terraforge is first-person. On desktop click the scene to capture the mouse,
  use WASD or arrows to walk, Space to jump, left click to mine, and right click
  to place. Use Q/E and Page Up/Down to aim without a mouse, and F to use the
  selected tool. Mobile uses drag-to-look and independent movement, jump,
  and tool buttons.
- A player-sized body collides with solid terrain, falls and jumps. The center
  ray reaches five blocks, and placing a block into the player is blocked.
- Stone, loam, moss, sand and copper can be mined; two stone craft one forge
  brick. The ore is collectible, not required for this first recipe.
- Terrain deltas and inventory are saved together to the browser on every
  successful edit/craft. A save is scoped to the current account and instance
  on the current browser origin, validated against the terrain revision, and
  bounded. Storage errors are visible; an unreadable save is not silently
  replaced. This is neither system backup nor cloud sync.
- The Aether worker meshes reusable chunk data with neighbor culling and
  ignores superseded edits. The renderer uses one mesh per visible nonempty
  chunk. Mesh jobs, render resources, and resize observation stop on exit.

## Verification

Run the Terraforge and voxel worker parity tests from the frontend package:

```sh
npx vitest run tests/parity/terraforge-world.test.ts tests/parity/aether-voxel-worker.test.ts
CHROME_PATH=/path/to/chromium node scripts/browser-terraforge.mjs /tmp/terraforge-shots
```

The default Chromium run mounts the actual development app route and Aether
viewport behind a canned sign-in. Add `--backend` (with backend dependencies
installed) to start and clean up a separate loopback-only SQLite instance with
two fixture accounts. That run exercises the actual sign-in form and confirms
that a second account on the same origin sees fresh terrain and inventory,
then that the first account recovers its own edits on sign-in again. Neither
run touches a production account. The game loop itself makes no API requests.
Desktop and mobile dimensions are emulated.

Before release, Terraforge needs its own default-off server/admin capability
and must not appear in client launch surfaces when that capability is off.
Multiplayer, server persistence, claims/moderation, a larger streamed world,
survival systems, production artwork, and device/Pi benchmarks are not part of
this checkpoint.

## Streamed sectors (development preview)

Ember Basin now spans 7 × 7 horizontal sectors, still bounded. The camera
keeps at most 3 × 3 horizontal sectors and three vertical layers resident
(27 chunks), with fewer at the map perimeter. On a sector transition the
scene cancels obsolete mesh work, disposes departing geometry, and remeshes
arriving chunks and retained neighbors whose occupancy changed. Unloaded
chunks are unknown to the picker; the actual map exterior is air. The terrain
generation on the client is local and synchronous for newly resident chunks;
meshing stays on the Aether worker. The horizon can expose the edge of the
resident terrain and does not have a distant-terrain LOD.

Existing version-1 saves keep their original coordinates and format. The
seed plus a per-chunk edit index reconstruct any revisited chunk without
keeping every chunk in memory. The original streaming checkpoint exercised
sector travel, eviction, and return; current automated coverage includes
voxel residency tests and the mounted first-person controls. The touch and
two-account checks run with `--backend`. There is no shared world,
catalog exposure, deployment, or persistent player position in this pass.

### Compact WebGL2 chunk geometry

The fixed WebGL2 Terraforge preview selects Aether's compact chunk layout:
exact local voxel coordinates use unsigned bytes; the axis-aligned normals use
normalized signed bytes; eligible triangle indices use 16 bits. Palette colors
are still the same linear RGB floats. The portable layout remains the default
for generic callers. Noninteger or out-of-domain coordinates automatically use
portable precision. Chunk buffers and mesh ownership/unload behavior are unchanged.

`CHROME_PATH=/path/to/chromium node scripts/browser-voxel-worker.mjs --render`
from `frontend/` runs a real Web Worker and lit WebGL2 A/B. It compares all
channels in two 256×256 frames (stone, then ore after a real pick/edit/remesh),
and measures the attribute/index payload of 27 generated chunks. Seed 817
produces 4,294 triangles and 360,696 → 180,348 bytes, unchanged topology and
pixel output. This is measured mesh payload, not a draw-throughput benchmark,
end-to-end VRAM usage, or a worker-message memory reduction.
