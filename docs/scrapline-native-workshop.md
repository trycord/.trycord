# Scrapline native half-grid workshop

The 0.325 m grid is the target construction scale. The editing proof is a
development-only Workshop entry, not a feature switch for production saves or a
physics blueprint. The existing game still uses its validated v1 Workshop and
combat path.

## Play the local editor

Run the frontend development server and open
`/tests/browser/scrapline-native-workshop.html`. Enter first-person edit,
select a cube, shallow wedge or corner, then point at an occupied face. Left
click places on the exact adjacent cell; right click removes the aimed part.
`R` rotates. Use WASD to move, Escape to release the mouse, and the undo/redo
controls to inspect the transaction history. The renderer uses native model
occupancy rather than raycasting individual meshes.

Use **Export v2 file** and **Import v2 file** for the separate workspace format.
A v1 archive belongs in **Copy legacy v1 file into v2**, which retains the exact
original text and holds an editable copy separately. The original source file,
legacy slots and browser storage are never overwritten by the fixture.

## Runtime evidence

- `node scripts/qa/scrapline-native-workshop.cjs` uses real Chromium
  pointer-lock inputs for placement, rotation, removal, history and file
  round-trip, including detached v1 migration.
- `node scripts/browser-scrapline-half-grid.mjs <capture-directory>` shows the
  same vehicle at both scales, and the original **Kestrel** native scout in the
  game renderer. Its 75 parts include half-cell corners and slopes, four
  retained wheels, a rear thruster and a pulse mount. The supplied v2 JSON can
  be opened in the editable fixture; it does not drive or fight in native v2.
- [Art Bible](scrapline-stylized-art-direction.md) defines controlled contrast,
  painted sharp silhouettes, understated ceramic finishes and reference choices.
- [Structure estimates](scrapline-fine-estimates.md) document equal-volume
  mass/cost/durability without eightfold penalties. They are not simulation.
- [Native occupancy timings](scrapline-native-grid-benchmark.md) include all five
  requested sizes. The 5,000-part CPU case exposes costly full-index edits;
  it is not an advertised real-time limit. Screenshots are software WebGL2,
  not hardware-accelerated timing results.

Remaining adoption gates include native propulsion, contact geometry, authored
shape-specific sockets, richer construction tools, save migration rollout,
component-level runtime damage/repair, network replication, real GPU/Pi
benchmarks, and validated native combat vehicles. Keep these separate from the
existing v1 gameplay proof.
