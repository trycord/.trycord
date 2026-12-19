# Activity platforms

The Activity library lists enabled direct-launch games under **Mobile + Desktop**
or **Desktop Only**. Play-mode filters apply inside each group. Existing touch
games stay in Mobile + Desktop. The Desktop Only group is intentionally empty
until an actual exclusive game is added.

Set a new direct game's `platform` in
`frontend/src/features/activities/activityCatalog.ts`. Register the route through
`activityViewport` in `frontend/src/app/App.tsx` to share that declaration with
the library and the direct-link guard. A touch-only client gets a warning instead
of mounting the game; a touch-capable laptop with a fine pointer can play.
Changing pointer capability does not eject a player who already entered.

This client rule is not an authorization mechanism. A game still has to check
the server launch or entry flags as before. Channel activities and unlisted
previews keep their existing controls and checks.

Run `npm run test:parity -- tests/parity/activity-platforms.test.tsx tests/parity/activities-directory.test.tsx`
from `frontend/` for the desktop-only fixture, capability changes, grouping, and
existing permissions. The production Chromium test is
`node scripts/qa/activities-platforms.cjs` after the frontend build, with
`CHROME_BIN` set if needed. It uses a disposable SQLite server.

## Velocity Workshop review build

Run VITE_VELOCITY_WORKSHOP_PREVIEW=1 npm run build in frontend/ to expose the
experimental /home/velocity/workshop desktop-only route and library card.
The same instance availability as Velocity must be enabled. A regular web build
does not expose it; the racing URL and its data are unchanged, but both Velocity routes are Desktop Only by product decision. The other existing games retain their current platform access.

Workshop blueprints are stored per backend and signed-in account on this browser.
The 3D assembly preview is optional; the grid remains fully editable without
WebGL2. The bot arena uses a local top-down simulation with an Aether 3D overview and a 2D fallback. No platform
catalog or workshop rollout is included in this local review.
