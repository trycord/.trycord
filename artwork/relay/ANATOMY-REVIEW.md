# Relay anatomical reconstruction

The adult reference is the pinned [MakeHuman CC0 body mesh](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj). See the included [asset license](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md). The reference renders show its body topology, not export helper cubes. The bare chassis preserves that topology and volume while modifying local pelvic and synthetic surfaces. Mechanical actuators, interlocking back tiles, rib reinforcements, and neck hardware remain visible without exterior armor.

The armored cranial shells were lofted around human-derived anatomical cross-sections at the forehead, temple, occiput and jaw. Both have a neck connection and optically dark inset, continuous visor geometry. The pack brackets are visible in true side views; the six bare spinal tiles are seated against the posterior body. The chassis presentation includes its exposed service hardware; some of those small surfaces are hidden or omitted beneath armor.

## What was measured

| Character reference | Measured | Brief |
|---|---:|---:|
| Unarmored chassis height | 183.7 cm | ~185 cm |
| Ember / Frost exterior height | 184.6 / 184.7 cm | ~185 cm |
| Synthetic cranial shell | 23.5 cm, 7.82 head lengths | 23–25 cm, ~7.5–8 |
| Shoulder surface width | 45.8 cm | 44–49 cm |
| Chest contour width | 33.2 cm | 32–38 cm |
| Pelvis contour width | 33.8 cm; reference 38.4 cm | 30–35 cm |
| Wrist to middle fingertip | 19.5 cm (joint guides) | 19–21 cm |
| Foot surface length | Bare 26.8 cm; boots 28.3 cm | 27–29 cm |
| Extended arm span | 176.4 cm (segment estimate) | Near height |
| Relaxed fingertip | 9.4 cm above hip-to-knee midpoint (illustrative pose) | Around mid-thigh |

Approximate modeling guides, not clinical or universal proportions. Chest, waist and pelvis are center-crossing horizontal contours of the body only, not armor extents. The shoulder section is 2.4 cm above the joint center. Arm span is estimated from joint-chain lengths; the A-pose span on the chart is not extended span. Arm reach was not forced to exactly match stature. The 48-bone bind was preserved, incl. named bone transforms and inverse bind buffer in both runtime GLBs. These renders do not prove all movement, grip or extreme pose clearances.

## Reproduce the review

From the repository root with Blender 4.3+ and the pinned OBJ and four editable files:

```sh
python3 artwork/relay/measure_anatomy.py /path/to/base.obj
blender -b -t 4 -P artwork/relay/render_anatomy_review.py -- /path/to/base.obj /path/to/editables /path/to/review
python3 artwork/relay/layout_anatomy_review.py /path/to/review
blender -b -t 2 -P artwork/relay/check_anatomical_editables.py -- /path/to/editables
RELAY_ART_BASELINE=f488b87 node frontend/scripts/qa/relay-operative-asset-contract.cjs
```

All four full-body viewpoints use the same camera height, orthographic scale, lighting and floor/height markers for all four models. The separate head study uses a fixed tighter camera for all four. An optional relaxed front/side view of the synthetic chassis checks the articulated rig; it isn't a gameplay stance proof.

Relay only. No live deployment.
