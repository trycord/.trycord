# Aether Render: bounded directional key shadows

Render can mount one managed directional key light per viewport. WebGL2 uses Three's percentage-closer filtering (PCF) to draw real caster silhouettes onto receiving geometry. The light works without shadows on other backends, when the profile is off, or when the texture budget is unavailable. The adapter does not force backend selection. Existing Activities still use their original lighting by default.

```ts
const viewport = await openAetherThreeRenderer(container, {keyShadows:'high'});
const sun = await viewport.mountKeyLight(scene, {
  direction: [-1, 1, 0],
  center: [0, 0, 0],
  radius: 32,
  update: 'dynamic',
});
crate.castShadow = true;
terrain.receiveShadow = true;
viewport.render(scene, camera);
// Inspect sun.getStatus(), or move the coverage area with sun.retarget([12, 0, 12]).
```

Author the direction from the subject toward the light source. Center and radius bound its orthographic shadow volume, not the illumination itself. Choose the smallest radius covering the scene's point of interest to preserve detail. Do not mark unrelated lights as casters in an opted-in scene: other authored lights are not part of this module's one-key allocation budget. Use static updates for immutable scenery; call `markDirty()` after moving, adding, removing, hiding or otherwise changing a caster. Retargeting and renderer replacement invalidate static maps automatically. Replacing the key light or disposing its viewport detaches it and releases its texture. Callers still own their meshes.

| Shadow tier | Maximum texture edge | Nominal target allocation |
| --- | ---: | ---: |
| Off (default) | 0 | 0 |
| Medium | 512 | 2 MiB |
| High | 1,024 | 8 MiB |
| Ultra | 2,048 | 32 MiB |

Map size rounds down until it fits the device texture limit; below 256 texels no map is allocated. Memory figures are nominal combined RGBA8 and 32-bit depth storage, not including driver overhead. This pass is one directional shadow map, not cascades, contact shadows, indirect lighting, or a WebGPU shadow implementation. It coexists with opt-in HDR bloom.

Run the developer Chromium check from `frontend/` with `CHROME_BIN` and Playwright's `playwright-core` available, and run the sizing/lifecycle unit tests:

```sh
node scripts/qa/aether-key-shadows.cjs
npm run test:parity -- tests/parity/aether-key-shadows.test.ts
```

The browser fixture denies WebGPU adapter creation to exercise the actual fallback. It samples occluded and lit ground with the same materials, checks static invalidation and context recovery, compares draw calls, and verifies disposal. Its software-GPU timings are not hardware benchmarks.
