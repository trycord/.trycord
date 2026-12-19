# Aether Dynamics: Scrapline CPU baseline

This runs the existing Scrapline TypeScript model unchanged. It does not add
a physics engine, modify the playable build, or validate any release.

From `frontend/`:

```sh
npm run test:parity -- tests/parity/aether-dynamics-baseline.test.ts
AETHER_DYNAMICS_BENCH=1 npm run test:parity -- --reporter=default --silent=false tests/parity/aether-dynamics-baseline.test.ts
```

Six fixtures start from fresh blueprints with a fixed input/event script.
Deterministic checks compare per-command body, counts, forces, active
blueprint, damage state, energy and local tick across batch vs single-tick
calls. Every timed replay must match the independent single-tick replay
digest. This establishes same-process repeatability, not a network protocol,
cross-platform determinism or hash compatibility across future revisions.

The opt-in test takes 16 warmups then 48 samples per course, using
`performance.now()` around simulation creation, step calls, synthetic damage
and repair. It excludes result digest, observed stats, renderer, assets,
network, input handling and match scheduling. Quantiles are nearest rank;
values sum the calls for that operation in one replay, not one tick or
per-impact timings. Timings are diagnostic, not CI acceptance thresholds.

## One measured run

Physics revision `838038d3`; Linux x64 kernel 6.18.64, Node 24.24.0, AMD EPYC
9V45 cloud worker. Milliseconds per operation for one full replay, p50 / p95:

| Fixture | Initial parts | Scripted ticks | Init | Step | Damage | Restore |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Four-wheel rough traverse | 7 | 360 | 0.0173 / 0.0341 | 0.1155 / 0.2309 | — | — |
| Tracked pivot, loss and repair | 4 | 332 | 0.0106 / 0.0265 | 0.0735 / 0.0959 | 0.0129 / 0.0220 | 0.0070 / 0.0223 |
| Intact takeoff and bank | 5 | 260 | 0.0105 / 0.0159 | 0.1165 / 0.1917 | — | — |
| Airborne wing loss and restoration | 5 | 440 | 0.0096 / 0.0112 | 0.0527 / 0.0679 | 0.0230 / 0.0436 | 0.0060 / 0.0076 |
| Severed structural section | 10 | 300 | 0.0174 / 0.0342 | 0.0488 / 0.0762 | 0.0209 / 0.0254 | 0.0107 / 0.0157 |
| Dense hover rough-step stress | 254 | 600 | 0.4676 / 0.6128 | 0.7524 / 0.9050 | — | — |

The cases intentionally use different tick counts and exercises; differences
between rows are not engine speed comparisons. The proof checks four driven
wheels and braking, track pivot loss, wing loss lowering flight and causing
bank, exact restoration of the same takeoff, and unsupported assembly loss
when a connecting beam breaks. The 254-part stress case is a synthetic
hover/structure/battery deck, not a colossal competition build or a multiplayer
scene. There is no physical Raspberry Pi measurement, browser GPU timing,
client FPS, CQ/latency test or multiplayer capacity estimate here. Compare
future target devices or WASM adapters against the same commands and integrity
checks rather than scaling these short host-specific numbers to production.
