# Scrapline native fine-grid edit benchmark

From `frontend/`, run:

```sh
SCRAPLINE_NATIVE_BENCH=1 npm run test:parity -- --reporter=verbose --silent=false tests/parity/scrapline-native-occupancy.perf.test.ts tests/parity/scrapline-benchmark-builds.test.ts
```

The benchmark uses Aether's actual native editor transactions and occupancy
index. It tries builds containing 250, 500, 1,000, 2,000 and 5,000 total parts,
including the retained eight-cell core. A size that cannot be constructed
under today's rules is reported as not admitted rather than benchmarked. For
each admitted build it checks actual occupancy, rejects an overlapping
placement, and exercises:

- 4,096 deterministic public `ownerAt` lookups, half occupied and half empty.
- A bulk atomic placement into the empty workspace.
- One connected append at a free face, when within the admitted limits.
- One removal of a part at the end of the fill order, leaving it connected.

Inputs are allocated before timing; the production transaction's validation,
copying and indexing are included. Each timing reports median and p95 from 24
samples after six warm-up calls. These are CPU timings for the tested
workspace implementation and shape. They are not sustained editing frame
times, hardware FPS, Raspberry Pi results, player caps, or the cost of a long
thin/radially branched hull.

The separate functional fixture test checks a powered four-wheel scout,
two-pod hovercraft and twin-wing fixed-wing aircraft in the existing **v1**
simulation. Those checks are representative controls for a future physics
adapter, not evidence that native fine-grid parts currently drive or fly.

Use the [hardware profiling gate](scrapline-half-grid-benchmark.md#hardware-profiling-gate)
for rendering on a connected GPU-backed desktop. The current cloud runner is
software-only; the registered desktop was offline. Raspberry Pi limits require
separate testing on a disposable deployment with representative multiplayer
load and communication service latency measured concurrently.

## Observed timings

All five sizes were admitted by the native workspace. One Linux x86-64 cloud
run, Node 24.24.0, AMD EPYC 9V45. Values are median / p95 milliseconds.

| Parts | Fine cells | 4,096 lookups | Bulk placement | One placement | One removal |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 250 | 257 | 0.277 / 0.420 | 1.330 / 1.908 | 1.369 / 2.247 | 1.384 / 4.462 |
| 500 | 507 | 0.332 / 0.624 | 2.576 / 3.467 | 2.607 / 4.428 | 2.266 / 3.086 |
| 1,000 | 1,007 | 0.335 / 2.324 | 4.968 / 8.821 | 4.479 / 25.320 | 4.452 / 5.174 |
| 2,000 | 2,007 | 0.332 / 2.595 | 11.028 / 35.888 | 10.516 / 12.683 | 10.788 / 13.520 |
| 5,000 | 5,007 | 0.327 / 0.383 | 30.150 / 33.926 | 28.528 / 31.832 | 33.875 / 43.098 |

Lookups stay inexpensive in this fixture; rebuilding the validated immutable
workspace is the step that grows. At 5,000 parts the edit alone routinely exceeds
the 16.7 ms budget of a 60 Hz frame, before drawing, updating the UI, or keeping
undo history. Treat 5,000 as an admitted stress case, not a responsive viewport
target. The 1,000-part p95 spike is also worth reproducing with a longer capture
on the target device rather than implying these are deterministic thresholds. A
second run with the model suite also admitted all sizes; at 5,000 parts its
placement median/p95 was 33.736/45.685 ms and removal was 33.836/44.508 ms.

The three functional fixtures also round-trip through native v2 edit storage as
connected imports with the original v1 archive intact. No native v2 simulator
was invoked by that test.
