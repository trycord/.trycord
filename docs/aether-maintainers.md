# Aether and Activities maintainer guide

Start with the [engine source audit](aether-2-source-audit.md), then pick the
affected title and use the [cross-title gates](aether-cross-title-gates.md).
A local preview, a release candidate and a public rollout are separate
checkpoints. Test the staged app on a disposable instance, not a live server.

## Preserve the engine and title boundaries

- **Client:** Shared engine modules live in `frontend/src/features/activities/`
  next to title adapters. Keep rendering, particles, cosmetic animation,
  audio playback and profiling on the player device. Reuse the current
  browser adapters rather than introducing another engine.
- **Server:** `backend/src/services/activities/` owns admission, applicable
  authoritative gameplay and session budgets. Keep simulation/state,
  permissions and persistence separate from presentation. Check both the
  launcher and direct endpoint under disabled settings. Add new title/mode
  switches under the [contribution rules](../CONTRIBUTING.md#ground-rules).
- **Scrapline:** Desktop opt-in only in this checkpoint. The preview currently
  borrows the Velocity admission endpoint/entitlement. Its sign-in entry
  uses existing instance authentication and a constrained return route, not
  third-party OAuth. The draft key is scoped to backend URL and account;
  blueprints are browser-local, not cloud synced or encrypted by the game.
  Scope avoids ordinary cross-account UI mixups; it is not protection
  against another party with access to the same storage. Keep old drafts on
  disabling a feature and do not claim independent hosting is shipped.
- **Data:** The shared asset pool uses bounded, same-origin requests and
  same-origin credentials, and rejects redirects. This is not a guarantee
  about every title's outbound requests. Keep renderer timings local unless
  a separately reviewed, clearly documented feature authorizes transmission.
  Do not put accounts, tokens, drafts, screenshots or raw logs in release
  artifacts; use disposable accounts and document data scope/retention for
  any new server feature.

## Add or update assets

Maintain the exact input revision or asset ID, asset license/notice and
distribution terms, changes, editable source or recipe, and the runtime
output path. Validate the output in-game rather than approving only source
renders. For example:

- [Relay art pipeline](../artwork/relay/README.md): pins the MakeHuman body
  source and hash, includes its CC0 notice, and maps the Blender recipe to
  the derived operative GLBs. Do not remove upstream provenance.
- [Red Basin art](scrapline-red-basin.md): records original material recipe and
  the difference between look references and shipping files. Never package
  third-party concept references as assets by default.
- `frontend/packages/vendor/LICENSE.three` is the official installed Three.js
  v0.187.0 notice, included under `dist/packages/vendor/` for the standalone
  staged web client. When upgrading Three, compare against the installed
  license and preserve the matching notice. The repository and binary
  distributions have different file sets; inspect each distribution's
  notices, not just the repository root.
- A title's notes or a dependency list are not a complete provenance manifest.
  No centralized per-file inventory for all Aether models, maps, thumbs and
  audio was found in the reviewed tree. Verify upstream items and individual
  outputs before importing or moving them to a new public package.

## Build, inspect and exercise the real entry point

1. From `frontend/`, run `npm ci` when needed and `npm run build` in a clean
   checkout. Run unflagged first. For an isolated Scrapline review only, repeat
   with `VITE_SCRAPLINE_PREVIEW=1 npm run build` (it replaces `dist`).
   Vite emits browser bundles; `scripts/stage-web.mjs` also stages legacy
   runtime trees and creates the serving `dist/index.html`.
2. List staged names (`find dist -type f`) and compare to tracked files under
   the stage input trees. Reject unintended environment files, private notes,
   source maps if not deliberately allowed, QA output and stray artifacts.
   Verify the exact relevant license/notice files and compare size deltas.
   A name check alone cannot certify bundle content. A preview flag gates
   route/UI behavior; it does not make emitted asset URLs confidential.
3. Run title parity and relevant backend admission checks. Use disposable
   authenticated browser entry through `/app/home/activities` and the direct
   title route. For Scrapline use `frontend/scripts/qa/scrapline-signin.cjs`
   and `scrapline-garage.cjs` for actual sign-in and account isolation.
   Confirm no regression on an unchanged title, desktop-only guidance,
   resize/reopen and context recovery. Test visible gameplay and record the
   renderer, hardware, flags and revision; HTTP success alone does not test
   the actual interactive view.
4. For changes to Scrapline handling, run the
   [Dynamics replay gate](aether-dynamics-baseline.md). Render/Flux/Surface
   changes also need the [flagship runtime checks](aether-2-benchmark.md).
   Never turn local CPU step timings into Pi capacity, GPU FPS or multiplayer
   throughput claims. Keep measurements and unresolved defects in the PR.

### Build inspection at engine review `85ef8d70`

Default and opt-in builds succeeded with 464 staged files apiece before the
Three notice was added. All 273 tracked stage-input files appeared in both.
Their file names contained no environment files, Git internals, source maps,
prompt/transcript or capture artifacts. No private contents were opened for
that check. Both included Scrapline chunks, PIP-2 and Basin textures; these
are shipped bytes even in the current unflagged build. Keep confidential
preview assets out of the public output entirely rather than relying on
catalog flags. Vite reported some minified chunks >500 kB; route transfer and
device impact were not measured by this inspection.

This check did not validate all title persistence, every network request,
the full package's content, physical-device behavior or production. It
does not describe an engine-wide migration or removal of remaining preview
and legacy gates.
