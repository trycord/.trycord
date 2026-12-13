# Trycord frontend

The React + TypeScript web client lives directly in this package, in `src/`.
It uses the same REST, realtime and encryption contracts as the legacy client.
The legacy browser shell, mobile web module, and developer portal stay in their
existing locations. The native app is a separate project.

## Develop and test

Use Node 22.13+ (on Node 22) or Node 24, from `frontend/`:

```sh
npm ci
npm run dev          # defaults to http://localhost:5173
npm test             # both suites; set CHROME_PATH for legacy browser tests
npm run build       # checks TypeScript and assembles frontend/dist/
```

By default Vite proxies REST and websocket upgrades to
`http://127.0.0.1:9971`. Override the proxy target with `TRYCORD_DEV_API`.
The development entry is `client.html`; Vite serves it at the origin root and
on browser refreshes. The shell checks for a locally stored backend override,
which still wins if the browser has one.

The existing `docker compose --profile rebuild up -d trycord-web-next` command
is kept as a compatibility alias for development.

## Deploy

- **Docker:** the runtime image receives the built package at its existing
  `/app/frontend` mount. The bundled public site, API, mobile module and
  portal stay at their existing paths.
- **Unified or split Express, without Docker:** set
  `TRYCORD_CLIENT_DIR=../frontend/dist` after building (the relative path is
  resolved from `backend/`). The server stamps the configured app mount
  into the entry's base URL and supplies the existing API config.
- **Standalone static host:** serve the contents of `dist/`, not the source
  directory. Use an HTML-history fallback to its `index.html` for client
  routes, but not for missing assets or API paths. Build with
  `TRYCORD_STATIC_MOUNT=/app` if installed below the domain root, and
  `TRYCORD_STATIC_API_URL=https://your-api.example` for a separate API.
  The API must allow the frontend origin. The shipped config otherwise
  points to the official API, as it did before.
- **Legacy rollback and desktop:** the raw `frontend/index.html` remains a
  dependency-free legacy entry. An Express install can point
  `TRYCORD_CLIENT_DIR` at that raw source tree to roll the web shell back.
  The Electron staging command still packages the legacy shell; it does not
  silently swap in the new web bundle.

The unmodified Express server only serves selected SPA URL families. The
built app therefore publishes unsupported or public-site-owned screen links
under the accepted `/home/` family: for example, `/app/home/developer/keys`
is the developer console at an `/app` mount. Existing in-app classic URLs
still resolve on Vite and hosts with a full HTML fallback. The bare URL
`/app/developer/keys` does not become an Express deep link; point bookmarks at
the canonical path. API paths, workspace community paths, and public
document routes remain distinct.

## Parity gates

A screen is ported only when all of these hold:

1. Every action it offers reaches a real route with the real contract; no
   placeholder buttons and no invented fields.
2. Server authorization is respected, and the rebuild does not rely on its own
   permission checks for security.
3. Loading, empty, refusal and network states are all drawn honestly.
4. Both the desktop composition and the small-width composition are usable.
5. Encrypted conversations are opened through the existing E2EE modules - the
   rebuild never handles plaintext it should not have.
6. Tests cover the ported logic, and the old client's tests stay green.

Do not treat packaging or a passing build as evidence of feature parity. See the project progress log for verified flows and known gaps.

## Voice

The copy follows what is known about how people read and speak: short
sentences (about 15 words on average), active voice, "you" for the reader and
"we" for the instance, specific labels ("Sign in", not "Submit"), and technical
states translated into human ones ("We could not sign you in", not
"Authentication failed"). Conversational is not casual: errors and anything
sensitive stay calm and direct. The same word is used for the same thing
everywhere, and if a line sounds stilted read aloud, it is rewritten.

## Native page routes

The rebuild keeps its account, workspace, community and conversation shell. Use
the directory, settings sidebar, or community overview to reach the new pages;
the same navigation is available in the phone drawer.

| Area | Native addresses and behavior |
| --- | --- |
| Public | `/discover`, `/status`, `/support`, `/legal/:doc`, `/terms`, `/privacy`. Discover reads the public catalog; status reads instance and health; document routes open the configured public site. |
| Account | `/login`, `/register`, `/forgot`, `/reset-password/:token`, `/verify-email/:token`. Registration reads the exact server-advertised terms and privacy versions. Delivery of email remains an instance capability. |
| Workspace | `/`, `/home`, `/menu`, `/communities`, `/you`, `/search`, `/notifications`, `/friends`, `/dms`, `/dms/:id`, `/users/:id`. Search honors server scope and goes to the result's containing channel/community; inbox supports unread state and older pages. |
| Settings | `/settings` and profile, security, encryption, privacy, notifications, appearance, themes, language, backend, and updates. Profile text and images are persisted through the existing API. The older `/account/*` addresses resolve to these pages. |
| Communities | `/servers/new`, `/invite/:code`, `/c/:slug`, and `/server/:id`. Member roster and channel, category, role, invite and identity settings pages read directly from the instance; supported edits follow existing permissions. |
| Channels | `/server/:id/channel/:channel` and direct `…/pins` pages; no separate preview or decryption service is introduced. |

Set the optional build-time `VITE_TRYCORD_PUBLIC_SITE` to the operator's public
web origin if the rebuild and its public site are hosted separately. The
existing public documents are not duplicated in the React bundle. Standalone
local development should point that variable at the backend's public site
when public-site routes are available there.

This slice is not a full-parity cutover. It does not natively port all legacy
workspace documents, boards, polls, events and files, federation, developer and
extension consoles, all platform admin screens, or every community settings
section (e.g. analytics, integration and ownership). Onboarding and the instance chooser are separate from sign-in
and are not implemented here. A missing page remains an explicit unavailable
route, not a fabricated screen or imaginary API.

## Legacy parity tracker

The classic client remains available during the transition. A classic workflow
is only marked native here when the new client owns the interface and calls
the existing service; leaving the classic file in the bundle is not parity.

| Workflow | Native state |
| --- | --- |
| Community rail, channel/DM navigation and context menus | Native. Verified real destinations, keyboard dismissal, permission-aware actions, and the narrow two-column drawer. The Trycord mark goes to Direct Messages; the sidebar lists real existing conversations. |
| Group DM settings | Native. Group identity and image, direct addition, role changes, explicit removal and transfer, and leaving use the stock server, including its two-member floor. |
| Personal themes | Native Frosted Glass/Solid, live device colour mode, presets, a validated local palette editor, and classic JSON import/export. Operators can list, install and roll back instance packages. Community-specific assignment and arbitrary CSS are not covered. |
| Private messaging | Native device registration and revocation, safety-number comparison, recovery-key reveal, sealed backup and recovery. Direct conversations have a key/status control backed by the existing protocol. Older-message restoration and other deployment topologies are not claimed. |
| Voice | Native moderator disconnect through existing server authorization. A removed client releases local capture and does not silently rejoin. Outbound screen sharing and peer audio over a public relay are not claimed. |
| Federation | Native channel history, composer, replies, pending outbox, edit and removal. Verified against a local Continuum instance without contacting remote peers. Cross-instance delivery and peer administration remain open. |
| Extensions and workflows | Native registry, permission review, installed packages, policy, workflow definitions, history, dry-run and manual run. Tested with built-in declarative packages and a log-only workflow, not third-party code or remote registry mirrors. |
| Operations | Administrators can publish and update incidents and maintenance. Signed-out readers see the same notices on the status page. More mail, backups and infrastructure administration, analytics, onboarding and ownership remain open. |
