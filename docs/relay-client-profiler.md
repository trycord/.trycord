# Relay client graphics profiler and adaptive resolution

In Relay Practice, open **Settings → Graphics**. The **Local graphics profiler**
and **Adaptive resolution (Practice)** toggles are independent and off by default.
No automatic change is made to an existing fixed quality preset.

The profiler publishes approximately once per second while the active canvas is
focused. It shows the last observed render cadence, frame interval p50/p95,
synchronous CPU-side render-call duration (which may include driver wait),
canvas resolution and renderer. In WebGL2 it also shows draw calls and submitted
triangles for Relay's world/dynamic/main and held-item passes. This excludes the
separate skinned-operative pass and does not claim that every submitted triangle
was visible. Atlas memory is the nominal uploaded-format mip-chain size, not actual VRAM
residency; shader setup measures wall-clock compile/link calls. No GPU timestamps,
streaming budget, hardware inference, recording, or server metrics are claimed.
The Canvas 2D fallback omits unsupported draw/texture counters.

Adaptive mode changes **pixel resolution only**, not the selected detail preset,
textures, effects, animation, aim, player inputs or server logic. Scale is
bounded to 100%, 90%, 80%, or 70% of profile raster dimensions. Two consecutive
slow sample windows cause one gradual drop, and four sustained fast windows
permit one step back up. Paused/hidden/focus loss does not populate timing
windows. Disabling adaptive resolution or changing the profile restores 100%.
Settings and measurements remain on the player's device; nothing is sent to
Trycord, the Pi or another service.

Run the mounted disposable check after building the frontend:

```sh
CHROME_BIN=<Chromium> node frontend/scripts/qa/relay-client-profiler.cjs   /tmp/relay-fixed.png /tmp/relay-adaptive.png
```

This checks the resolution policy on a **software-WebGL** Chromium fixture, not a
physical GPU performance target. In particular, CPU throttling in this fixture
deliberately tests the opt-in policy rather than proving a speedup. The packed atlas now
passes the existing <96 KiB base upload guard. Rendering effects, adaptive sampling
for multiplayer, hardware benchmarks, massive texture handling, WebGPU/SSAO,
ray tracing and other Activities are outside this first slice.
