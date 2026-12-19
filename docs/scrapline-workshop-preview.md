# Scrapline workshop preview

Aether owns one WebGL2 scene per mounted workshop or proving ground. The
scene converts assembly voxels to instanced art, not to client/game rules.
A part's art center is y + 0.545 in edit mode; an adjacent layer is exactly
one unit higher, and wheels can be shown below the core. Paint is per
instance, not a separate texture or material asset. The floor and active
layer use matching one-unit lattices.

Canvas drag rotates the camera. A click on the active layer projects to
that plane and emits a cell callback; dragging never emits a selection.
Keyboard/accessible editor controls live in the host, independent of
WebGL. Set the current active layer and selected cell separately, and
keep the edit controls available if renderer startup fails. Edits do
not reframe the camera except when the first nonempty assembly appears
or when the host explicitly calls fit.

The industrial bay is original batched art. Its wall and gantry cutaways
follow the camera so the scenery cannot block an orbit. Presentation mode
reserves left-side room for a title menu and disables edit grids, picking,
selection and the ghost while using the same renderer and physical build.
The editor may feed setGhost a part without changing the saved blueprint;
the validity flag only changes its material. Optional face picking supplies
the occupied lattice cell, its outward unit normal, and adjacent candidate.
The hover callback supplies this candidate when a face is seen, or an active
layer plane cell otherwise. Blank clicks retain the plane fallback; pointer
intent includes the mouse button and Shift state.

The optional drive pose accepts a core-centered position in cells and
pitch/yaw/roll in radians. To display the simulation, divide its body
positions by SCRAPLINE_CELL_METRES without subtracting any offset; the
renderer calibrates the workshop's y offset internally. Chase mode
reuses the assembly instances, hides editor overlays and picking, and
shows an original fixed visual course. Pass null to resume editing.
Course marks and posts are scenery, not simulation collision geometry.

A separate opponent blueprint uses lazy instanced meshes against the same
geometry and shared surface materials, with crimson indicators. Update the
blueprint only when its visible parts change; setOpponentPose moves its
core-centered group without rebuilding geometry. Null clears the opponent.
A transient optional pulse is a visual-only line; the caller sets/clears it
with scene-cell coordinates and owns its lifetime.

From the frontend package, run the isolated real Chromium walkthrough with
CHROME_PATH set if needed:

```sh
node scripts/browser-scrapline-workshop-preview.mjs /tmp/scrapline-shots
npx vitest run tests/parity/scrapline-workshop-preview.test.ts
```
