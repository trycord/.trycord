# Aether loaded voxel queries

`LoadedVoxelChunks` is the renderer- and game-agnostic query surface over the
existing 16³ chunk arrays. It owns bounded, copied resident data; it does not
implicitly generate missing chunks. Load and unload are driven by the caller.
Treat a returned `undefined` as unavailable, never as an empty block.

A changed edit returns the resident chunk coordinates that must be remeshed.
Cross-border invalidation is limited to loaded face neighbors, and only when
the edit changes occupancy (air vs opaque material). The caller must likewise
invalidate neighbors when loading or unloading chunks. Copy out `snapshot`
before passing it to a worker or the existing snapshot codec.

`raycastVoxel` accepts a sampler (for example
`chunks.getBlock.bind(chunks)`). It reports the first solid cell with a face
normal, a miss at bounded reach, or an unloaded cell. Distance is in blocks,
independent of direction magnitude. Starting inside a solid cell returns
distance 0 and no normal. A precise grid-corner tie visits the next interior
cell and selects one of its entry faces in deterministic X/Y/Z order.
Validate the target and adjacent cell before applying gameplay edits.

This is not body collision, loaded-world scheduling, disk save, multiplayer,
permissions, rendering, or Terraforge gameplay.

## Browser proof

The Aether renderer uses one indexed geometry per opaque chunk and maps block
IDs to linear Three vertex colors; no game UI or terrain textures are included.
In `frontend`, run `node scripts/browser-voxel-worker.mjs` to exercise a real
browser Worker and `node scripts/browser-voxel-worker.mjs --render` to verify
WebGL2 readback before and after a pick/edit/remesh. Set `CHROME_PATH` when
Chromium is not in the default path. This exercises the real Aether renderer
with a disposable smoke scene, not a shipped game route or a WebGPU test.
