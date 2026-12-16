# Aether client asset foundation

The current Sketch, Containment and Sovereign presentations draw their visual
content locally with Canvas, CSS and SVG; there was no existing remote asset
consumer there to migrate. This module is not wired to an Activity yet.

`createClientAssets(new URL('./assets/', document.baseURI), manifest)` accepts
a fixed manifest of relative paths and per-file byte limits. For example, a
viewport can acquire `pool.acquire('poster')` after opening and decode the
immutable Blob from `lease.ready`, then release the lease on exit. Concurrent
leases for an ID share one request. Releasing the last lease drops the entry
and aborts unfinished work; `pool.dispose()` closes the entire pool. The
viewport must handle rejected loads and separately dispose decoded objects
such as ImageBitmaps, object URLs and GPU textures.

There is no glTF decoding, GPU upload, prefetch, or server execution here.

## Rigged GLB path

`createClientRiggedAssets` is an opt-in browser consumer of the same-origin
byte pool. The initial import subset is self-contained GLB 2.0 with no
external resources, no mesh codec and bounded geometry/metadata. It decodes
with [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html), clones
skeletons using [SkeletonUtils](https://threejs.org/docs/pages/SkeletonUtils.html),
and evaluates each playback clock with its own
[AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html).
Each lease owns a scene and its skeletons. Geometry, materials and textures
remain shared until the last release. Mounted owners must release on exit.

This is verified with the actual review GLBs in a QA-only browser fixture,
with no connection to the game, external media, or server rendering. The
normal and moving body produce different pixels, the hand bones move
independently, two body leases share one fetch, and disposal releases the
rendered vertex buffers. The review models are not bundled in Trycord.
Run with `AETHER_GLB_DIR` pointing to the unpacked review assets' GLB folder:

```sh
CHROME_BIN=/path/to/chromium AETHER_GLB_DIR=/path/to/GLB \
  node frontend/scripts/qa/aether-rigged.cjs
```

## Decoded texture budgets and accessor ranges

The rigged loader reads embedded PNG, JPEG and non-animated WebP dimensions
before handing bytes to the browser decoder. An image edge is capped at
4,096 pixels and one GLB at 16,777,216 summed source pixels; trusted manifest
entries may lower the per-asset cap with `maxDecodedTexels`. This is a source
pixel budget, not an estimate of GPU residency, mip levels or whole-session
memory. The byte limit still applies independently. Accessors are checked
against their own buffer views using component size, offset, count and stride.
The parser does not replace browser decoders or validate complete image files.

`client-glb-envelope` and `client-texture-dimensions` verify format headers,
truncated/invalid data and both decoded and binary range budgets. The local
browser fixture can load asset leases through the shared renderer and does not
imply that game art has migrated to the GLB path.
