# Scrapline fine-structure estimates

`estimateScraplineFineStructure` reports mass, cost, construction capacity,
summed durability, power supply/draw, occupied grid cells and world bounds
from the actual detached v2 workspace. It does not update the catalog, save
data, collider, damage model or multiplayer rules.

- A native 0.325 m cube has **one-eighth** the resources of a 0.65 m full
  cube. Eight equal-material fine cubes have the same aggregate budget as
  one retained cube. Accumulation uses fixed-point catalog units; display
  formatting may round totals but must not round each part first.
- Native slopes use **three-quarters** of one fine cube (shallow ramp with
  roughly half-height and full-height ends); corners use **one-half** (a
  triangular prism). These are provisional material-volume assumptions,
  not measured beveled meshes, collision holes or independent hit points.
  Both still reserve one whole construction cell.
- Retained legacy parts keep their full catalog values, including
  shaped variants and all equipment. The hull's bounds are occupied cell
  bounds, not tightly measured surface bounds. Fine-material volume applies
  only to native structural parts; the estimate does not guess solid
  equipment volume from space reserved by its footprint.

Validation: `npm run test:parity -- scrapline-fine-structure` from
`frontend/`. Equal-volume composition, shallow shape fractions, mixed legacy
migration, retained component stats and unchanged source bytes are covered.
