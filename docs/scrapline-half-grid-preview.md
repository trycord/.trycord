# Scrapline half-grid projection

The legacy editor, saves and runtime stay at 0.65 m per cell. The half-grid
review targets 0.325 m while retaining the same world-space vehicle bounds.
This projection is read-only and carries its own version; it is **not** a
new writable blueprint format, Workshop edit mode, collision setup, or
deployment conversion.

## Source boundaries

- `scraplineAssembly.ts` currently admits strict v1 saves with integer source
  coordinates, one core at the origin, at most 1,024 parts, one occupied cell
  per part and six-neighbor connectivity. Shapes do not imply subcell collision.
- `scraplineEditor.ts` commits validated whole-cell transactions and retains
  bounded history. A subcell cannot be sent here as if it were a legacy cell.
- Assembly damage owns health and detached islands per legacy cell. Preview
  fragments never receive duplicated health, power, capacity or functionality.
  Dynamics and existing proof fixtures continue to take the untouched source
  blueprint. The preview does not accept or move saved damage state.

## Model contract

`planScraplineHalfGridArchive` uses the existing archive validator;
`planScraplineHalfGridPreview` validates an in-memory blueprint. Rejected
inputs leave sources and storage untouched. Both return immutable projection
records or `null`. The output is canonical, not a byte-for-byte substitute
for the original archive; keep the incoming archive if its bytes are needed.
Do not serialize the projection to an existing Workshop or Garage save key.

A coarse cell centered at coordinate `n` occupies fine indices `2n` and
`2n+1` on each axis. Transform each preview part's lower anchor using
`scraplineHalfGridCenter(anchor, extent)`; its world width is
`extent * cellMetres`. The core's center remains at the origin. Plain full
cubes split into eight extent-1 cubes, each with one-eighth of the source
mass and the original paint/orientation. Wedges, beams, armor, core and every
functional module remain single instances reserving 2×2×2 logical cells.
These are occupancy reservations, not detailed contact geometry. Retained
models use their original world dimensions and orientation on all axes.

At the current maximum, a blueprint reserves 8,192 fine cells and yields at
most 8,185 preview pieces (one retained core plus 1,023 split cubes).
These are model caps, not GPU capacity or browser timing. Use the existing
visible-world/instancing pathways; do not make a rigid body for each fine
tile. A future editable half-grid requires its own collision and socket rules,
mirror behavior, damage/repair and independent save schema validation.

Run the model and legacy regression together from `frontend/`:

```sh
npm run test:parity -- scrapline-grid-preview scrapline-assembly scrapline-editor aether-dynamics-baseline
```

## In-engine review

Run `node scripts/browser-scrapline-half-grid.mjs <capture-directory>` from
`frontend/` with Playwright available. This fixture uses two actual Aether
WebGL2 workshop scenes, the same blueprint and first-person camera pose, and
unaltered wheel, propulsion and weapon geometry across the two renders. It is
served by the local development server only, renders the fine workshop through shared instanced
shape/material batches and does not create or modify any save. The reference chassis
has 32 source parts, including 19 full cubes, and 165 projected parts, including
152 half-cubes. The visual check runs on SwiftShader, not a hardware FPS test.

## Reference decisions

Actual Steam gameplay and workshop images were reviewed, including frames from
the [2015 community capture collection](https://steamcommunity.com/sharedfiles/filedetails/?id=371274837),
[a block-built aircraft](https://steamcommunity.com/sharedfiles/filedetails/?id=353309552),
[a classic arena volley](https://steamcommunity.com/sharedfiles/filedetails/?id=364503298),
[a mixed-vehicle fight](https://steamcommunity.com/sharedfiles/filedetails/?id=337169542)
and the [sequel's community screenshots](https://steamcommunity.com/app/1991140/screenshots/).
Classic Robocraft informs first-person building and arcade readability. The
sequel is a secondary reference for broad painted surfaces and shrouded
hardware, not for changing construction perspective. The reference is
proportional: hull pieces are smaller than the equipment they support, not
that the source game's grid was a particular real-world measurement. No
Robocraft files are shipped.

## Detached native v2 workspace

`aetherGridOccupancy.ts` owns the integer sparse index and an atomic edit
operation. It accepts right-handed quarter-turn bases and arbitrary bounded
occupied-cell footprints. The anchor is the component's lower bound after
rotation. Only two facing exposed cell faces with the same socket channel
connect; corner/edge touches, internal faces, and incompatible channels
do not. An omitted sockets list means structural sockets on each exposed
cell face; explicit empty sockets mean no connection.

`scraplineFineWorkspace.ts` uses that index to place fine cubes, wedges and
corners beside full-size retained parts. Current Scrapline recipes reserve
whole cells (a slope's graphical cutout is not open space for another
part); they use structural sockets to preserve legacy adjacency rules.
The core remains at the same origin. Edits reject overlap, out-of-bounds
cells and disconnected structures, and do not mutate the previous
workspace. Copy/paste stays atomic and history is bounded both by count
and occupied-cell snapshots. A detached import can retain the original v1
archive **byte-for-byte** while the editable v2 copy diverges. Export/import
must be explicit and separate from any legacy save slot.

This foundation has no gameplay collision, functional simulation, network
replication or production save wiring. It does not claim that a Wedge or
Corner accepts collision in the transparent half of its art. An added
functional recipe with restricted connectors must declare its actual local
socket faces instead of assuming they are implicit in the rendered mesh.

```sh
npm run test:parity -- aether-grid-occupancy scrapline-fine-workspace
```
