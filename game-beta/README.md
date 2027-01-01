# Owner-only games beta

Private runtime bundle, separate from the public frontend. This candidate contains Relay solo practice (checkpoint 17), Scrapline workshop/local skirmish, and Terraforge sandbox. The existing public games are unchanged. Public source does not imply access to the hosted beta.

To reproduce the beta bundle, check out base `b6fd26af7e263f95c9d5ea4c1758cfa7f03f00db` in an isolated checkout, concatenate the `game-beta/source.patch.part-*` files from this revision in order and apply the result with `git apply --binary`, run `npm ci` in `frontend`, then `npx vite build --config beta.vite.config.ts`. Copy the resulting `frontend/dist-games-beta/` into `backend/private/game-beta/` in the deployment checkout. Do not copy it to public frontend or Cloudflare output.

The API requires the exact username `trycord_administrator` and full platform administrator permissions, with a short-lived HttpOnly cookie and fresh authentication/role checks on every protected request. No new public matchmaking or persistent server-side game state is included in this preview.
