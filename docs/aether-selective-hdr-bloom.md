# Aether Render: selective HDR bloom

The browser renderer supports an **opt-in WebGL2** HDR bloom pass. Existing Activities still use the direct path by default; bloom does not select a different graphics backend.

```ts
const viewport = await openAetherThreeRenderer(container, {
  backend: 'webgl2',
  bloom: { profile: 'high', threshold: 1.15, strength: 0.72 },
});
viewport.resize(width, height);
viewport.render(scene, camera);
const pipeline = viewport.getBloomStatus();
```

The client draws the scene into a linear RGBA16F target with depth. A max-channel threshold extracts HDR values into a smaller target, a pair of separable Gaussian passes blur it, and an additive composite converts to the renderer's display color space. Subthreshold surfaces do not create halos. Assets author emissive colors or shader output above 1 in linear space; this is brightness-based selection, not an object allowlist. It does not create physical illumination or output to an HDR display.

| Profile | Bloom-buffer resolution relative to scene target |
| --- | ---: |
| Low | Bypassed |
| Medium | 25% per axis |
| High (default) | 35% per axis |
| Ultra | 50% per axis |

The scene target is capped at 2,048 pixels per axis and 2,097,152 total pixels. At the maximum scene pixel budget, three half-float color targets use up to 24 MiB (Ultra), plus scene depth and driver overhead. Targets allocate on first draw, resize on demand and are scoped to one viewport. Reduced-motion mode, a non-WebGL backend, or missing/incomplete float framebuffer support uses direct rendering without affecting gameplay. The pass deliberately does not own general tone mapping, exposure, temporal effects, or the WebGPU backend. Developers can inspect all five passes through the existing aggregate draw counters.

## Verification

Run the software-GPU Chromium fixture from `frontend/` with `CHROME_BIN` set to an installed Chromium binary and Playwright's `playwright-core` resolvable:

```sh
node scripts/qa/aether-bloom.cjs
npm run test:parity -- tests/parity/aether-client-bloom.test.ts
```

The fixture reads real framebuffer pixels from independent viewports; it checks halo, unchanged subthreshold geometry, restoration on emitter removal, resize, fallbacks and disposal. Software-GPU correctness is not a hardware performance benchmark.
