# Relay machined operatives: playtest notes

## Authenticated proof

- The Operative Lab exercises both served GLBs, face and back cameras, Escape and return to Practice.
- The match capture uses two authenticated players in Ember Yard, not a model viewer. Walk into the north lane on both teams, then close the distance. The High/Ultra path mounts nearby skinning, moves the limbs locally, preserves the arena depth buffer and draws the first-person view on top as before.
- The isolated depth fixture compares exact pixels: with an opaque wall, placing the operative behind it adds zero pixels; without it, the same model adds visible pixels. The projection parity tests cover yaw, pitch and multiple viewport aspects.
- The body topology, bind transforms and inverse bind matrices are retained. The art pass uses a distinct shell for each faction and has two baked 128px texture masks in each GLB. The render package includes foreground/back and sectional close-ups.
- No production push or deployment. No backend changes.

## Reproduce

From `frontend/`, run the production build and the asset contract; then run the installed browser QA with an available Chromium and Playwright:

```sh
npm run build
node scripts/qa/relay-operative-asset-contract.cjs /path/to/fit-pass/assets
npm run test:parity -- tests/parity/relay-operative-projection.test.ts
CHROME_BIN=/path/to/chromium node scripts/qa/relay-operative-depth.cjs
CHROME_BIN=/path/to/chromium QA_SCREENSHOT=/tmp/relay-lab.png node scripts/qa/relay-operative-lab.cjs
CHROME_BIN=/path/to/chromium RELAY_OPERATIVE_CAPTURE=1 RELAY_RENDERER=webgl2 RELAY_ART=/tmp/relay-match.png node scripts/qa/relay-versus.cjs
```

This does not certify target-hardware performance, authored motion, all extreme arm/armor poses, or a full gameplay LOD chain. The pre-existing arena texture-budget gate (320 KiB vs <96 KiB before mipmaps) still fails independently of these assets.
