# Aether Three renderer host

`openAetherThreeRenderer(container, options)` is a browser-only scene host.
It dynamically loads Three, prefers WebGPU on a secure context, and falls
back to actual WebGL 2. If neither initializes, it rejects rather than mounting
a fake or 2D game view. It owns the child canvas so a WebGPU initialization or
device-loss fallback can start a fresh WebGL 2 context. A lost WebGL 2
context gets one bounded fresh-canvas attempt per activity lifetime. The caller attaches
input to the stable container and passes renderable Three scenes and cameras.

Resize the host with CSS viewport dimensions and DPR; it caps pixel ratio,
dimensions and total framebuffer pixels. Use `onBackendChange` to invalidate
an on-demand scene after a canvas replacement, even when the backend stays
WebGL 2. On initialization failure (rejection)
or unrecoverable device loss (`onError`), show a readable unavailable state.
The host owns its renderer and canvas; callers own scene geometry, materials
and textures. Abort or dispose on activity close.

To check both renderers, install frontend dependencies, make
`playwright-core` available, and run from the project root:

```sh
CHROME_BIN=/path/to/chromium node frontend/scripts/qa/aether-three.cjs
```

The check requires FFmpeg and Chromium with SwiftShader support. It compares
presented pixels from a real colored cube scene and tests forced fallback,
DPR limits, canvas teardown and a synthetic loss notification. It is not a
native GPU performance or physical device-loss benchmark.

To exercise WebGL 2 loss in the mounted Andromeda campaign rather than the
standalone demo, build under the `/app` mount and run
`QA_WEBGL_LOSS=1 QA_REQUIRE_BACKEND=webgl2 CHROME_BIN=/path/to/chromium node frontend/scripts/qa/andromeda-3d.cjs`.
