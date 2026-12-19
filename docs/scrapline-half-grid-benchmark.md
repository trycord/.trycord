# Scrapline half-grid CPU baseline

This benchmark measures the reversible 0.325 m read-only preview of a 0.65 m
legacy blueprint. It does not write saves, measure an editable fine-grid
occupancy index, or turn the preview into a physics vehicle.

From `frontend/` with dependencies installed:

```sh
SCRAPLINE_FINE_GRID_BENCH=1 npm run test:parity -- --reporter=verbose --silent=false tests/parity/scrapline-half-grid.perf.test.ts
```

The test constructs deterministic connected 8×8, 16×16 and 32×32 planar
builds. Each build has one retained core, two retained wheels and
subdividable structural cubes. Outside the timer it independently enumerates
fine-cell footprints and verifies there is no overlap or dropped occupancy. The separate legacy physics check verifies that the original powered chassis
actually moves. Timings are observations, never test thresholds.

Each reported timing has 24 warm-up calls and 96 measured calls.
Projection includes the actual legacy validation and preview creation API.
Physics times 600 ticks of the original chassis with fixed input and deterministic
terrain; chassis creation is outside that timer. The number of active propulsion
parts is intentionally fixed across sizes. These physics readings therefore
cannot be used to predict a large active chassis, fine-grid physics or multiplayer
server capacity.

| Legacy parts | Projected pieces | Distinct fine cells | Projection median / p95 | Legacy physics median / p95, 600 ticks |
| ---: | ---: | ---: | ---: | ---: |
| 64 | 491 | 512 | 0.153 / 0.415 ms | 0.082 / 0.190 ms |
| 256 | 2,027 | 2,048 | 0.465 / 0.752 ms | 0.080 / 0.098 ms |
| 1,024 | 8,171 | 8,192 | 2.187 / 3.435 ms | 0.083 / 0.161 ms |

One x86-64 cloud run, Node 24.24.0, AMD EPYC 9V45. Results are not
Raspberry Pi timings, end-to-end migration latency, browser FPS, or proof of
an editable fine-grid physics implementation. A second run alongside the model's
unit tests measured the cap-sized projection at 2.479 ms median and 15.817 ms
p95; repeat on the target device rather than interpreting either cloud sample
as a latency guarantee.

## Hardware profiling gate

The available cloud runner exposed neither a DRM render node nor an NVIDIA
device. An unforced Chromium WebGL2 context reported ANGLE/Vulkan SwiftShader
Device (Subzero). Presence of the WebGPU API and acceptance of
`failIfMajorPerformanceCaveat` were not sufficient to detect the fallback.
The connected desktop was offline, so no hardware renderer was measured.

For a hardware comparison, identify the actual graphics adapter and browser
backend first; distinguish software adapters from GPU-backed contexts.
Compare legacy and half-grid routes separately on the same hardware, resolution,
render profile, camera path and workload after warm-up. Measure frame intervals
over the active viewport with recording disabled, and GPU timing queries where
available. Report p95 frame time, draw calls, resolution and render profile
beside the device and driver. Recording cadence, SwiftShader renderer wall
times, and deterministic simulation tick counts are not gameplay FPS.
