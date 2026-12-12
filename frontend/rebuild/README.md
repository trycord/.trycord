# The frontend rebuild

The ground-zero rebuild of the Trycord web client, written beside the client it
replaces. It is React + Vite + TypeScript over the same API, with a small
internal design-system layer (`src/ui`) so screens share primitives instead of
re-deciding buttons and fields.

It is not a throwaway. It is versioned in Git, included in the Docker image,
and becomes the served client at cutover. Until then the current client keeps
running, unchanged.

## Where things are

| | |
|---|---|
| Entry | `index.html` -> `src/main.tsx` |
| Root, gate and route table | `src/app/App.tsx` |
| Matching rules | `src/platform/router.ts` - history URLs, longest prefix, segment boundaries |
| Backend address | `src/platform/config.ts` - stored, then `backend.json`, then the serving origin, then the hosted default |
| Session token | `src/platform/token.ts` - filed under the issuing origin |
| HTTP | `src/platform/api.ts` - one `request()`, typed `Api` methods, `ApiError` |
| State | `src/platform/store.ts` + `useStore.ts` - a value, listeners, `useSyncExternalStore` |
| Design system | `src/ui/primitives.tsx` + `src/styles/` - the canonical token library is imported, not copied |

## Commands

```
npm install
npm run dev        # http://localhost:5173, /api proxied to http://127.0.0.1:9971
npm run typecheck  # tsc --noEmit
npm test           # vitest
npm run build      # typecheck + production bundle in dist/
```

In development the backend runs on 9971 - either `npm start` in `backend/` or
the Docker stack (`docker compose up -d trycord` at the repository root), which
also serves the current client.

The rebuild itself runs in Docker too, on its own profile, with the API proxy
pointed at the application container and a Linux `node_modules` volume of its
own:

```
docker compose --profile rebuild up -d trycord-web-next
```

Then open http://localhost:5173. Outside Docker, `npm run dev` proxies to
`http://127.0.0.1:9971` (override with `TRYCORD_DEV_API`).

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

The cutover happens only when the ported surface reaches full parity: every
route, permission, data contract, E2EE path, Continuum behaviour, moderation
workflow, voice entry and admin capability. There is no partial cutover.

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
| Settings | `/settings` and profile, security, privacy, notifications, appearance, language, backend, and updates. Profile text and images are persisted through the existing API. The older `/account/*` addresses resolve to these pages. |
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
section (e.g. analytics, integration and ownership). Account encryption
management, onboarding and the instance chooser are separate from sign-in
and are not implemented here. A missing page remains an explicit unavailable
route, not a fabricated screen or imaginary API.
