# Relay humanoid source

The skinned chassis uses the [MakeHuman 2020 CC0 base OBJ](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj) with original topology and body UVs. Its helper meshes are not exported. The upstream asset licence is included in this directory. Original Relay layering, olive-graphite/ember vs ice-teal armor geometry, sealed optics, boots, vents, and asymmetric rear treatment were built in Blender. No outside code or images are used by the build tool.

## Rebuild

- Download that pinned revision of `makehuman/data/3dobjs/base.obj`. The SHA-256 should be `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c`.
- Run `blender -b -t 4 -P artwork/relay/build_operatives.py -- /path/to/base.obj /absolute/output-dir`. Append `ember-only` or `frost-only` to build one faction.
- Review the editable `.blend` and lit studio renders. If the previews pass review, copy `ember.glb` and `frost.glb` to `frontend/src/features/activities/relayOperativeAssets/`.
- Run the client build and mounted QA: `CHROME_BIN=/path/to/chromium node frontend/scripts/qa/relay-operative-lab.cjs` (requires the Playwright QA dependencies).

## Runtime boundary

The Operative Lab loads one candidate GLB at a time through the same-origin Aether asset manager. In a WebGL2 match, High shows at most one close rigged operative and Ultra at most two. The models share the arena projection and hardware depth; distant, low-quality, missing-asset and Canvas actors keep the previous rig. None of the gameplay hitboxes, controls, server events, first-person equipment or other Activities change.

Skinning uses the existing 48-joint bind, with cosmetic arm, head and leg poses driven locally by the existing snapshot interpolation and gait. There are no authored animation clips or full combat motion retargeting. The preview has not been profiled on a physical client; the production-ready visual and animation bar is still open.

## Machined candidate

This pass retains the anatomy and rig from the CC0 fit. Ember uses thicker
chamfered visor framing, a wide clipped crown, an extended nape guard, and
two thermal power modules. Frost has a swept ceramic shell, thin continuous
optics, a split pectoral assembly, and a narrow rear power cartridge.
Finger plates are rigid-weighted to individual finger bones, elbow/knee/ankle
hardware follows its corresponding limb, and the abdominal and spinal panels
follow the torso above/below the pelvis.

Two embedded 128×128 PNGs ship in each GLB: the synthetic textile tangent
normal map and its packed metallic/roughness map. Ceramic, coated optics,
carbon composite, titanium, and rubber are differentiated with separate
exported PBR material parameters. The editable files retain all shell parts
and modifiers; the runtime meshes merge their objects into one shared skin.
Assets remain candidates pending locomotion pose checks and target-hardware
testing. The proof in this package shows the bind pose, not authored animation.

## Cranial anatomy and comparison sources

The cranial geometry is an original continuous surface built from horizontal
sections measured against the pinned MakeHuman body. The synthetic jaw-to-crown
datum is 1.605–1.840 m; the helmet adds 9–10 mm at the crown rather than a
separate bounding box. Forehead, chin, temple and occipital profiles have
individual depth and width control. The curved lens uses shell faces recessed
into the forehead-to-cheek transition, with no rectangular visor mesh floating
outside. It preserves the armored silhouettes and intentionally omits an
external human nose, ears and skin.

Append `reference-only` for `reference-editable.blend`, or `synthetic-only`
for `synthetic-editable.blend`. The latter contains only the fully closed
visual chassis assembly (synthetic skull, ocular fittings, neck, spinal and
inboard joint details). The bare chassis elements are tagged
`relay_layer=chassis`; they are not merely the armored mesh with an incomplete
head hidden. Both use the same feet origin and named, unchanged 48-bone bind as
the Ember/Frost exports. In the export, the original shoulder/elbow/wrist and
hip/knee/ankle pivots stay fixed. The hip exterior is locally recurve-shaped,
and the boot exterior is shortened around the measured foot. The comparisons
are geometry references, not an assertion that every anthropometric goal or
relaxed pose was reached. Neutral comparison poses do not change clip binds.

## Fitted armor engineering

`fitted_armor.py` projects thin ceramic, carbon and textile shell sections
against the locked anatomical mesh. The panel inner walls, bevel returns and
material breaks are real geometry. The Ember load yoke and lap armor are
asymmetric from their respective centers; Frost has a sweeping anterior yoke,
narrow load harness and a recessed cobalt visor. Flexible joint sleeves are
authored separately and do not deform or replace the underlying chassis.
The latest cranial geometry is retained; the visor/material updates do not
alter the shell topology.

The editable shell objects record `relay_armor_zone`, `relay_armor_side`
where bilateral, and `relay_allow_overlap` where nesting is intentional.
The labels let the independent motion QA compare the actual neutral depth
against posed body incursions. A passing sampled check does not guarantee
intersection-free animation for every possible pose. Individual plate source
objects stay editable; the runtime export remains a single skinned model with
the same 48 bone names and inverse bind transforms. The fitted boundaries and
protective rims are authored here, with no external armor assets.
