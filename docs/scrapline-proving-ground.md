# Scrapline proving ground

Practice can opt into the heightfield via
`mountScraplineDriveArena(extentCells,{terrain:'proving-ground'})` and supply
`sampleScraplineProvingGround` to the simulation's `groundHeight` option.
The sampler expects world metres. Use the exported 24 m half extent for
the center-position clamp and convert renderer coordinates through the
existing 0.65 m/cell scale. An inconsistent renderer extent is rejected.
Skirmish uses the default flat arena.

The center acceleration lane is flat. The left hill climbs to 1.72 m
before descending; the right lane is visibly rough and physically raises
the wheel-contact samples. Route markings are flush decoration. The
heightfield uses the same explicit triangle interpolation as the
rendered surface; it has 9,409 vertices and 18,432 triangles. Outside
the practice footprint terrain is flat. The current vehicle solver
uses its existing center and module height samples; this is not a new
suspension, continuous collision, distinct ground-friction, or terrain
deformation system. Depot props outside the center clamp and far hills
are visual only. The course has no obstacle-collision or scoring claim.

Browser and non-graphics checks, from frontend:

```sh
npx vitest run tests/parity/scrapline-proving-ground.test.ts tests/parity/scrapline-simulation.test.ts
CHROME_PATH=/path/to/chromium node scripts/browser-scrapline-proving-ground.mjs /tmp/terrain-proof
```

The deterministic sim check drives the same blueprint on the test hill
and flat lane: the hill rig gains and loses actual body height. The
WebGL fixture compares the rendered practice area with its flat counterpart;
it does not itself simulate a human driver's run.
