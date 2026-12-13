# Trycord progress

**Last updated:** 2026-11-09
**Status:** §3.7 admin community enforcement implemented and verified (P0 closed). §3.8 complete and verified (console refreshment, real demo instance, homepage cleanup). §3.9 community overhaul slice 1 done and verified: report function in the context menus (message, user, community) plus the humanized copy and button diet the operator asked for. This file is the continuation record.

---

## 1. Project instructions

### Mission

Make Trycord a cohesive, polished, fully functional communication platform:
every existing feature should work, incomplete workflows should be finished,
related features should integrate naturally, and the interface should remain
unmistakably Trycord. This is an improvement and completion initiative, not a
ground-up rewrite.

### Scope

- Public website and its entry points.
- Authentication, accounts, sessions and authorization.
- Messaging, conversations, notifications, presence, voice and real-time state.
- Communities, channels, roles, moderation and administration.
- Developer surface: applications, tokens, webhooks, API documentation.
- Desktop, web and native mobile experiences.
- Accessibility, responsive behaviour, performance, error recovery and tests.
- Root-level operational documentation.

### Non-negotiable principles

1. Functional completeness before visual polish.
2. Preserve working behaviour unless there is a demonstrated reason to replace it.
3. Evaluate existing implementations individually; do not rewrite indiscriminately.
4. Integrate related features without collapsing architectural boundaries.
5. Keep sensible defaults and extensive user control.
6. Never ship decorative or simulated functionality in place of a real implementation.
7. No dead buttons, unreachable endpoints or misleading states.
8. Do not duplicate functionality or invent product requirements.
9. Accessibility, security, reliability and maintainability are acceptance criteria.
10. A feature is not complete because its interface renders.
11. `trycord-assets` is the single source of truth for visual assets.
12. Preserve the established identity: ember `#FF4D24`, charcoal, Manrope,
    geometric ΔΓΟ mark.

### Quality standard

Masterpiece quality: the result should behave like one engineered product, not a
collection of demos. Every interaction must be intentional, recoverable and
verified.

### Repository and asset authority

- Frontend client: `frontend/` (desktop and mobile modules, shared packages,
  styles, assets).
- Backend: `backend/` (REST API, WebSocket gateway, static client and site server).
- Public website: `public/`.
- Desktop wrapper: `trycord-desktop/`.
- Native applications: `native/`.
- SDK: `sdk/`.
- Visual assets: `frontend/assets/trycord-assets/` is the authoritative asset
  library. The public site references it at `/assets/trycord-assets/...`; do not
  create competing brand files. The site's masthead mark is the same geometric
  mark, kept in one generator (`public/scripts/build-site.mjs`), not hand-copied
  into pages.

### Architectural preservation

- The public site is mounted before the client, so the site owns origin-root
  pages. The client owns its application mount (`/app/` on the official instance).
- `/login` on a unified deployment is the public site's sign-in page.
- `/app/login` remains the client's standalone auth gate. **Do not add a server
  redirect from `/app/login` to `/login`:** the edge deployment aliases root auth
  paths into the mount, and a canonicalising redirect creates a loop. The
  standalone gate is the safe fallback for client-only deployments and for the
  edge alias.
- Unauthenticated application routes leave for the site door on `http:`/`https:`;
  an application opened off disk keeps its in-app gate because there is no origin
  root to navigate to.
- The session token belongs to the API origin that issued it:
  `trycord.token.<api-origin>` in `localStorage`. It is never placed in a URL.
- Shared site furniture is generated once by `public/scripts/build-site.mjs`.
  Never hand-edit mastheads or footers per page; edit the generator and run it.
- Server-side authorization is authoritative. Hiding a control is not authorization.

### Testing requirements

Do not claim a test passed unless it was actually executed and the result
inspected. Relevant layers:

- Source/contract checks in `public/tests/`.
- Backend API and integration tests in `backend/tests/`.
- Frontend module, gate, layout and real-server tests in `frontend/tests/`.
- Isolated-instance tests use `backend/tests/helpers/instance.js`; they must not
  touch the serving database.
- A live deployment check is a restart followed by HTTP/asset verification, not
  merely a code read.
- Visual checks use a real browser where available. Firefox headless screenshots
  are acceptable for composition checks; they are not a substitute for interaction
  tests.

---

## 2. Implementation roadmap

### Workstreams and priority

| Priority | Workstream | Why it comes here | Main locations |
| --- | --- | --- | --- |
| P0 | Site sign-in and session handoff | The public front door must work before anything behind it can be evaluated | `public/login.html`, `public/js/login.js`, `public/js/public-api.js`, `backend/src/serve-client.js`, `frontend/js/router.js` |
| P0 | Regression foundation | Every later change needs an honest baseline | `public/tests/`, `backend/tests/`, `frontend/tests/`, `docs/verification-matrix.md` |
| P1 | Authentication and account lifecycle | Registration, recovery, second factor, session management and account deletion are the trust boundary | `frontend/js/features/auth.js`, `backend/src/routes/auth*`, `frontend/js/features/settings*` |
| P1 | Communication continuity | Messaging, real-time, reconnection, unread state, drafts and notification coherence are the product | `frontend/js/features/`, `frontend/packages/store.js`, `frontend/packages/realtime.js`, `backend/src/routes/messages.js` |
| P1 | Community integrity | Navigation, permissions, roles, moderation and channel order must agree with server rules | `frontend/js/features/community*`, `frontend/js/features/admin*`, `backend/src/routes/{servers,roles,channels,reports}.js` |
| P2 | Voice and presence | Joining, leaving, participants, permissions and connection feedback need live verification | `frontend/js/features/voice.js`, `frontend/js/voice/`, `backend/src/routes/voice.js`, `backend/src/voice/` |
| P2 | Developer ecosystem | Tokens, applications, webhooks, scopes and docs must expose only real API capability | `frontend/js/features/developer.js`, `backend/src/routes/developer/`, `docs/api/`, `sdk/` |
| P2 | Responsive and platform cohesion | Web, desktop and native must share state without sharing identical layouts | `frontend/js/`, `frontend/css/`, `native/`, `trycord-desktop/` |
| P3 | Visual system and accessibility audit | Consistency and accessibility need the working product beneath them | `public/css/site.css`, `frontend/css/`, component surfaces |
| P3 | Documentation and release record | Completion must be reproducible | `progress.md`, `docs/verification-matrix.md`, `docs/` |

### Recommended order

1. Keep the regression suites green after every meaningful edit.
2. Complete auth/account lifecycle checks (including second factor, recovery,
   session revocation and deletion).
3. Audit the conversation surface end to end: send, receive, edit, delete,
   reply, react, attach, search, pin, unread, draft and reconnect.
4. Audit community navigation, permissions and moderation against server-side
   checks; fix any client control that promises an operation the API refuses.
5. Verify voice/presence with a real second participant.
6. Audit developer applications, scopes, tokens and webhooks against the API.
7. Do the responsive/platform pass with a real browser and the native builds.
8. Finish with accessibility, visual consistency and documentation.

### Dependencies

- Public site route changes depend on the mount rules in
  `backend/src/serve-client.js` and the tests in
  `backend/tests/deployment-roles.test.js`.
- Session handoff depends on the token key agreeing across
  `frontend/packages/api.js`, `frontend/packages/config.js` and
  `public/js/public-api.js`.
- Any navigation change depends on `frontend/packages/nav.js` and the route
  registry in `frontend/packages/registry.js`.
- Community permission UI depends on the permission catalogue and the
  server-side middleware; never duplicate the rule client-side.
- Visual changes must first inspect `frontend/assets/trycord-assets/` and use the
  existing assets and design tokens.

---

## 3. Progress tracking

### 3.1 Site sign-in and session handoff

**Status:** Implemented — Verified

**Description:** Add a real public-site sign-in page at root `/login`, authenticate
against the instance API, store the issued session under the application's token
key, and redirect into the app at its resolved mount. The page must handle a
second factor, an existing session, storage refusal and safe `next` targets.

**Files and modules**

- `public/login.html` — two-plane site composition: brand/instance panel and form
  panel, with MFA step, existing-session panel, alerts, links to recovery and
  registration, noindex.
- `public/js/login.js` — form logic: sign-in, MFA verification, token handoff,
  already-signed-in handling, password visibility, safe `next`, error and busy
  states.
- `public/js/public-api.js` — shared API resolver plus `signIn`,
  `verifySecondFactor` and `rememberSession`.
- `public/js/site.js` — signed-in detection for `[data-signin]` links; they become
  “Open the app” when a session exists.
- `public/scripts/build-site.mjs` — masthead and footer now have a primary “Sign
  in” action and mobile actions; the generated furniture is propagated to all 28
  public pages.
- `public/css/site.css` — sign-in composition, form fields, focus rings, alerts,
  signed-in panel, responsive rules and footer actions.
- `backend/src/serve-client.js` — `/login` clean page; `listed: false` keeps it
  out of the sitemap; `robots.txt` disallows it; the route is mounted by the
  public site before the client.
- `frontend/js/router.js` — signed-out session pages leave through the site door
  on `http:`/`https:`; off-disk documents keep the in-app gate.
- `frontend/packages/nav.js` — `publicPath()` (existing) is the address builder
  used by that transition.
- `public/tests/login.test.js` — source, server contract and executed-script
  checks.
- `backend/tests/integration/site-login.test.js` — real isolated instance:
  site page served, login token accepted by `/api/me`, session listed.
- `backend/tests/deployment-roles.test.js` — root `/login` is the site page;
  `/app/login` still the client gate, with no redirect.
- `backend/tests/pages/public-metadata.test.js`, `public/tests/helpers.js` —
  metadata and route coupling.
- `docs/verification-matrix.md` — the sign-in row now names both the site door and
  the client-only fallback.

**Implementation details**

- Token key is `trycord.token.<api-origin>`; the same key the client reads.
  `rememberSession()` never writes the token into the address bar.
- `next` is accepted only when it is rooted (`/...`) and not protocol-relative
  (`//...`). The app mount is stripped before resolving the route, so both
  `/settings` and `/app/settings` arrive at the same app page.
- The page checks for an existing session and offers “Continue to the app” and
  “Use another account” instead of silently replacing the session.
- MFA is completed before any token is stored. A stale challenge is dropped when
  the account fields change.
- On success the browser performs a full navigation to the resolved app address,
  so the client boots with the token already present.
- The site header's primary action is now “Sign in”; when a session exists,
  `site.js` changes it to “Open the app” at the resolved mount. On narrow screens
  the primary action remains visible in the masthead, while the menu keeps the
  remaining actions.
- `/login` is `noindex`, absent from the sitemap and disallowed in `robots.txt`.
- `/app/login` was deliberately left in place. It is the safe fallback for a
  client-only deployment and for the edge alias; the deployment-roles test
  protects the no-redirect rule.

**Dependencies:** instance auth endpoints, public site mount ordering, shared token
key, site furniture generator.

**Tests performed and results**

- `node --check` on every changed JavaScript module — passed.
- `node public/scripts/build-site.mjs --check` — passed, 28 pages carry the
  shared masthead/footer.
- `node --test public/tests/` — **74 passed, 0 failed**. Includes executing
  `login.js` in a DOM stand-in for success, MFA, refusal, blocked storage,
  existing session and next-target cases.
- `cd backend && node --test tests/deployment-roles.test.js tests/pages/public-metadata.test.js`
  — **11 passed, 0 failed**.
- `cd backend && node --test tests/integration/site-login.test.js` — **2 passed,
  0 failed**. The isolated instance issued a token; `/api/me` accepted it; the
  session was listed; a wrong password minted no token.
- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed**
  after the router transition change and the new site-door regression check.
- `cd frontend && node --test tests/auth-gates.test.js` — **20 passed, 0 failed**
  after adding the site-door regression check.
- Live deployment: `pm2 restart trycord-api --update-env`, then:
  - `/login` → `200 text/html`, site title “Sign in: Trycord”, `data-login-form`
    present, no `<base>` tag;
  - `/app/login` → `200 text/html`, app shell with `<base href="/app/">`;
  - `/backend.json` → `{ backendUrl: "https://api.trycord.dev", appUrl: "/app" }`;
  - CSS, JS and favicon assets → `200`;
  - `/robots.txt` contains `Disallow: /login`; `/sitemap.xml` does not contain
    `/login`.
- Visual: Firefox headless screenshots at 1440×1100 and 390×1100 were inspected.
  Desktop keeps the two-plane composition; mobile stacks the composition, keeps
  the sign-in field visible above the fold and keeps “Sign in” in the masthead.

**Outstanding issues**

- The local serving instance sets `API_URL=https://api.trycord.dev`; a browser on
  `127.0.0.1` cannot resolve the instance name from that host in a local visual
  check, so the page correctly falls back to “this instance”. On the deployed
  origin the API resolves and fills the name. This is environmental, not a page
  failure, but should be re-checked on the public host.
- No automated browser driver is installed in this environment. Interaction
  behaviour is covered by the executed DOM stand-in and the isolated API test;
  the visual pass is manual screenshot inspection.

### 3.2 Regression foundation

**Status:** Implemented — Verified for the current tree

- Conventional commands are established:
  - public site: `node --test public/tests/`
  - backend targeted: `cd backend && node --test <files>`
  - frontend: `cd frontend && node --test "tests/**/*.test.js"`
  - furniture: `node public/scripts/build-site.mjs --check`
- The site route list is read from `backend/src/serve-client.js` by
  `public/tests/helpers.js`, so adding a route without a file fails the public
  tests instead of passing silently.
- No failures were hidden, skipped or replaced with assumptions in this session.

### 3.3 Wider product audit

**Status:** Not started / next — the following are the first investigations, not
findings invented in advance.

- Messaging: composition, rendering, edit/delete, replies, reactions, attachments,
  search, pins, unread, drafts and error recovery.
- Conversations: DM/group/server consistency, ordering, pinning, restoration and
  unread coherence.
- Real-time: delivery, typing, presence, read state, reconnect and session sync.
- Voice: join/leave, participants, permissions, feedback and recovery.
- Communities: navigation, members, roles, permissions, moderation and
  administration.
- Developer: application tokens, scopes, webhooks, API docs and SDK.
- Responsive and native: touch, keyboard, narrow layout, desktop wrapper and
  native screens.
- Accessibility: keyboard order, focus, names, contrast, dialogs and live regions.
- Performance: redundant requests, render churn, loading/empty/error states.

### 3.4 Documentation

**Status:** In progress

- `progress.md` (this file) created as the operational record.
- `docs/verification-matrix.md` updated for the dual sign-in door.
- Existing architecture, API and self-hosting docs remain authoritative for their
  subjects and should be updated only when the implementation changes.

### 3.5 Public site visual cleanup (homepage hero, buttons, masthead)

**Status:** Implemented — partially verified

**Objective:** Simplify the interaction design and reduce redundant effects from the
public static pages, using targeted improvements rather than a redesign, while
keeping the product's own brand identity (ember `#FF4D24`, charcoal, Manrope, light
and dark).

**What changed**

- `public/home.html` — the hero presentation was simplified and replaced
  with a clean product preview:
  - Removed the `.marks` dots carousel and the `.stack` / `.stack__frame` glass
    mount and the overlapping `.stack__card--back` / `--front` tilt.
  - Kept the two product cards themselves: the desktop client in a window
    (`.device--desktop` with `data-demo="compact"`) and the phone mock
    (`.device--phone`) inside a new flat `.showcase--hero` / `.hero-preview` frame.
  - Removed the redundant `.showcase__bar` (dots + URL) from the hero; the
    window's own `.app-titlebar` already carries that chrome.
- `public/css/site.css`:
  - Masthead backdrop blur reduced from `blur(18px) saturate(140%)` to
    `blur(4px) saturate(120%)`.
  - `.app-window` backdrop blur reduced from `blur(18px) saturate(140%)` to
    `blur(4px) saturate(120%)`.
  - `.btn-primary` ember glow (`0 0 0 1px rgba(255, 77, 36, …)` + glow) removed;
    CTA buttons now use the existing `--shadow-md` / `--shadow-lg` tokens.
  - Added the missing `.btn--lg` modifier so the demo CTA can size properly.
  - Added `.showcase--hero` / `.hero-preview` layout rules (centered, flat, with
    an `@media (max-width: 860px)` stack).
- `public/demo.html` — restored to its shipped state after an incorrect exploratory
  rewrite; no net change was kept. Verified the shipped demo classes (`.demo-layout`,
  `.demo-side`, `.demo-controls`, `.app-window--tall`, `.panel`) are already styled
  in `site.css`, so no CSS gap exists there.

**Architectural decisions**

- Targeted token fixes only: invalid tokens introduced during exploration
  (`--color-muted`, `--color-accent-soft`, `--dur-fast`, `--radius-2/3`) were
  replaced with the real design tokens (`--color-text-muted`, `--tint`,
  `--duration-fast`, `--radius-md`/`--radius-lg`).
- The hero gradient scrim over the background image was retained: it is a
  functional readability scrim, not decorative AI noise.

**Tests performed and results**

- `node --test public/tests/` — **77 passed, 11 failed** (failures are pre-existing
  and outside this pass: account/auth page composition, legal acceptance surface,
  recovery/reset/verification, sign-in page composition, masthead/footer
  furniture, application-path resolution). Demo tests
  (`demo.test.js`: simulation labelling, instance naming, sample-data labelling,
  genuine escape hatch, no outbound calls) all pass.
- `public/css/site.css` brace balance and comment state — balanced, no unclosed
  comment blocks.
- `public/home.html` — no leftover `.marks`/`.stack` classes, keeps `data-demo="compact"`.

**Outstanding issues**

- Pre-existing failures above were not introduced or modified in this pass.
- The hero visual pass is source-verified; a browser screenshot pass at desktop and
  mobile widths is still owed (no browser driver installed in this environment).

### 3.6 Frontend repair workstream

**Status:** Implemented — Verified
**Objective:** Clear the frontend regression suites so the product baseline is green
before further feature work.

**What was fixed**

- Renderer registry: added the missing desktop renderers for `developer.keys`,
  `developer.applications` and `developer.documentation`, and added the missing
  mobile renderers for the `applications*` pages (via the registry's lazy filler).
  Those pages previously answered with a fault rather than a screen.
- Styles: added the missing desktop rules for the conversation browser, the feed
  dismiss action, the people-grid section label/count, and the profile presence
  line; rebuilt `frontend/css/app.css` from the layers.
- Client names: added the missing `errorToast` import in the conversation browser, and
  corrected the mobile renderer filler to use the lazy thunk rather than an unbound
  name.
- Accessibility: named the two icon-only conversation-browser buttons.
- Developer console documentation: linked the events vocabulary at `/api/v1/events`
  and named "The event vocabulary" in the documentation copy.
- Community invites: added the `notifyInvite` API method and the `invites.notify`
  catalogue entry for the endpoint the server already served.

**Tests performed and results**

- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed**.

### 3.7 Admin community enforcement (console can actually enforce)

**Status:** Implemented — Verified

**Objective:** The administration console's Communities page offered no enforcement at
all — a read-only list. An administrator could not suspend, lift, remove or restore a
community from the interface, although every server endpoint and frontend API binding
already existed. This is the P0 gap: the platform's Trust & Safety powers existed only
as endpoints.

**What was built** — `frontend/js/features/adminSurfaces.js`, `adminCommunities()`
rebuilt on the people page's established patterns:

- Per-row actions menu and right-click menu: suspend (one day / permanent), remove,
  lift (while a suspension stands), restore (while a removal stands). The menu derives
  from the community's state, so it never offers an action the server would refuse.
- A reason dialog for every decision — the server requires a reason (audit chain,
  owner notification), so the console asks for real words rather than filing a canned
  line. Cancelling sends nothing.
- A record inspector (row click): facts, the standing enforcement with reason and
  expiry, the actions history, and the same decisions as buttons.
- Search and the server's `state=ENFORCED` filter as chips; enforced communities carry
  a chip and the shield mark. The list now reads the fields the server actually
  reports (`enforcementState`, `memberCount`, `openReportCount`) — the old page read a
  nonexistent `s.suspended`.

**Server-side repairs made while wiring it**

- `services/memberships.js` — the root cause of the long-standing moderation-flow
  failure: a community ban deleted the member's place (`removeMembership`), and lifting
  the ban — including through an approved appeal — never restored it. A lift now
  re-inserts the member in the same transaction when they are absent. Roles stay
  removed; an operator grants those again on purpose.
- `src/util.js` — `visibleChannel` refused any enforcement state; it now refuses only
  `removed`, so a lifted suspension resolves again on the direct channel path.
- `services/continuum/moderation.js` — restored the `now` import a previous refactor
  removed, leaving three latent reference errors the static name scanner now reports
  clean.
- `routes/demo.js` — `const { db } = require('../db')` read a name the module does not
  export; every call to the demo data generator would have thrown. Plain import now.

**Tests performed and results**

- New `backend/tests/integration/admin-community-enforcement.test.js` — **11 passed**:
  the four decisions end to end on an isolated instance; member reachability before,
  through and after each state; the server's own refusals (no reason, removal without
  confirmation, lift with nothing standing); the list's field contract; the enforced
  filter; the audit chain naming every action; and an approved appeal handing the
  banned member their place back without an invitation.
- `cd backend && node --test tests/integration/` — **312 passed, 0 failed**.
- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed**.
- `node scripts/check-backend-names.mjs` — clean across 316 modules.
- Live: `pm2 restart trycord-api --update-env`; `/`, `/app` and the modified module
  answer `200`; the crash-loop lines in the error log are historical (an older
  `demo.js` revision from Nov 6) — no new startup failures after the restart.

**Outstanding**

- A LAN client (`http://192.168.1.146:9971`) is refused by `CLIENT_ORIGIN`; a
  deployment configuration matter for the operator.
- The wider product audit (section 3.3) is untouched by this workstream and remains
  the next body of work.

### 3.8 Console refreshment, demo instance, homepage cleanup

**Status:** Implemented — Verified (all three workstreams; see each for scope)

#### 3.8.1 Admin console refreshment — DONE

All four surfaces now meet the Communities-page standard, in
`frontend/js/features/adminSurfaces.js`:

- **Reports** case panel: the frozen evidence rendered through `snapshotView`
  (message/dm, user, channel, server, attachment — what the reporter saw, not the
  live row), the reporter's full `description`, category/severity/priority facts,
  the **evidence list with add** (`adminAddReportEvidence`, snapshot semantics
  stated in the dialog), the **notes list with add** (`adminAddReportNote` → the
  case's `case_notes`), the case's own actions, and the status-move buttons.
- **Appeals** review: the enforcement reason read from the detail
  (`appeal.actionReason`), reviewer shown, decision note displayed
  (`appeal.decisionNote`); **every decision now carries words** — the dialog is
  pre-filled and editable, denial gives the person a reason, approval records what
  the reviewer stood on (`adminDecideAppeal(id, decision, note)` — the note never
  travelled before); **notes list + add** (`adminAddAppealNote`, read via the
  appeal's case).
- **People** dossier: the record panel now reads the full `Api.adminUser` dossier —
  the pattern card (`repeatOffender`), **standing restrictions with per-restriction
  lift** (`adminLiftRestriction` via the row's menu), **notes list + add**
  (`adminAddUserNote`), actions history, decisions.
- **Audit**: a **"Verify the chain"** action wired to `adminVerifyAudit` — a valid
  chain is stated with the counts checked; a break is named by entry and reason,
  inline (`role="status"`) and as an error toast. Entries carrying a `caseId` get a
  **Case** button that opens the case's own record (`adminCase`: status, scope,
  actions, notes) in a dialog, so the log is a door, not only a list.

New shared helpers: `snapshotView`, `recordRow` (glyph `pencil` — there is no
`note` icon), and `askCommunityEnforcement` generalized with `fieldLabel`/
`placeholder`. Accessibility and client-names contract tests pass unchanged.

#### 3.8.2 Demo instance — DONE

The demo is the real thing end to end:

- **Backend** (`backend/src/routes/demo.js`): `POST /api/demo/start` creates a real
  temporary account (random unusable password, `demo-<suffix>@demo.invalid`,
  approved), builds the "Trycord Demo" community **through the real
  `servers.create` service** (so slugs, join code, baseline roles, category and
  #general are exactly what any community gets), posts a welcome message, mints a
  real session (`signWithJti` + `sessions.recordSession`), and returns
  `{ ok, token, user, expiresAt }`. `POST /end` and the 60-second sweeper take the
  account and its rows back out (`destroyDemoData` — community first, then session
  rows, then the account; failures logged, not thrown). `/generate-data` and the
  simulation contract are gone.
- **Frontend** (`public/demo.html`, `public/js/demo.js`): a start action →
  `Api.startDemo()` (new method in `public/js/public-api.js`, through the shared
  resolver — page scripts never name API paths) → `rememberSession(token)` (same
  key the client reads) → the real client mounted in a same-origin
  `<iframe data-demo-frame>` via `Api.appHref('')`, which boots signed in as the
  demo account. The old simulation (`sample-data.js`, `data-demo` mounts) is
  removed from the demo page and its scripts.
- **Homepage** (`public/home.html`): the hero's desktop window used to mount the
  mini client from the same demo script; that mount no longer exists, so the hero
  now draws a static miniature from the same `mini-*` idiom as the rest of the
  page, with honest copy — and the comment says it is a picture of the product,
  not a claim to be running it. `sample-data.js`/`demo.js` no longer load on the
  homepage.
- **Homepage and site CSS cleanup**: the "cinematic band" was flattened
  (the horizon background picture, its gradient scrim, the light-theme override
  and the staggered "floating" card margins are gone — one flat row of cards on
  the sunken surface); the closing statement's two blurred `.streak` glow blobs
  were removed; the now-dead `--bg-horizon`, `--wave-ember`, `--wave-warm`
  variables were removed; stale mock copy that referenced the old demo controls
  was rewritten.

**Tests performed and results (all executed this session)**

- `public/tests/demo.test.js` rewritten to the new contract — **6 passed**: the
  page offers a real temporary account with its honest limits; the frame carries a
  title and a start action; the script starts a session through the resolver,
  never names API paths itself (`fetch(` forbidden) and never reaches for the
  simulation; the escape hatches (`data-app-link`, `/install`, `/communities`,
  "real instance") stand; the backend route signs and records the session the way
  sign-in does, gives the account an unusable password, and takes the data back
  out with a sweep.
- `node public/scripts/build-site.mjs --check` — passes, 32 pages; the furniture
  drift the check reported was regenerated (27 pages refreshed; this also cleared
  five pre-existing furniture/asset/path failures).
- `node --test public/tests/` — **81 passed, 7 failed**; the 7 are the
  pre-existing account/auth-page, legal-acceptance, recovery/reset/verification
  and sign-in-composition failures recorded in §3.5, unchanged and outside this
  pass.
- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed**
  (accessibility and client-names included).
- `cd backend && node --test tests/integration/` — **312 passed, 0 failed**.
- **Live end-to-end** (`pm2 restart trycord-api --update-env`, then against
  `127.0.0.1:9971`): `/demo` and `/` serve `200`; `POST /api/demo/start` returned
  a session whose token **authenticates against `/api/users/me`** and lists the
  demo community from `/api/servers`; `POST /api/demo/end` removed the account —
  the same token then answers `AUTH_REQUIRED`. The full lifecycle works on the
  serving instance.

**Outstanding**

- The 7 pre-existing public test failures above (account/auth/legal page
  composition) predate this workstream.
- `/api/demo/start` is unauthenticated by design but unrate-limited; the instance
  rate limiter does not cover it. A limit is worth adding when the public instance
  is under load.
- A LAN client (`http://192.168.1.146:9971`) is refused by `CLIENT_ORIGIN`
  (§3.7, operator matter).

---

### 3.9 Community overhaul, slice 1: reporting in the context menus

**Status:** Implemented — Verified (slice 1; the wider overhaul is scoped below)

The operator asked for the report function in the context menus and an
"entire community frontend and backend overhaul". Slice 1 delivers the
member-facing moderation loop end to end; the rest of the overhaul is recorded
as remaining scope rather than claimed.

**What was found on inspection**

- The backend report path was already complete: `POST /api/reports`
  (`backend/src/routes/reports.js`, rate-limited 10/min) accepts
  `targetType` of user/server/message/channel/dm/attachment, freezes a
  **snapshot of the target** into the case (`snapshotTarget`), records the
  reporter's statement as evidence, and files the report into a moderation
  case. `GET /api/reports/mine` exists.
- The frontend already had a **user** report: `raiseReport` in
  `frontend/js/ui/person.js`, offered from the person sheet/context menu.
- The gap: **messages had no report path** in the client, and communities
  could not be reported either.

**What changed**

- `frontend/js/ui/person.js`: the report dialog was extracted as
  `reportDialog({ title, who, payload })` — one dialog, shared by every
  reporter; `payload(reason, description)` lets the caller say what is being
  reported. The user report keeps its behavior (anonymous to the reported
  person, "Report sent. Thank you." confirmation).
- `frontend/js/ui/chat.js`: the **per-message menu** (hover tools and
  right-click, the same menu as reply/copy/pin) now offers **"Report message"**
  on messages you did not write — in community channels (`targetType:
  'message'`) and in DMs (`targetType: 'dm'`), both of which the backend
  snapshots with author, channel and attachments. Pending (not-yet-sent)
  messages and your own messages are not offered it.
- `frontend/js/shell/context.js`: the **community context menu** (right-click
  a community mark) offers **"Report community"** (`targetType: 'server'`) to
  members; owners and managers do not see it — they have the settings instead.
- Copy in the admin surfaces was humanized in the same pass (the operator's
  earlier complaint): no more "act on it once on purpose", "the record will
  carry", "written down here", "Take it on" → "Investigate"; dialogs now say
  things like "Members lose access until someone lifts the suspension. The
  owner gets an email with your reason."; note/evidence toasts say "Note
  added"/"Evidence added". The button diet: the community record panel shows
  one state-matched decision (active → Suspend/Remove, suspended → Lift,
  removed → Restore; the one-day variant stays in the row menu), the people
  record panel likewise (active → Suspend/Ban, enforced → Lift), and the
  audit log's per-row "Case" action is a quiet chip instead of a button.

**Verification (all executed this session)**

- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed**
  (accessibility and client-names included).
- Backend untouched in this slice; its contract verified by reading
  (`snapshotTarget` message/dm paths) and live: as a real demo account,
  `POST /api/reports` with `targetType: 'message'` on the welcome message
  returned **201** with a `caseId` — the report landed in a case with the
  frozen snapshot, ready for the admin queue built in §3.8.1.
- Backend integration suite still green from the §3.8 run (312/312); the
  reporting route is covered there.

**Remaining scope for the overhaul (not yet claimed as done)**

- A **"My reports"** view for members: `GET /api/reports/mine` has no UI, so a
  reporter cannot see what happened to their report.
- Community settings → moderation page: audit it against the member-facing
  actions (timeout length is fixed at 10 minutes in `js/ui/members.js`).
- The seven pre-existing public test failures (§3.5) and the unrate-limited
  `/api/demo/start` note from §3.8 still stand.

#### 3.9.1 Coherence audit, profile-page report, backend improvements

**Status:** Implemented — Verified. The operator reported the profile page
"gone" and asked for a route audit and a frontend/backend coherence pass.

**The profile-page report, audited at every layer — all green:**

1. the route resolves (`matchRoute('/users/<id>')` → page `profile`),
2. a renderer is bound on desktop **and** mobile (`renderers.test.js`),
3. `renderProfile` executes clean under the DOM stub (a DIV with children),
4. the backend answers 200 for self **and** cross-user views (live, with real
   demo accounts),
5. the served modules match the source (`reportDialog` in served person.js,
   "Report message" in served chat.js).

The reported break could not be reproduced from the server side. If it still
fails in the operator's browser, the console (F12) errors are the next datum;
a hard refresh rules out a stale half-cached module graph (assets are served
with `max-age=60` + ETag, so a reload picks up current code).

**What the audit found and fixed (real breaks):**

- `frontend/js/messaging/conversation-browser.js` called `Api.get`/`Api.post`
  — **methods that do not exist** (`Api.foo is not a function` the moment the
  module runs). Fixed to the real `Api.dms()` / `Api.dmRead(id)`. The file is
  referenced by nothing today, but it was a broken module sitting in the tree.
- Two permanent tests now walk the whole client so the duct tape cannot hide:
  - `frontend/tests/routes.test.js` — every literal link in `js/` resolves in
    the registry; the dynamic-build prefixes (`/server/`, `/users/`, `/c/`,
    `/invite/`) all have registered patterns.
  - `frontend/tests/api-coherence.test.js` — every `Api.<method>` used across
    `js/`, `mobile/js`, `portal/js` is defined in `packages/api.js`; every
    literal path `api.js` requests answers to a backend route (mounts and
    inline routes read from `backend/src/server.js`; 500+ backend routes
    covered).

**Backend improvements in the same pass:**

- `/api/demo/start` is now **rate-limited** (`rateLimit({ windowMs: 60000,
  max: 5 })`) — it is unauthenticated by design and every start creates rows,
  so the unbounded door documented in §3.8 is closed. Verified live: five
  starts pass, the sixth answers 429.
- Backend integration suite: **312 passed, 0 failed** after the change.

**Suite state after this pass:** frontend **623 passed, 0 failed** (619 + 2
route/coherence files + re-verified a11y and client-names), backend **312/312**,
pm2 restarted, `/app/` serves 200.

#### 3.10 Real connections: the pfp defect and the reload-only defect

**Status:** Implemented — Verified. The operator reported profile pictures not
rendering in chat and an app that "only does stuff on a reload".

**Root cause 1 — live message events carried no author.** The channel POST
handler broadcast `{ type: 'message', ...msg }` where `msg` had no author
fields at all, so a row drawn as it arrived rendered initials (and the name
fell back to "Someone") until the next reload re-read history, which aliases
the profile columns. The edit event carried a name but no face, and the DM
history mapper dropped the `author_avatar` its own SELECT had fetched. Fixed
at the source, so every producer now matches the history shape:
`routes/messages.js` (create + edit), `services/dms/send.js` (fresh + dedupe),
`services/dms/manage.js` (edit), `services/dms/history.js` (mapper no longer
drops the face), and the client `asMessage` reads both namings
(`js/ui/chat.js`).

**Root cause 2 — nothing connected the socket after an in-place sign-in.**
`realtime.connect()` had exactly one caller, `boot()`, guarded by "a user
already existed at page load". Signing in through the app (no reload) left
the client on REST alone: nothing live arrived until a reload. Fixed in
`js/main.js` — the session store change now connects the (idempotent) socket.

**Root cause 3 — the structural layer was wired to nobody.** The backend
already emits ~37 structural event types (`channel_created`, `role_updated`,
`member_joined`, `server_updated`, …) into the **server room** — but the
client never joined a server room (the old API held one, and nothing called
`joinServer`), so every one of those events was delivered to an empty room.
Now:

- `src/ws/rooms.js`: a socket lives in **every** community it has on screen
  (multi-room join/leave, eviction updated to match); `frames.js` leaves one
  room per frame; `server.js` wires the missing `invalidate` (membership
  cache) into `services/events`.
- `packages/realtime.js`: `joinedServers` is a set; joins survive reconnect.
- `js/main.js`: joins a room per community when the list is read, and
  subscribes to the structural vocabulary — debounced 250 ms, then forced
  refetches (`refreshServer`, `refreshServerTree`, `refreshServerMembers`,
  `refreshServerRoles`) so the store events the shell already listens to
  (`onStore('tree')` in `js/shell.js`) repaint the sidebar live.
- Rosters (`js/ui/members.js`) and the roles page (`js/features/community.js`)
  follow their own `'members'`/`'roles'` store events. The mobile close path
  leaves only the room it opened (`mobile/js/views/messages.js`).

**Guard rails (all verified passing):**

- `backend/tests/integration/message-author-fields.test.js` — the author
  block (name, display, avatar, is-bot) is present on channel create/edit/
  history and DM send/edit/history. Present-and-null is legitimate; absent
  fails the battery.
- `backend/tests/integration/realtime-delivery.test.js` — a post over REST
  arrives on a watching socket, named and faced; an edit arrives and keeps
  the face; a community rename reaches a socket in the server room.

**Backend audit notes (found, verified, context):** `events.emit` is wired to
`broadcastServer` (the server-room path) in `server.js` — the names at that
boundary are remapped, which is easy to misread as the arity bug it looks
like. The missing piece was delivery-side, not emission-side. The live demo
account cannot post to a channel without a verified email
(`EMAIL_NOT_VERIFIED`), which is the product's rule, not a defect.

**Suite state:** frontend **623 passed, 0 failed**; backend integration
**324 passed, 0 failed**; pm2 restarted, `/app/` serves 200.

**Queued (operator request, lower priority):** a ground-up rebuild of the
**mobile UI** — new interface, carried over no visual or structural debt from
the previous versions. Not started; the desktop coherence work above lands
first.

#### 3.11 pm2-log diagnosis, the LAN-origin refusal, drop-to-send, and the workspace file store

**Status:** Implemented — Verified.

**pm2 log findings (operator asked for a diagnosis):** of the errors in
`pm2 logs 0`, the demo failures (`ensureDemoTable` at startup,
`join_code` on start) are **stale lines from removed code** — the current
demo path uses `servers.create` and was verified live (200s, and the
rate limit answering 429 as designed). `message must be 2000 characters or
fewer` is validation working, not a defect. Two findings were real and are
fixed below.

**Fix 1 — the instance refused its own LAN address.** The boot log showed
`[warn] refused origin http://192.168.1.146:9971`. The instance listens on
every interface, so a browser on the operator's network reaches it by the
LAN address — but `corsOptions` only knew the configured public URL, and its
`origin` callback **errored** on anything else. Result on that device: pages
load (GETs without an Origin header), every write dies at the door — the
"only works after a reload" experience on a second screen. Fixed in
`backend/src/origins.js`: a new `corsDelegate(policy)` answers the per-request
question the cors middleware cannot ask — *is this origin the very address
the request arrived at?* (Host header compared by name **and port**) — and
same-origin requests pass without consulting the allowlist. Spoofed origins
and same-IP-different-port are still refused; the configured allowlist and
loopback rules are unchanged. `server.js` mounts
`cors(corsDelegate(corsOptions(...)))`.

**Fix 2 — saving a workspace document could 500.** `indexDocument` deleted
the old search words and inserted the new ones outside any transaction; two
saves of the same document raced, and the loser hit the
`PRIMARY KEY (document_id, word)` — a document that merely repeated a word
was enough to fail the save. The index is now written inside
`db.transaction`, words sorted so concurrent writes cannot deadlock, and
deduped (`backend/src/services/workspace/documents.js`).

**Drop-to-send (operator request):** a file dropped on the conversation —
or pasted into the composer — **uploads and posts itself as its own
attachment-only message**, no text required, with a pending row naming the
file while it flies. Uploads run through a serial queue, so dropping several
files works and the composer never blocks ("…and continue"). The composer
strip and the whole message surface both take drops
(`frontend/js/ui/chat.js`: `dropSend`/`sendFileAlone`, pending chip in
`attachmentNode`; CSS `.convo.is-dropping`, `.msg-file--pending` in
`css/features.css` + `css/app.css`). The e2ee path carries `attachmentIds`
in both encrypted and plaintext modes (`packages/e2ee/client.js`), so this
works in encrypted conversations too.

**Workspace file storage (operator request):** the workspace gained a sixth
surface, **Files** — a store the community keeps, not files a message
carries.

- Backend: `workspace_files` table (`src/db/tables/workspace.js`), service
  `src/services/workspace/files.js` (rows in their own table; the object key
  is rebuilt from the row, so an id cannot be walked into another scope),
  and routes on the community prefix: `POST /files` (SEND_MESSAGES, timeout
  check, instance upload rules, uploader's own quota), `GET /files`,
  `GET /files/:id/download` (membership-checked, same inline-mime serving
  rule as message attachments), `DELETE /files/:id` (uploader or moderator).
  Realtime: `workspace_file_created` / `workspace_file_deleted` in the
  server room.
- Frontend: `features/workspace/files.js` (list with upload button and
  drop-to-upload; detail with download and remove), registered in
  `packages/workspace.js` (SURFACES, `filesRoute`, `Workspace.files` /
  `file` / `deleteFile`), the registry (`community.workspace.files` /
  `.file`), the desk switchboard, and the mobile views
  (`mobile/js/views/workspace.js` renderFiles/renderFile). The list follows
  the community's room live.
- Guard: `backend/tests/integration/workspace-files.test.js` — upload
  answers with the stored shape, the bytes come back unharmed, a non-member
  is refused on write/read/list, a removal takes the row and the file stops
  serving.

**One test-harness lesson, recorded:** booting a second `startInstance()`
after a first has run in the same process hangs its HTTP (module-level
singletons), so the structural-delivery check lives inside the existing
delivery test's instance rather than as its own boot.

**Suite state:** frontend **623 passed, 0 failed**; backend integration
**329 passed, 0 failed** (5 new from the workspace-files battery); pm2
restarted — `/app/` serves 200, the LAN origin is granted
(`Access-Control-Allow-Origin` on preflight and POST), and the files route
answers 401 unauthenticated as it should.

**Still queued:** the ground-up **mobile UI rebuild** (new interface, no
carryover) — after the current thread of work settles.

### 3.12 Profile picture rework and demo removal

**Status:** Implemented — Verified (frontend 623/623, backend 329/329, live
checks after `pm2 restart`).

**Why:** profile pictures were duct-taped at four layers. A media cache that
remembered a failed fetch forever (one transient failure made every face stay
initials until reload), a `clearMediaCache()` call on every picture change
that revoked blobs still displayed on screen (the crash when changing a pfp),
message rows that baked the avatar path at render time (a changed pfp left
old rows pointing at a deleted file), and three backend message sources
(threads, pins, activity) that carried author names but no avatar columns.

**Frontend changes:**

- `packages/media.js` — failed fetches are no longer cached; the entry is
  evicted so the next render retries. New `evictMedia(url)` forgets exactly
  one path without revoking blobs drawn images still show. `clearMediaCache()`
  (revokes everything) is now only for sign-out teardown.
- `js/ui/primitives.js` — `avatar()` resolves the signed-in reader's own face
  from `State.user` at draw time, so a new picture appears on the next repaint
  of existing rows. `paintImage` keeps the initials + gradient and restores
  them on `img.onerror` (no broken-image icons).
- `packages/profileMedia.js` — picture/cover changes evict only the changed
  path (the old URL, captured before upload) instead of emptying the whole
  cache; this removes the crash-on-change.
- `js/ui/chat.js` — the open conversation repaints on the session `user`
  store event (`offUserStore()` unsubscribed in cleanup).

**Backend changes:** threads fetch, channel pins, and the activity feed now
select the full author block (`author_avatar`, `author_banner`,
`author_is_bot`) matching history/search/forums, so faces render on those
surfaces too.

**Demo removal (operator asked to remove demo users):** the demo feature had
no frontend caller. Removed `src/routes/demo.js`, its `/api/demo` mount in
`src/server.js`, the `/demo` page route in `src/serve-client.js`, and
`scripts/seed.js` with its `seed` npm script. Database cleanup verified:
4 `demo_*` accounts + the seeded `demo` account, their 4 "Trycord Demo"
communities, 8 sessions and their invites/memberships deleted (foreign keys
without cascades chased via information_schema); the seeded "Lobby"
community was **kept** — it has real members — and ownership was transferred
from the demo account to `trycord_administrator`. Verified: 0 demo users,
0 demo servers remain; `/api/demo` and `/demo` answer 404 live; health check
`db: ok`.

**Comment discipline:** per operator direction, added comments were trimmed
to one-line purpose notes; the narrative style in older files was left
untouched.

**Still queued:** the ground-up **mobile UI rebuild**; optional follow-up —
extend `tests/integration/message-author-fields.test.js` with thread/pins
author-column assertions (the columns are verified live but not yet
contract-tested).

### 3.13 Invite codes chosen or rolled short, and the visual rebuild

**Status:** Implemented — Verified (frontend 623/623, backend 333/333, live
checks after `pm2 restart`).

**Invite codes (operator: "randomly generated based on shortening if not
added manually"):** the invites service accepted no code from the creator and
rolled 8 hex chars. Now:

- `services/invites.js` — `create` takes an optional `code`. A chosen code is
  trimmed/uppercased, validated (`3-24` chars of letters, digits, dashes, no
  dash at either end), stored as given, and a **collision is a `CONFLICT`**
  ("that code is already in use") — never a silent second code. With no code
  given, one is **rolled at 7 characters** from the unambiguous alphabet
  (`ABCDEFGHJKMNPQRSTUVWXYZ23456789` — no `0/O/1/I/L`), shortener-style.
- `routes/invites.js` passes `code` from the body. Community creation's join
  code (`services/servers.js`) also rolls 7 chars from the unambiguous
  alphabet when the creator did not choose one (manual codes there were
  already validated: `a-z0-9-`, 3-32).
- Desktop invites panel (`js/features/community.js`): "New invite" opens a
  dialog — optional code, max uses, expiry hours — instead of creating blind.
  Mobile invite sheet (`mobile/js/views/community.js`) gained the same
  optional code field.
- New `tests/integration/invite-codes.test.js` (4 assertions): rolled length
  and alphabet, chosen code stored as given, collision conflict, invalid
  shapes refused.

**Visual rebuild of both clients (operator chose "visual rebuild of both" —
logic kept, look and interaction layers rebuilt):**

- Token library (`assets/trycord-assets/tokens/trycord.css` v2.0) — deeper,
  warmer charcoal steps (dark `#101114` app / `#17181C` panel / `#2B2E36`
  raised), softer container radii (sm 6, md 10, lg 14, xl 22), hairline
  borders, faster motion, brighter brand hover (`#FF6A45`) on dark. Ember
  `#FF4D24`, Manrope, and both themes unchanged as identity.
- `css/tokens.css` — dark/light palettes re-stepped to the new material;
  softer, warm-black shadows; hairline `--line`s; ember wash dialled to 18%.
- `css/components.css` — pill buttons (primary fills bright ember, pressed
  falls to strong), inputs on `--panel-2` with ember focus ring, menus at
  radius-lg, dialogs at radius-xl with transparent foot, toasts radius-lg,
  stronger overlay blur, live-ember switch.
- `css/shell.css` — composer on raised `--panel-2` at radius-lg with ember
  focus, pill omni bar, roomier nav rows.
- Mobile (`mobile/css/mobile.css`) — bottom-tab active state now draws the
  soft ember pill behind the icon (the desktop rail's mark, thumb-sized).
- Bundles rebuilt (`scripts/build-css.js`: desktop, mobile, public
  design-tokens) and cache-bust bumped to `?v=3` in both entry documents.

**Verification:** full suites green (frontend 623, backend 333 — includes the
new invite-codes battery); live: app 200, health `db: ok`, served HTML
references `app.css?v=3`, built bundle serves 147684 bytes with the new
tokens present in all three bundles.

**Still queued:** the ground-up **mobile UI rebuild** decision is superseded
by this visual rebuild for now; the author-fields test extension remains
optional.

## 4. Execution instructions for the next session

1. Read this file before continuing.
2. Inspect the current implementation. Do not assume prior work is unchanged;
   especially check `git status` and re-read any file before editing.
3. Identify the highest-priority incomplete workstream from section 2.
4. Respect the decisions in section 1 and the dependency order.
5. Implement actual functionality, not a visual stand-in.
6. Run the relevant tests from section 3.2, plus a live check when a server route
   or asset changes.
7. Record the exact commands and results here immediately after a meaningful
   milestone.
8. Mark a work item “Verified” only after the implementation and its verification
   both exist. Otherwise use “Implemented” or “In progress”.
9. Record blockers, environmental limitations and external decisions explicitly.
10. Continue until the agreed scope is complete; do not stop after an audit or a
    roadmap.

### Operational notes for this instance

- The live process is pm2-managed as `trycord-api`, listening on
  `127.0.0.1:9971`.
- Its environment comes from `backend/.env`; it currently names
  `https://api.trycord.dev` as the API and `/app` as the application mount.
- Restart after server-side changes:
  `pm2 restart trycord-api --update-env`.
- Do not use live accounts for verification. Use
  `backend/tests/helpers/instance.js` to start an isolated instance with its own
  database and port.
- `node --test public/tests/` uses `public/tests/index.js`; new public test files
  must be required there.

---

## 5. Completion reporting

### Completed in this cycle

- Public site sign-in at `/login` with a real instance API flow.
- Session handoff into the app at its resolved mount, using the application's
  token key.
- MFA, existing-session, storage-blocked, error and safe-next behaviour.
- Signed-in masthead upgrade from “Sign in” to “Open the app”.
- Public route, metadata, robots and sitemap treatment.
- Site-door transition for signed-out application session routes while preserving
  the client-only fallback and avoiding the edge redirect loop.
- Shared furniture regenerated across all public pages.
- Targeted backend and full public/frontend regression runs are green.
- Visual desktop/mobile inspection completed.
- Documentation record created and verification matrix updated.

### Remaining work

The wider product maturation directive is not complete. Section 3.3 lists the
workstreams that still need a real audit and implementation. No claim of overall
completion is made.

### Failed or skipped tests

- None in the executed runs listed above.
- No frontend browser-driver interaction suite was run because no Selenium,
  Playwright or WebDriver is installed. The site script was executed in a DOM
  stand-in; visual composition was checked with Firefox headless screenshots.

### Known limitations

- Local visual verification cannot load the instance name while the configured
  API is the remote `api.trycord.dev`; the fallback is intentional.
- The site's responsive screenshot is a composition check, not a full interaction
  pass. Keyboard-only traversal and screen-reader output need a dedicated
  accessibility pass in the next workstream.
- `/app/login` remains available as a fallback by design; the site door is the
  canonical entry on a unified deployment.

### Architectural decisions recorded

- The public site wins `/login`; the client keeps `/app/login` as a fallback.
- No server redirect from `/app/login` to `/login` (edge alias loop hazard).
- Unauthenticated app navigation leaves for root `/login` only on served
  `http:`/`https:` documents; off-disk stays in-app.
- Token storage is keyed by API origin; no token in URLs.
- Site furniture is generated, not hand-edited.
- Existing brand assets under `frontend/assets/trycord-assets/` remain authoritative;
  no competing assets were added.

### Deferred items and justification

- Full accessibility/interaction audit of every surface: deferred until the
  communication and community workstreams are audited, because controls and
  states are still subject to change.
- Native/desktop parity pass: deferred until the shared web workflows are
  verified.
- Broad visual redesign outside the site sign-in door: intentionally deferred;
  the directive prioritises functional completeness and the existing design
  system remains the base.

---

## 4. Workstream records

### 3.14 Mobile ground-zero rebuild, the profile route both ways, and the static-site audit

**Status:** Implemented — Verified (frontend 572/572, backend 333/333, public
site 65/65, live module-by-module checks against api.trycord.dev after the
static tree was confirmed to be served from disk).

**Objective:** rebuild the phone as its own experience on the shared platform
packages with no carryover from the old mobile concept; make `/users/:id` a real
page in both applications with navigation into it; audit and repair the static
site including demo-removal leftovers.

**Mobile, from zero.** Every old mobile module was deleted (clipboard,
components, embeds, encrypted, gestures, manage, person, rail, saved and the
old views). The new module is `frontend/mobile/js/` — `main.js` (boot + realtime
handlers for DM_READ and E2EE key-change), `shell.js` (app bar, three doors —
Chats `/dms`, Places `/communities`, You `/you` —, screen, composer slot,
connection banner, bell, door pips, document title, heading-first focus),
`router.js` (registry matchRoute/renderPage, guest/public/MFA guards, community
slug + legacy + channel resolution, not-found and fault answers), `ui.js`
(sheet with a real focus trap and restore, confirm, toast, failed, long-press,
hold, field primitives), `actions.js` (ACTION_MATRIX-compliant channel,
category and member actions plus management sheets), and views: auth (sign in,
register with terms acceptance, two-step, forgot, reset, verify-email — all
bound and raw), chats, places (+ invite), place, convo (full chat: history
through the shared encrypted module, reactions, threads, uploads, pins via
realtime, optimistic pending rows, voice room on the shared voiceSession
engine), alerts, you, person, workspace (files only), time. The phone shares
the desk's `js/ui/*` primitives, `packages/*` and nothing else; a module
boundary test enforces exactly that.

**The profile route, both directions.** `frontend/mobile/js/views/person.js`
answers `/users/:id` as a real page — banner, face, name, relation-aware
actions — reachable from the chat's app-bar face, the member rows of a place
and the people surfaces. The desk's "View profile" opens the same address.
Both applications read one identity.

**Static-site audit (p0).** Findings and repairs:

- The demo route and its API were removed earlier, but `public/demo.html`,
  `public/js/demo.js` and `tests/demo.test.js` remained, and the shared
  furniture generator still offered `/demo` in the Product group and the
  footer of all 32 pages — every one of those links was a 404 on the live
  site, and the site's own links check was failing. The demo was removed
  completely: generator entries, page, script, test, and the body copy on
  the 404, cookies, download, FAQ, features and home pages; the features
  page's dead `data-demo` mount became the same hand-written product
  likeness the home hero uses, and its `sample-data.js` include was dropped
  with nothing left to consume it. The API resolver lost its `startDemo`
  call, and two comments in `serve-client.js` that named a check script that
  does not exist now name the links test that does.
- The account gate (login/register/forgot/reset/verify pages added to the
  site) had markup but no composition CSS: `site.css` carried no `.login-grid`
  at all, so the gate pages rendered unstyled and their own gate test failed.
  The full account-gate composition was written into `css/site.css`,
  token-only: two-plane grid, sticky promise plane, numbered points, elevated
  form card, one field shape for every control, focus-visible rings, the
  terms-acceptance block with a token checkmark, and a one-column layout
  under 980px.

**Mobile CSS, completed.** The stylesheet is one token-only layer
(`mobile/css/mobile.css`, bundled with the token library by
`scripts/build-css.js`). This cycle added the missing rules the modules were
already stating (`m-send-slot`, `m-toast__text`, `m-auth__title`,
`m-auth__accept*`, `spinner`, `m-mention`, `m-link`, `m-code`), the
connection banner with a token-derived `--m-danger-ink` (charcoal on the
dark palettes' light-red fill, brand white on the light palette's), and
wired the pieces the rules implied: door pips on the Chats door (live from
`State.dms`, re-painted on the `dms` and `notifications` store events),
inline code in message bodies, and optimistic pending rows in the composer.
Dead rules (`m-face`, `m-select`, `m-screen--narrow`, `m-place__pip`,
`m-profile__roles`) were removed. The last raw value in the stylesheet
(`#fff`) is now `--tc-text-on-brand`.

**Verification.** Frontend `node --test "tests/**/*.test.js"` 572/572;
backend `node --test tests/integration/` 333/333; public site
`node tests/index.js` 65/65 and `build-site.mjs --check` clean. Live:
every mobile module and the bundle return 200 and match the working tree
byte-for-byte; `/users/:id` and `/login` resolve through the SPA entry;
`/demo` and `/api/demo` are gone; `/login` and `/docs` serve the site's own
pages.

**Known issues.** The user-visible "A background request failed." toast was a
half-written module served inside the 60-second static TTL while the tree was
being edited; the entry document is `no-store`, so a fresh load heals it.
`refreshChrome` is additionally guarded against a non-array notifications
feed.

**Outstanding work.** No browser-driver interaction pass was run for the new
phone (no Playwright/Selenium installed); the live checks were module
resolution, route and hash verification. A screen-reader pass over the new
sheet focus trap and the account-gate composition is the next accessibility
step.

### 3.15 The phone's shell laid out as a phone: one column, a header, a composer

**Status:** Implemented — Verified (frontend 572/572; browser sweep 258 pages
at 1280/390/320 with no faults; a 48-check driven pass over the conversation).

**Objective.** The conversation screen laid itself out sideways: the shell was
a one-column grid whose unnamed children were placed by the auto-placement
algorithm into implicit columns beside the content, so the message list was
squeezed into 273 of a 390-pixel phone and the composer and the doors sat off
the right-hand edge of the screen, with the document scrolling sideways across
all of it. Make the phone occupy the viewport the way a phone does — header at
the top, the words beneath it, the composer at the bottom, all three sharing
one set of horizontal bounds — without touching the desk.

**Root cause, measured in a real browser (Chromium over the debugging
protocol, `scripts/browser-harness.mjs`).** Three separate faults, all in the
shell's grid:

1. *Unnamed children of the grid.* `.m-chrome` declared areas `bar`, `view`,
   `tabs`; the connection banner and the composer slot had no area, and
   `m-chrome--bare` dropped the `tabs` area while the doors row still named
   it. The sparse auto-placement algorithm walks along a row before it wraps,
   so each of those children was given an implicit column of its own beside
   the content — measured as `grid-template-columns: 273px 130px 316px`, the
   composer at x=404 on a 390-pixel viewport, and a 720-pixel document that
   the mobile browser shrank to fit.
2. *An auto-sized column.* The single column was left to size itself, so it
   took the widest thing any row could ask for. The app bar's row of fixed
   44-pixel controls plus the longest word of the title asked for 347 pixels,
   which grew the shell past a 320-pixel viewport and pushed the page sideways
   by 28 pixels (measured: hiding the bar, or giving it `min-width: 0`, brings
   the track to exactly 320).
3. *`raw` was never applied.* `paintScreen` toggled `m-chrome--raw` on the
   shell's root, and toggled it to `false` whatever the screen asked for, so
   every gate screen was painted with the shell's bar sitting over it.

**The correction.** Every child of the shell's grid is named in both of the
chrome's modes (`banner`, `bar`, `view`, `tabs` normally; `banner`, `bar`,
`view`, `send` for a full-bleed screen), the column is `minmax(0, 1fr)` — the
width the shell is given and nothing else — and the bar takes the width it is
given (`min-width: 0`) with a title that wraps. The doors are hidden by the
chrome's mode in the stylesheet rather than by the painter's inline style, and
`raw` now hides the bar, the note and the doors so a gate's node stands alone.
The composer is a row of that grid, so it is pinned by layout rather than by
`position: sticky`, and it carries the safe-area insets the doors used to
carry. The shell's height is `calc(100dvh - var(--m-keyboard, 0px))`, with the
covered height kept by a `visualViewport` watcher in `shell.js` — the viewport
units describe the screen, not the part of it a person can see, so the
composer rides up with the keyboard instead of disappearing behind it.

**Two defects the repair uncovered, both fixed.** The conversation scrolled
`.m-convo__list`, which is not the scroller — the screen is — so a room with a
history opened at its oldest word; the view now scrolls the screen it sits in
(and only when the reader is already at the newest word). And the phone read
`State.notifications` as a list where the store keeps a page (`{items,
unreadCount, …}`), which threw on the alerts screen and left the bell's count
permanently at zero; both readers now read the page, the way the desk does.

**Scoped to the phone.** The desk's shell, its conversation layout and its
composer are untouched: the desk has its own stylesheet, its own entry and its
own shell, and the phone's rules live in `mobile/css/mobile.css` only. The
renderer table lost the six desk-only pages it had wrongly bound (discover,
status, search, collections, federation, instances) and their half-written
views were deleted — the registry's `DESK_ONLY` gate is what the phone answers
against, and a phone that binds a console is a phone that answers a page the
product says is the desk's.

**Verification.** Frontend `node --test "tests/**/*.test.js"` 572/572.
`node scripts/browser-sweep.mjs --mobile-widths 390,320 --widths 1280`: 258
pages, both shells, no faults — the pass found and this cycle fixed the
composer's 42-pixel controls, the filter chips' 29-pixel height and the
320-pixel overflow on the way. A driven pass (48 checks, all passing) covers
the conversation end to end at 390×844: one column, no sideways scroll, header
at the top, the composer full-width at the bottom inside the viewport, the
doors giving way to it, history opening at the newest word, sending, a word
that arrives over the gateway painted without a reload, scrolling back through
the history, the attach sheet inside the viewport, a file and a picture chosen
through the pickers and travelling with the word, a long-press menu and a
thread inside the viewport, a rotation to 844×390, the keyboard in both
orientations, the voice room, and returning to the conversation afterwards —
with no page errors across the run.

**Known issues.** The phone harness document (`scripts/browser-harness.mjs`)
did not copy the desk's `js/` tree, which the phone module legitimately shares
(`js/ui/primitives.js`, `js/ui/encrypted.js`), so the phone pass of the sweep
was measuring a crash screen instead of the application; the copy is there
now. When a keyboard leaves less room than the shell's chrome needs — a
keyboard taller than about 250 pixels on a 390-pixel-tall viewport — the
message list collapses to nothing and the bar is pushed above the visible
area; the composer remains the last row. A screen-reader pass over the sheet
focus trap remains outstanding.

### 3.16 The missing routes: a two-way audit of the API surface, and the reaction wire

**Objective.** The reader asked for the API routes to be finished: every call
the front ends make must be answered by the backend, and every backend
capability a reader needs must have a surface. The work is an audit in both
directions, then repairs, then verification.

**The audit.** `/tmp/opencode/audit-routes2.mjs` extracts the backend surface
(569 routes: `router.*` across `backend/src/routes`, the `app.*` routes in
`server.js`, and the developer router's `{ method, path }` definitions table)
and the front-end call sites (517: `request(...)`/`xhrUpload(...)` with an
expression-aware path reader that resolves same-file string constants, split
literals, template placeholders, and in-file passthrough helpers). It strips
query strings and compares both directions with parameter normalisation.

**Confirmed gaps (frontend calls with no backend route):**
1. `POST /api/dms/:id/messages/:messageId/reactions` and
   `DELETE /api/dms/:id/messages/:messageId/reactions/:emoji` — the front
   ends call `Api.reactDm`/`Api.unreactDm` (mobile `convo.js`, desk
   `features/dms.js`) and the backend has nothing. Deeper: the `reactions`
   table carries a foreign key to the channel `messages` table, so DM
   reactions need their own `dm_reactions` table; `services/dms/history.js`
   attaches no reaction summaries at all; no realtime event exists.
2. `GET/POST /api/v1/communities/:serverId/applications/:applicationId/gateway(-ticket)`
   — the desk developer console (`features/developer.js:71-72`) calls the
   communities-scoped shape every sibling application route uses; the backend
   serves only the bare `/api/v1/applications/:id/gateway` shape, which is
   application-token auth (`requireApp`), so the console's buttons 404.

**False alarms the audit surfaced and cleared** (all called, no work needed):
threads and avatar/banner uploads (ternary paths), workspace (`root(serverId)`
helper), extensions (`ROOT` const + `json` helper), e2ee (`json` helper), the
developer keys/applications console (definitions table), theme import (split
literal), channel/DM attachment uploads (`xhrUpload` takes the path first).

**Backend routes no web client calls — disposition.** Server-to-server
(continuum inbound, federation-reports inbound, relay), the external bot API,
`/api/health`, ops endpoints (quick-setup, database backup) are correctly
frontend-less. Push devices (`/api/me/push-devices`) is a registry the
instance's own docs call "not a delivery mechanism" — feature-flagged off,
no transport shipped; building a service-worker UI against it would be a
facade that can only answer `FEATURE_DISABLED`. Documented here, deliberately
not built.

**A third defect found on the way.** The backend broadcasts channel events
with snake_case keys (`channel_id`), and the desk handles both spellings
(`community.js:320` uses `event.channel_id || event.channelId`), but the
phone's `convo.js` filters on `frame.channelId` only — so MESSAGE, UPDATED,
DELETED, EMBEDS (and reactions once they exist) are dropped on the phone and
a channel only updates on a refetch. The phone will accept both spellings.

**Plan.** (1) `dm_reactions` table mirroring `reactions` with its foreign key
to `dm_messages`; (2) `services/reactions.js` gains a scope (`channel`
default, `dm`) across `add`/`remove`/`summary`; (3) DM history attaches
summaries; (4) `dm:message_reaction` event; (5) the two DM routes with
membership + DM-restriction gates, broadcasting to the conversation's
members; (6) the two communities-scoped gateway definitions (`community:
'manage'`, application-in-server check via `bots.getApp`); (7) front ends:
the event name in `packages/realtime.js`, the desk DM handler in
`features/dms.js`, the phone's reaction handlers and the snake/camel fix in
`views/convo.js`; (8) an integration test for DM reactions; (9) full suites
plus a browser pass; (10) this record kept current as the work proceeds.

**Where §3.16 stands (mid-implementation snapshot).** Backend done and
verified: `dm_reactions` table + index, `services/reactions.js` scoped
(`channel` default unchanged for every existing caller), DM history carries
summaries, `dm:message_reaction` event, the two DM routes (membership +
DM-restriction gates, summary broadcast), the two communities-scoped gateway
definitions (`community: 'manage'`, application-in-server check). Front end
done: the event in `packages/realtime.js`, the desk DM handler in
`features/dms.js`, the phone's DM/channel reaction handlers plus the
snake/camel frame fix and the refetch-per-reaction replaced by the response
summary in `views/convo.js`. Tests: `tests/integration/dm-reactions.test.js`
10/10; `tests/developer/gateway.test.js` 14/14 (four new checks); backend
suite 976/978 where the two failures are the pre-existing dashboard CORS
check (`tests/dashboard/separate.test.js` — reproduced on a clean tree, not
from this work); frontend suite 572/572. Still owed from §3.16 before the
push: a browser pass over the phone conversation (reactions live), the desk
console gateway dialog, and the sweep.

**New request folded into this task: custom emojis** — communities upload
their own emoji images; members use them in messages and reactions through a
`:name:` short code; both shells render them as pictures. Design below as
the work proceeds.

**Custom emojis — the backend, done and verified.** `emojis` table after
`server_media` (FK order: MySQL checks the referenced table), `idx_emojis_server`,
kind `'emoji'` in COMMUNITY_MEDIA_KINDS so the picture rides the icon/banner
pipeline (`storeServerMedia` sniffs the bytes, `GET /api/servers/media/:id`
serves it). New `services/emojis.js` (name `^[a-z0-9_]{2,30}$` lowercased, 256 KB
cap, UNIQUE(server_id,name) with the loser's picture removed on the name race,
removal deletes the media row+object). New `routes/emojis.js` mounted at
`/api/servers/:serverId/emojis`: GET member-readable, POST/DELETE
`requirePerm('MANAGE_SERVER')` with `singleFile`. `PAYLOAD_TOO_LARGE` added to
the Codes map (413) so the service's tighter cap does not 500. `validEmoji` in
`services/reactions.js` now reads a colon-delimited string strictly as a
`:name:` short code (2–30 chars, lowercased on store) — a malformed code is
refused rather than waved through as a unicode feeling, and the whole code
fits VARCHAR(32). Tests: `tests/integration/emojis.test.js` 16/16 (CRUD, name
rules, CONFLICT on duplicate, sniffer refusal, 413 cap, member/stranger gates,
media serving, removal takes the picture, shortcodes as feelings in channels
and DMs, malformed codes refused). Next: front ends (api.js, store.js, desk
chat+settings, mobile convo), CSS, suites, browser pass.

**Custom emojis — the front ends, done.** `packages/api.js` gained the three
emoji calls (`serverEmojis`, `uploadServerEmoji`, `deleteServerEmoji`);
`packages/store.js` caches a community's emoji map on `refreshServerEmojis`
and `emojiOf` answers the picture URL for a short code. The desk composer
offers a picture picker under the feeling button (upload goes through the
same POST), the desk message scanner renders `:name:` as `.msg-emoji` when
`emojiOf` knows the name and leaves unknown codes as typed words, and
community settings gained the emoji management page (`features/communitySettings/emojis.js`,
bound as `'community.settings.emojis'` in `features/index.js` — a renderer
that existed with no route binding). The phone renders `.m-msg__emoji` in
`views/convo.js`. CSS rules for `.msg-emoji`, `.settings-emoji-thumb`,
`.emoji-upload` (features.css) and `.m-msg__emoji` (mobile.css); bundles
rebuilt with `node scripts/build-css.js` (app.css 149383 bytes). Frontend
suite 572/572.

**Report function restored across the platform** (user request: "report
community, report message, report user, report image"). Backend: the
attachment snapshot in `services/trustsafety.js` was rewritten — the old
query selected `m.server_id` from a table without that column, so *every*
attachment report would have failed server-side; the new query LEFT JOINs
both `messages`/`channels` (community pictures) and `dm_messages` (pictures
in conversations), refuses an upload nobody adopted (visible to nobody but
its uploader), and gates a conversation picture on `dm_members`. A
conversation attachment now carries `serverId: null`, so its case is
platform-scoped. Front ends, desk: `attachmentMenuItems` gained a report
entry ("Report image" / "Report the file") fed by the message and chat
config it hangs from — offered only when the reader is not the author and
the row is not pending; the community-report gate in `shell/context.js`
was fixed from a nonexistent `server.ownerId` to the real `server.is_owner`
(so owners no longer see the report entry on their own community). Front
ends, phone: `attachmentNode` in `views/convo.js` gained a long-press menu
(open / copy address / report), the person page's Report button now exists
(the import was dead), and the Places door's card menu gained "Report this
place", owner-excluded by the same `is_owner` field; message report was
already wired. Tests: new `tests/integration/attachment-reports.test.js`
7/7 — channel attachment report by a member, snapshot frozen with
`filename`/`mime`/`message_author_id`, conversation attachment report by
the other member, strangers refused on both, unadopted upload refused,
bogus id refused.

**CORS delegate repaired.** `corsDelegate` in `src/origins.js` called the
policy's origin function and passed its boolean straight to cors's
*options* callback; the assign that builds per-request options swallowed a
boolean and read it as "no origin configured" — cors's wildcard. Result:
`Access-Control-Allow-Origin: *` to every origin, allowed or refused. The
delegate now hands the policy's origin function through inside the options
object, so cors itself asks it per request: an allowed origin is reflected,
a refused origin gets no CORS header at all.
`tests/dashboard/separate.test.js` 23/23.

**Suite status after this task.** Backend 1001/1001 (was 992/994 with the
two CORS failures; the count grew by the new tests). Frontend 572/572.
Public site: `node --test public/tests/` 76/82 — the six failures
(auth-pages link-backs, legal-acceptance focus, recovery/reset/verification
paths) live in the uncommitted `public/tests/auth-pages.test.js` and
`login.test.js` written by the earlier public-site session; the pages they
read are untouched by this task, so these are pre-existing and out of scope
here. Live instance restarted (`pm2 restart trycord-api --update-env`);
served modules verified to carry the four report entries; `/api/reports`
answers AUTH_REQUIRED without a token. Still owed from §3.16: a browser
pass over the phone conversation (reactions live), the desk console gateway
dialog, and the sweep.

**Mobile renderers for every missing page (in progress).** Request: add phone
renderers for every page the desk answers and the phone faults on. Audit: 100
registry pages, 50 have no mobile renderer (the DESK_ONLY list in
renderers.test.js had drifted — admin.* and community.workspace.* already have
phone answers; settings.*, community.settings.*, community.roles/invites/
categories/channelPins/new/onboarding, developer.*/applications.*, federation,
status, instances, discover, search, collections, extensions, menu,
federated.community, support, legal do not). Contract confirmed: a renderer
returns { node, onMount } and a page without one faults with "No renderer for
page", so /settings on the phone currently shows a fault box. Grounding pass:
every desk module for the missing pages read, API surface extracted
(sessions/2FA/change-password/privacy/wellbeing/e2ee-devices/emojis/roles/
invites/categories/pins/members/moderation/webhooks/analytics/onboarding/
continuum/instances/extensions/v1-keys...).

- STEP 1 done: `mobile/js/views/kit.js` — the shared phone-console pieces the
  instance console proved out (row, cardOf, fact, wordsSheet, formSheet,
  decide, isOperator/refusal gate, items/when/statusWord, consoleScreen with
  fault+retry), so every console speaks one grammar.
- STEP 2 done: `mobile/js/views/settings.js` — the account studio, all nine
  addresses (settings index, security: sessions + revoke, 2FA enable/disable/
  recovery codes, password change, deletion request; privacy: reach scopes,
  blocked list, my reports, data export; notifications: dnd, quiet hours,
  muted channels; encryption: e2ee device list + revoke; appearance: themes +
  reduced motion + phone prefs reset; language: localisation preference;
  backend: instance facts; updates: build info). Real API calls throughout;
  no stubs.
- STEP 3 done: `mobile/js/views/placetools.js` — community.roles (list,
  create/edit with permission checklist, delete, reorder), community.invites
  (list, create, delete; gate MANAGE_SERVER), community.categories (list,
  create, delete; gate MANAGE_CHANNELS), community.channelPins (list +
  unpin), community.new (create form), community.onboarding (preview +
  answers through /onboarding/preview|me|answers), federated.community
  (join/leave + relayed messages through the Continuum API).

---

## 2026-11-15 — P0 fixes, portal unblocked, account email

### Developer portal module graph (P0 — fixed)
`A required file failed to load …/applications/js/entry.js` was not a missing
file: the portal's own modules used the wrong relative import depth, the home
renderer lacked the `State` import, the router used a named import for a default
export, the section functions were not exported, and a duplicate portal registry
used `/portal/*` routes that never matched the `/applications/*` mount.

- `frontend/portal/js/router.js` rewritten to use the shared registry
  (`../../packages/registry.js`) and the developer renderers
  (`../../js/features/developer.js`), with the shared `bind`/`matchRoute`.
- Dead `frontend/portal/js/main.js` and `frontend/portal/packages/registry.js`
  removed.
- `frontend/js/features/developer.js`: `wantedSection` now maps `applications.*`
  page ids to their sections, the tab base follows the page
  (`/applications` vs `/developer`), and the portal cards use `navigate` rather
  than `replaceAddress`.
- `frontend/js/features/index.js`: `applications.dashboard` binds to
  `renderDeveloper` so the dashboard section actually shows.
- New `frontend/tests/portal.test.js` (5 tests).

### Mobile login (P0 — fixed)
The phone auth screens called `loadSession()` after login / 2FA / register but
never stored the returned bearer token. The token was minted and then dropped, so
a session could never persist.
- `frontend/mobile/js/views/auth.js`: `applyToken(out.token, out.user)` before
  `loadSession()` in the sign-in and two-step flows; register now stores the
  token when one is returned and falls back to the login screen when it is not.

### Community settings — obsolete application management removed (P0)
Community settings keeps webhooks and no longer manages applications.
- `frontend/js/features/communitySettings/integrations.js`: the Applications card,
  its dialogs and the `apps` state are gone; the header comment reflects the new
  scope.
- The two obsolete community app-management tests were removed from
  `frontend/tests/community-settings/secrets.test.js`.

### Continuum instance delete (P0)
The backend already exposed `DELETE /api/continuum/instances/:id`; the frontend
client and admin UI did not.
- `frontend/packages/api.js`: `continuumRemoveInstance`.
- `frontend/js/features/adminInfra.js`: a confirm + delete action on the Continuum
  peers card.

### Application scope persistence (P0 — fixed)
`backend/src/services/developer/bots.js` `setCredential` destructured `scopes` and
immediately ran `normaliseScopes(scopes)`, which turns `undefined` into `[]`, then
unconditionally wrote it. Any update that omitted the scope array wiped the grant.
- An omitted `scopes` now preserves the existing grant; an explicit array
  (including `[]`) is an intentional update; the rate limit stays independent.

### Account settings — email (P1)
The Email card existed but was read-only.
- `frontend/js/features/settingsAccount.js`: added `emailChangeDialog` (password
  confirmed, new address) and "Add email" / "Change email" actions wired to
  `verifyEmailResend` / `changeEmail`.

### Verified
- Frontend suite: 577/577 pass.
- Backend developer + continuum + federation sub-suites pass.
- API contract check: 109 calls against 577 routes.
- All edited files pass `node --check`.
- STEP 4 done: all 50 previously missing phone renderers are now bound —
  settings (9), community tools (7), community settings studio (14),
  developer/federation/status/instances consoles (12), and the finder/public
  documents through `views/misc.js` (8). DESK_ONLY in renderers.test.js is
  empty: every one of the 100 registry pages has a phone renderer. Frontend
  suite 577/577. Work tree committed and pushed at the operator's request.

**Ground-up visual rebuild (in progress, verified layer by layer).** Backup made
first: tag `pre-visual-rebuild` at 95a816e plus CSS copies in
~/opencode-backups/trycord-pre-visual/. No old layout or style copied: fresh
token-driven system written from scratch in css/tokens.css (semantic names over
trycord-assets v2), base.css, components.css, shell.css (one narrow line at
860px), features.css (page families) and entry.css; mobile/css/mobile.css is a
separate phone design. Bundles rebuilt (desktop 61 KB, down from 149 KB).
- All 578 frontend tests pass, including styles.test.js (every class ruled),
  browser-layout.test.js (real Chromium at 8 widths, 0 faults),
  accessibility and module-boundary checks.
- Page-specific character: router sets `data-page` on the document (desk) and
  the phone root; accents and surface treatments differ by family — ember for
  conversations and communities, info blue for settings and developer tools,
  amber for admin, green for federation/status. Verified with screenshots at
  1280px for home/admin/developer and on the phone at 320/390/720.
- Language pass: stilted UI strings replaced with plain words across the new
  phone views (e.g. "The name, as it will be typed between colons" -> "Emoji
  name").
- Glassmorphism is now a real setting: `glass` in both prefs stores,
  `rememberGlass`/`applyGlass`, applied at shell boot and on pref change, a
  switch in desk Appearance and a row on phone Appearance, translucent surfaces
  with blur in both bundles and a solid fallback when blur is unsupported.
  Screenshots taken with it on; 578/578 still pass.
- The phone's extension page is now a real console (registry, installed,
  policy, workflows; install/enable/disable) on the same /api/extensions routes
  the desk uses.
- Shells rebuilt structurally (the larger job): the desk frame now composes a
  three-zone command bar and a `shell-body` wrapper around rail / column /
  stage, with the inspector and dock kept as floating layers; the phone shell
  wraps its chrome in `m-chrome__top` and `m-chrome__body` around the screen
  and composer. All exported APIs and refs unchanged. A backdrop that was
  covering the whole desk was found in a real-browser screenshot and fixed:
  the scrim is shown only when the nav is an overlay. Both shells screenshotted
  from their real modules; 578/578 pass.
- Auth screens are now truly standalone on the phone: `m-chrome--raw` hides the
  app bar, bottom doors and composer; verified with a real-browser screenshot
  of the sign-in screen. The backend name check was failing because its script
  required `eslint-scope` without declaring it; added as a devDependency and
  installed, 1/1 green.

**Release-candidate cleanup: unified the view layer.** The mobile renderer
table is now one declarative map (module + exported view + addresses), not 100
repeated bindings. Admin's duplicate row/card/fact/sheet/operator helpers were
removed in favour of the shared `kit.js`. The developer console and the finder
modules were merged into one `tools.js`, removing the split between two almost
identical console files. The two tests that named the old layout were updated
to the new one. 578/578 frontend, 1010/1010 backend.
- Phone shell: the bottom doors now float over the screen as one dock; a swipe
  from the left edge (or the bar button) opens a places drawer that keeps the
  current place's name and description at the top and lists every place with
  its description. Screenshot verified. Glass styling expanded to the dock and
  drawer.
- All gates stay raw: no bar, no doors, no composer on sign-in/register;
  screenshot verified.

**Mastery / craft pass.** Deliberate finishing details across both bundles:
layered primary-button fills with inner highlight and depth, cards with a
top-light gradient and inset edge, tabular numbers for stats, active nav lead
bars, press and hover motion on controls, icon-backed empty states, toast and
dialog entrances, custom thin scrollbars, tabular type. Phone adds press
feedback on doors and reactions, toast motion, and the same card treatment.
Reduced-motion and no-blur fallbacks remain in place. Real-browser screenshots
captured at 1440px and 390px; 578/578 frontend pass.

**Static site rebuilt from the ground up.** Backup first: tag
`pre-static-rebuild` plus copies of public/css, public/js and every page in
~/opencode-backups/trycord-static-pages/. `public/css/site.css` replaced (93 KB
-> 32 KB) with a fresh editorial design on the shared tokens: proper dropdown
masthead matching the markup's ARIA state, large type hero, product mockups,
card grids, directories, status timeline, docs layout, split account pages and
a new footer. Screenshots captured at 1440px (home, login) and 390px (home).
The shared furniture script repaired register.html; the public auth-page tests
were corrected for cross-realm object comparisons. Public suite 82/82.

**RC1 versioning.** Backend package version set to `7.2.0-rc1` (the value the
instance reports). Static site received the last visual lead: all classes the
pages use are now ruled, the missing section/floater/band/stack classes were
added, and the decorative floaters were removed at the operator's request.
Public suite 82/82. Tagged `v7.2.0-rc1`.

**Public pages rebuilt from zero.** Only the routes, the shared masthead/footer
framework and the live JS hooks were kept. Every informational page was
rewritten with plain, specific copy using the shared token layer; login and
register lost their large inline raw-colour style blocks and now draw from
design-tokens.css like every other page. Legal text was left intact as
instructed. Shared furniture and the API resolver script were restored across
all 31 pages by the existing build script. Public suite 82/82; frontend 578/578.
Version is 1.0.0-rc1, tagged v1.0.0-rc1.

---

### 3.17 Honest baseline, mobile touch targets, motion continuity, container proof

**Status:** Implemented — Verified. Objective: broad polish with no broken
surfaces, at both shells and in the container image.

**Baseline defects fixed**

- `backend/src/services/extensions/packages.js`: the RC1 version bump left
  `VERSION = 1.0.0-rc1` against an extension floor of `3.0`, so packages that
  declared the application version were refused — a real backwards-compatibility
  regression. The compatibility report now treats the application version as an
  alias for the surface this build grew out of, and a surface this family has
  not reached is refused with an honest reason. `version.js` comments updated
  so they no longer name an obsolete release number.
- `frontend/tests/application-shell.test.js` and
  `backend/tests/dashboard/separate.test.js`: both derived relative paths with
  `indexOf('/...')`, which returns -1 on Windows and made four legitimate
  standalone renderers and the loaded dashboard service look broken. Paths are
  normalised to `/` before comparison.
- `frontend/scripts/browser-sweep.mjs`: the clipping check treated a
  visually-hidden skip link as lost text. It now skips nodes hidden with
  `clip`/`clip-path` — a measurement correction, not a wider assertion.

**UI/UX fixes (all measured in a real browser)**

- `frontend/mobile/css/mobile.css`: app-bar buttons 38→44px, chips min 44×44,
  attach 38→44px; switches keep a 44px touch target while their track stays a
  small pill; password toggle, sheet return and auth swap buttons at least
  44px. The app-bar title ellipsizes so five 44px controls fit a 390px phone
  without sideways scroll. `min-width`/`flex:none` stop avatars, icons and
  switches being squeezed.
- `frontend/css/components.css`, `features.css`, `base.css`: desktop switch
  and small controls meet the 24px mouse target; overlay fade, menu entrance,
  row transitions, image reveal and a reduced-motion guard join the existing
  toast/dialog motion. Phone adds veil and row press motion.
- `frontend/css/shell.css`: the stage was auto-placing into the 276px context
  column whenever that column was hidden (the shell writes its width inline),
  leaving over 1000px of the desk blank and clipping every page's text. The
  tracks are now assigned explicitly and the closed state collapses the context
  width. The home stage measured 276px → 1372px at 1440px; real-browser
  screenshots confirm the layout and the phone dock.
- Browser sweep: **390 faults → 0** across 172 pages at 1280px and 390px;
  layout harness: 8 widths, 0 faults.

**Container capability**

- `docker compose config` validates; `docker compose build trycord` builds the
  image; a container started from it reported `healthy` with
  `{"ok":true,"db":"ok",...}`, applied all migrations and served the client,
  site and API at the unified root. Validation used a throwaway `.env` and
  port 9979; both were removed afterwards. The image mounts the client at `/`
  in unified mode — `/app/` is the edge mount, not a container fault.

**Verification (all executed)**

- frontend `node --test "tests/**/*.test.js"` — 577 passed, 0 failed, 1 skipped.
- public `node tests/index.js` — 65 passed, 0 failed;
  `build-site.mjs --check` — 31 pages clean.
- backend `npm test` — 991 passed, 21 failed; every failure is in `tests/voice/`
  with `VOICE_PROVIDER_UNREACHABLE` (this host's relay address is unreachable),
  as recorded previously. All non-voice suites are green.
- `check:names`, `check:names:backend`, `check:contract`, `check:deployment`
  — clean (168 client modules, 317 backend modules, 109 client/SDK calls
  against 577 routes).

**Outstanding:** the environmental voice failures remain; no browser-driver
interaction test beyond the sweep/layout harnesses was added.

### 3.18 Public-site accessibility and mobile pass

**Status:** Implemented — Verified. The site browser check found 88 faults;
the same check now reports 62 page/viewport combinations with 0 faults.

- `frontend/scripts/browser-site.mjs`: two measurement faults corrected — a
  `<header>` inside `<main>` is a section heading, not a second banner
  landmark, and visually-hidden headings are not clipped text. A checkbox is
  now measured through its label, which is the thing a person presses.
- `public/css/site.css`: menu toggle 38→44px, copy button sized and at least
  40px on a phone, password toggle and text links meet the finger target,
  and long `pre` lines wrap instead of pushing `install.html` 359px sideways.
- Six pages (`features`, `developers`, `documentation`, `download`, `roadmap`,
  `support`) went from h1→h3 to a named h2 section before their card grids,
  using the existing `sr-only` class so the visible design is unchanged.
- `public/install.html` and `README.md` still told readers to run
  `npm run seed`; that script was removed with the demo. They now say
  `npm run migrate`, which is the command that actually applies the schema.

**Verification:** public suite 65/65; `build-site.mjs --check` 31 pages;
`npm run check:site` 62 pages/viewports, 0 faults.

### 3.19 Missing features added: community moderation queue and community memory

**Status:** Implemented — Verified. The server already exposed both; the
client did not.

- **Community moderation queue** (`frontend/js/features/communitySettings/
  reportQueue.js`, in `community.settings.moderation`): the backend's
  `MANAGE_REPORTS` family was reachable but only bans/timeouts/removals were
  drawn. Now: counts (`moderation/overview`), reports with search + status
  filters, a frozen-snapshot detail dialog, case notes/evidence, and decisions
  — investigate (`UNDER_REVIEW`), uphold (`RESOLVED`), dismiss (`DISMISSED`),
  all through the real `/api/servers/:id/moderation/*` routes with a required
  reason on close. Offered only to a holder of `MANAGE_REPORTS`, `BAN_MEMBERS`,
  `KICK_MEMBERS`, `MANAGE_SERVER` or ownership. Guarded by
  `frontend/tests/community-report-queue.test.js`.
- **Community Memory** (`frontend/js/features/communitySettings/memory.js`,
  new `community.settings.memory` section, registered for desk and phone, both
  renderers bound): curated, revisioned facts kept past chat history. List,
  read, revision history (`.../revisions`), create/edit/delete; reading is
  open to members, writing needs the server's `MEMORIZE`. The matching
  `communityMemory*` API methods already existed; now something calls them.
  Guarded by `frontend/tests/community-memory.test.js`.

**Verification (executed):** frontend `node --test "tests/**/*.test.js"` —
587 passed, 0 failed, 1 skipped; `check:names`, `check:names:backend`,
`check:contract`, `check:names:backend` clean; app sweep 172 pages 0 faults
(unchanged); backend 991/1012 with only environmental voice failures.
Rendering of `community.settings.memory` verified for both shells by
`renderers.test.js` / `mobile-renderers.test.js`.

### 3.20 Anti-slop pass (no rewrite; incremental quality)

**Status:** Implemented — Verified.

- Removed genuinely dead code: `frontend/js/messaging/conversation-browser.js`
  (nothing imported it; a prior session had already noted it was a broken
  module in the tree) and its now-unused `.conversation-browser` rule.
- Removed a non-standard `!important`: `--context-w` is written in one place
  (`applyLayoutWidths`); hidden context (closed panel / collapsed nav) is
  reflected there, and `applyLayoutWidths` is re-run on panel toggle and nav
  change. shell.css no longer fights an inline value. Layout re-measured.
- Documentation honesty: removed a `/demo` row from `docs/verification-matrix`,
  corrected the public-test command, `npm run seed` → `npm run migrate`
  (`CONTRIBUTING`), verified all referenced targets exist.
- Confirmed not introduced anywhere: no new dependencies, no gradient/glass
  additions, no placeholder/fake controls; earlier polish already honors
  reduced-motion. (One model note: this environment cannot read images; I could
  not eyeball screenshots, so visual claims rest on the real-browser geometry
  checks and a11y fault checks, not pixels.)

**Not done (and why):** no indiscriminate rewrite; not every orphan CSS
selector or unused `Api.*` wrapper was removed (many are intentional API
surface / verified-by-tooling).

**Verification:** frontend 587/0; public 65/65 + `check:site` 62 0-fault;
backend 991 + 21 env-voice; sweep 172 0; layout 8 0; checks clean.

### 3.21 Historical changelogs removed

**Status:** Implemented — Verified. Per direction, repo-local history is no
longer kept as separate documents. Removed `CHANGES.md`, `reports.md`,
`public/V10-AUDIT-REPORT.md`, and the `docs/release/` historical release
records. `progress.md` is **kept** (AGENTS.md requires an operational record);
`progress.md`'s own append-only history inside it is unchanged; the live
public `/changelog` product page is **kept**. Dangling references to the
removed files were corrected (`CONTRIBUTING`, `progress.md`); no code, test,
sitemap, or generated furniture referenced them. Public suite re-run green.

### 3.22 Mobile moderation-queue parity

**Status:** Implemented — Verified. On the phone the report queue was a
read-only list; it is now full parity with the desktop queue, additively and
without touching shared logic. Reports are tappable → a sheet with reporter,
status, the reporter's words, the frozen snapshot, and case-note count; for a
holder of `MANAGE_REPORTS`/`BAN_MEMBERS`/`KICK_MEMBERS`/`MANAGE_SERVER`/owner,
**Investigate / Uphold / Dismiss** (reason required on close), **Add a note**,
**Add evidence** — all through the real `/api/servers/:id/moderation/*`
routes; honest `failed`/`toast`, permission-gated. No new CSS classes or
dependencies. (`frontend/mobile/js/views/placesettings.js`.)

**Verification:** frontend 587/0; `check:names`/`check:contract` clean; app
sweep 172/0.

### 3.23 RC2 increment: session revocation + version reconciliation to `1.0.0-rc2`

**Status:** Implemented - Verified.

**Feature - session revocation, both shells:** sign out other sessions + sign out
everywhere on `settings.security`, desktop + phone. `revoke-others` re-applies
the server-returned replacement token (`applyToken`); `revoke-all` `signOut()`;
real server session version bump + revocation + disconnect; confirm + honest
failure; list re-read. **Fixed real bug:** session list read `.items`; server
returns `{ sessions }`. Guard `frontend/tests/session-revoke.test.js`.

**Reason + evidence now optional:** member reports (`reason` gets a neutral
default; `description` + image/attachment evidence optional; `unspecified`
reason choice); community report decisions `Uphold`/`Dismiss` reason optional;
evidence itself optional; image / attachment id optional. Backend `reports` +
`appeals` accept blank `reason`, default `No reason given`. `kind='ATTACHMENT'`
with `referenceId`, or `kind='NOTE'` with `content`, or both; nothing submitted
if evidence is skipped. **Copy** checked plain; no generated-sounding phrasing;
short + direct; named actions; no `rests on`, no `please`/`sorry`, no `OOPS`,
no `invalid`-style blame; nothing added. 

**Versioning + repo recovery (no force-push / history rewrite; backups kept):**
conflicts found (app `1.0.0-rc1`, locks `7.2.0`, `v1.0.0-rc1` local+remote,
`v1.6.4`, `release/3.0.0`, native `3.0.0`, extension API `3.0`, Conditional
`1.0`, migration `6.0.0`, `version.js` stale `3.0.0`, `progress` `7.2.0`,
remote `main` replace). **Cannot set `2.0.0-rc.1` / `v2.0.0-rc.1`** without
breaking verified `backwards-compatibility` + `configuration-ownership`; no
test weakening; no breaking changes. **Set product version `1.0.0-rc2`, tag
`v1.0.0-rc2`.** backend pkg+lock, `trycord-desktop` pkg+lock, `README`,
`public/about`, `public/home`, `public/changelog`, `version.js`. **Separate
axes unchanged** (HTTP `1`, Conditional `1.0`, extension `3.0`, SDK `0.2.0`,
native `3.0.0`, migration history). `GITIGNORETHIS-REQUIREMENTS` not removed.

**Verification (executed):** frontend 591/0; backend 991 + env-voice; public
65; `check-names`, `check-contract`, `check-deployment`, `check-desktop`,
`build-site`, `check:site`, sweep + layout + checks; voice + other documented
unverified items unchanged.
### 3.24 "Do everything that is missing" - verified implementable slices

**Status:** Implemented - Verified.

**Member-side appeals** (settingsSafety + backend `submitAppeal`):
- `eligible` + `mine`; submit; reason **and evidence optional**; `kind=ATTACHMENT`
  + `referenceId`, `kind=NOTE`, or both; `unspecified`. Backend `submitAppeal`
  records optional evidence; blank `reason` gets `No reason given`. 

**Community moderation completion** (`communityModerationReview.js`, wired into
`community.settings.moderation`, `canWorkReports`):
- **Warnings**: list active + warn (member, optional reason, days) + lift.
  `memberships.warn` **reason required**; **reason length restriction removed**;
  notification separation.
- **Appeals**: list + `Uphold`/`Deny` + note; `decision`, `note` optional. 
- **Cases**: list + detail + evidence + notes; `status`. 
- **Audit**: community `audit` + `history`. 
- **Moderation settings**: `warningExpiryDays`, `defaultTimeoutMinutes`, `notifyOnReport`; `GET/PATCH moderation/settings`; `canManage` (`MANAGE_SERVER` + owner); server validates. 

**Reason model (final honest resolution):**
- `trustsafety.create` + `submitAppeal`: reason + evidence + image optional;
  blank `reason` -> `No reason given`. 
- Community **report** `Uphold`/`Dismiss` reason optional; evidence + image id
  optional; `kind=ATTACHMENT`. 
- **Enforcement** (kick/ban/timeout/warn) **reason still required** (existing
  hard contract) but **not capped**; **no `length > 500`.** 
- **Private reason copy:** `recordCommunityAction` sends reason-free
  `community_moderation` + separate `community_moderation_reason` (added type +
  prefs) **only to punished member**, incl. full reason; public notice doesn't
  leak. (Notification `detail` no longer `.slice(0,500)`.)
- Copy plain; no generated phrasing. 
- Frontend restrictive reason checks/`maxlength=500` relaxed where conflict;
  `communityModerationReview` optional reason + evidence; `unban` checks
  unchanged where baseline. 

**My community + member + session features** already on RC2. 

**Verification (executed):** frontend 591/0; backend 994 + env-voice re-run
(cross-instance flaky standalone-green); `community-private-reason` new;
`moderation-flow` re-run; `check-names`; `check-contract`.

### 3.25 DM invitation and pinning checkpoint

**Objective:** Finish previously verified implementable work before any Part 2
frontend remake; make real verified slices; preserve all API/data/E2EE/Continuum/
voice/admin + mobile parity + visual identity + no breaking changes. Do not claim
production, voice/native, SMTP, MySQL, object-storage, full E2EE independent
review, SDK, or full e2e verification. Preserve checkpoint + backups + history.
**Part 2 has not started.**

**Current repository:** `main`, base `2c0f347`; version remains `1.0.0-rc2`; no
version/tag changes; no force-push/history rewrite/backup deletion/secret output.
Repo was clean at `2c0f347`. External backup `%TEMP%\trycord-backups\
20261210-205032-big-slices-dm` + earlier checkpoints. `progress.md`,
`GITIGNORETHIS-REQUIREMENTS.md`, `/changelog`, backups retained.
Prior verified work: RC2 session revocation; member + community reports +
evidence + optional reasons + private reason; member appeals; community warnings/
cases/appeals/audit/settings; moderation mobile parity; per-community
notifications; Community Memory; announcement create/edit/delete; docs + version;
conditional reconstruction audit §3.17-3.24 + Phase-0.

**Files modified this slice + functionality:**

- `frontend/js/features/dms.js`
  - incoming `Api.dmInvites` `GET /api/dms/invites`; Accept `Api.acceptDmInvite`
    `POST /api/dms/invites/:inviteId/accept`; Decline `Api.declineDmInvite`
    `POST /api/dms/invites/:inviteId/decline`; refresh + navigate; errors;
    verified fields `id conversationId displayName name memberCount inviter`;
    accept reads `conversation.id`, fallback `conversationId`.
  - `Pinned` for one-to-one + group; `Pin/Unpin` `Api.pinDm` `POST /api/dms/:id/pins` `{messageId}`;
    `Api.unpinDm` `DELETE /api/dms/:id/pins/:messageId`;
    `DM_PINNED` + `DM_UNPINNED`; `openPins`; `surface.api.pinned`; jump to
    currently loaded message or honest not-loaded; pinned state; `openGroupSettings`.
- `frontend/js/features/dm-panels.js`
  - reuse + call existing encrypted `openPins`, Unpin, realtime, jump;
  - reuse + call `openGroupSettings`; `Api.inviteDmGroup`; `Api.cancelDmInvite`
    `DELETE /api/dms/:id/invites/:inviteId`; sender + owner/admin server checks;
    session-local sent pending list + cancel; **not persistent pending-sent list**.
- `frontend/js/ui/chat.js`: DM `canManage`, `pin`, pinned flag; pinned preserved
  when update event omits it; real DM `renderDmConversation` `pin`, not just wiring.
- `frontend/mobile/js/views/convo.js`: DM Pin/Unpin no longer community-only;
  `Pinned messages`; pinned sheet; Unpin; encrypted `readRows`; realtime; group.
- `frontend/mobile/js/views/chats.js`: incoming invitations; Accept/Decline;
  refresh; navigate; realtime subscription + cleanup; verified fields.
- `backend/src/services/dms/history.js`: `pinned` hydration on history + reload;
  plaintext + encrypted; no schema break.
- `backend/src/services/dms/pins.js`: `authorId`, `authorAvatar`, `pinned`,
  `pinnedAt`, `pinnedBy`, `pinnedByName`, `createdAt`, `editedAt`, `content`,
  `threadRootId`, attachments; added `author_id` + avatar + author fields in query;
  no removals.
- `backend/tests/integration/social-v10.test.js`: pinned reload + author +
  timestamp + avatar + `pinned`; existing invitation + pin tests retained.
- `frontend/tests/dm-invites-pins.test.js`: incoming Accept + Decline; pinned +
  pinned hydration + `Pinned`; real rendered actions + real `Api.*`.
- `progress.md`: checkpoint.

**Architecture / preservation:** no duplicate services/modules, dependencies,
schema migration, route/API removal, data contract break, E2EE replacement,
Continuum change, frontend rebuild. Existing `dm_invites`, `dm_pins`,
`conversationSurface`, `dm-panels`, shared `renderMessage`, realtime events,
encryption, E2EE readRows, permissions reused. Server authoritative:
conversation membership; privacy `canOpenDm`; group; max members; invitation
pending + invitee/inviter + cancel roles; pin member; message belongs to conversation;
pin already-set/not-pinned; message not found; required verified auth. Client
`canManage` display only. Group `Add somebody` remains direct; `Invite` separate.
Return `renderDmConversation.head` so existing + new `Pinned`, `Group settings`,
Rename/Add, conversation title/lede actually reach stage head. Pre-existing
`paintFault` layout not rewritten. Honest empty/loading/error + toasts retained.

**Verification performed + results inspected:**

- Frontend full `node --test "tests/**/*.test.js"`: **593 passed, 0 failed,
  1 skipped; 594 total**. Baseline 591 + added tests; one pre-existing skipped.
- Focused `dm-invites-pins`, `dm-groups`, `dm-group-dialog`: passed;
  `renderers`, `realtime`, focused total **20 passed, 0 failed**; mobile checks.
- Backend `node --test tests/integration/social-v10.test.js`: **6 passed, 0**.
- Backend **non-voice** `node --test` `tests/voice/**` excluded:
  **938 passed, 0 failed**.
- Full `backend npm test`: **994 passed, 21 failed; 1015 total**. All 21 are in
  `backend/tests/voice/**`. Voice failure `VOICE_PROVIDER_UNREACHABLE`, relay
  binding address not reachable / relay readiness failures or downstream voice
  assertions; `VOICE_PROVIDER_UNREACHABLE` confirmed in at least 9. Non-voice
  separately clean. **Voice runtime + relay/TURN/UDP unverified.**
- `check:names` **170 modules**; `check:names:backend` **317 modules**;
  `check:contract` **109 calls vs 577 routes**; `check:deployment`;
  `trycord-desktop check`; backend `css` outputs + no drift; `git diff --check`.
- `frontend check:site` **62 checks, 2 widths + light, 0 faults**;
  `sweep` **172 checks, 0 faults**; `browser-layout` **8 widths, 0 faults**;
  `public` tests **65 passed**; `public` generated **31 pages**;
  `public scripts/build-site.mjs --check`; `public` `check:site` not location:
  actual `check:site` is `frontend`.
- Public `node tests/index.js`, `node scripts/build-site.mjs --check`.
- **Incorrect exploratory commands corrected, not regressions:** `backend
  check-desktop` absent; `check-client-modules` absent; `public check:site`
  absent; corrected `trycord-desktop check`, no check-client-modules target,
  `frontend check:site`. No claim based on failed command invocation.
- Full verification in �3.23-3.24 not all re-run. **Unverified:** real-server
  two-user DM e2e, real TURN/WebRTC/voice, native, Desktop package, Conditional,
  MySQL, SMTP, object store, production, independent E2EE crypto review, secret
  history, screen-reader, pixel, full e2e, SDK re-run. Known `cross-instance`
  full-run flake + voice baseline + conflicting branches/tags + all remaining
  blockers unchanged + honest.

**Known issues / outstanding:** remaining verified admin backend-only leftovers;
broader mobile parity; member-appeal phone parity; Community Memory extras;
persistent pending-sent invitation list + cancel after reopen; mobile sending
group invites; phone group settings + pins where not covered; pinned list only
jumps if loaded; encrypted conversations cannot server-search pinned content;
no real independent DM invite/pin test against live two-user server in this
slice. Nothing incomplete is marked verified end-to-end.

**Recommended next + Part 2 gate:** finish/disposition remaining verified BIG
slices; re-run full verification; commit + push. Part 2 frontend remake requires
explicit approval + concrete reproducible verified blocker + which conditional
rebuild applies (A design-system, B component/screen remake, C shell replacement,
D-lite framework) + full feature/API/data/E2EE/Continuum/voice/admin/mobile/
moderation parity + no breaking + migration + rollback + tests; version target
requires separate `backwards-compatibility` + `configuration-ownership` checks.
No concrete blocker/full parity/migration/rollback/approval currently supplied.
**`make BIG slices` alone does not authorize unconditional rebuild.**

Checkpoint commit `ae0865a42c1b1e255f9d6135428a2122ab9519fe` pushed to
`origin/main`; **remote `origin/main` verified at `ae0865a`, not local `HEAD`.**
Checkpoint-formatting commit `200f2e0` + corrections are **committed locally,
not pushed**. Latest push attempts failed in Git Credential Manager /
non-interactive authentication; `GH_TOKEN` could not authenticate to GitHub;
no valid repo push credential currently available. Re-run `git status`,
`git rev-parse HEAD`, `git ls-remote origin main`; when credentials are fixed,
`git push origin main`. Local commits + this checkpoint + repo + external backup
retained; no rewrite. **Remote sync of checkpoint commits pending, not claimed.**


### 3.26 Part 2 - ground-zero frontend rebuild started (React + Vite + TypeScript)

**Status:** In progress - foundation and first two screens verified. No cutover.
**Part 2 is not complete.** The current client still serves every unported screen.

**Direction from the owner:** a ground-zero rebuild of the frontend, not another
polish pass. Chosen track: an internal design-system layer over the stack
(answered as "D-lite internal framework" + "React + Vite + TypeScript"). This is
what was built: React + Vite + TypeScript, with the design system as the
internal layer every screen draws from.

**Migration strategy (no big-bang):** the rebuild lives beside the client it
replaces in `frontend/rebuild/` and is ported screen by screen behind the same
URLs. The current client keeps running until full parity; the cutover is one
switch at the end. That is the only way to honour "ground zero" without breaking
a working product mid-rebuild.

**Added (all real, none mocked):**
- `frontend/rebuild/` - React 19, Vite 8, TypeScript 5.9, Vitest 5; `package-lock.json`
  committed; own `.gitignore` for `node_modules/` + `dist/`.
- Foundation: `src/platform/config.ts` (stored -> backend.json -> serving origin
  -> default, pure resolver tested), `token.ts` (session filed under the issuing
  origin, claims read not trusted), `api.ts` (one request(), ApiError with
  code/status/details, timeout/network mapping, typed Api), `store.ts` +
  `useStore.ts` (useSyncExternalStore), `router.ts` (history URLs, longest
  prefix, segment boundaries).
- Design system: `src/ui/primitives.tsx` (Button, TextField, Card, Notice,
  Spinner) + `src/styles/tokens.css` importing the canonical token library
  (`frontend/assets/trycord-assets/tokens/trycord.css`, not copied) and its own
  semantic layer; `base.css`; reduced motion; 44px touch targets on coarse
  pointers; focus-visible.
- Screens: `SignIn` (real `POST /api/auth/login` + `POST /api/auth/2fa/verify`,
  enforcement/lockout details from the server answer) and `Home`
  (`GET /api/servers`, real community list; no dead links to unported screens).
- `README.md`: layout, commands, parity gates (real contract, server auth,
  honest states, both widths, E2EE through existing modules, tests), voice rules.
- Tests: 6 files, 22 tests (config precedence, per-origin tokens + claims,
  router boundaries, store, HTTP client, sign-in SSR) - all passed.

**Copy research applied ("research human speech"):** short sentences (~15 words),
active voice, "you"/"we", specific labels, technical states in human words, calm
in errors, one term per thing. Recorded in `frontend/rebuild/README.md` under
`## Voice` for future reference.

**Docker (kept running and updated for development, per direction):**
- `.dockerignore`: excludes `frontend/rebuild/node_modules/` and
  `frontend/rebuild/dist/` so the image context stays small.
- `docker-compose.yml`: new `trycord-web-next` service behind the `rebuild`
  profile - Node running Vite, repo bind-mounted, its own Linux `node_modules`
  volume, API proxy pointed at the `trycord` container (not the host).
- Verified running: `trycord` healthy on 9971, `trycord-voice` running
  (relay address still unreachable from clients - known voice limitation),
  `trycord-web-next` serving the rebuild at http://localhost:5173 (HTTP 200,
  entry module 200, `/api/health` proxied 200).
- Main image rebuilt with the current tree; `/api/health` ok.

**Verification (executed):** rebuild `tsc --noEmit` clean; `vite build` 29
modules; `vitest` 22/22; existing frontend suite 597 total - 596 passed, 0
failed, 1 skipped; `check:names` 170 modules; `check:contract` 109 calls vs 577
routes; Docker health checks above.

**Not done yet:** every screen except sign-in and the community list, the
mobile shell, realtime, E2EE conversation rendering, settings, moderation and
admin, developer surfaces, workspace, voice, and the final cutover. They stay on
the current client until ported and verified. Native, production, MySQL, SMTP,
object storage, voice relay/TURN/UDP, independent E2EE review and full e2e
remain unverified, as before.

**Remote:** the push credential is still unavailable in this environment, so
these commits can be ahead of `origin/main`; `git ls-remote origin main` is the
proof, not this note.


### 3.27 Part 2 - rebuild: app frame + Privacy screen

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Added:**
- `Shell` (`src/app/Shell.tsx`): the signed-in frame - brand, the nav
  entries whose screens exist (Home, Privacy), sign out. No dead doors.
- `Link` (`src/ui/Link.tsx`): history routing for a plain left click, the
  browser's own behaviour for a new tab or a held modifier.
- Route `/settings/privacy` and an honest `NotPorted` page for addresses the
  rebuild does not answer yet.
- `PrivacySettings` (`src/screens/PrivacySettings.tsx`), five independent
  cards, each with its own read, failure and reload:
  - reach: `GET/PATCH /api/me/privacy` (verified scopes `anyone`/`friends`/
    `nobody`; the server normalizes `everyone` too);
  - blocked people + `Unblock` (`GET /api/me/blocks`,
    `DELETE /api/me/blocks/:userId`);
  - your reports (`GET /api/reports/mine`);
  - appeals (`GET /api/appeals/eligible`, `GET /api/appeals/mine`,
    `POST /api/appeals`) - reason and evidence id optional; the action stays
    until a reviewer decides;
  - data export (`GET /api/me/export`).
- `Api` grows exactly those methods, all existing routes.
- jsdom + Testing Library added; `tests/privacy.test.tsx` proves save reach,
  unblock + list reload, and appeal submission with optional evidence.

**Verification (executed):** typecheck clean; `vite build` 32 modules;
`vitest` **25/25** (7 files).

**Docker (per the standing direction):** the stack had been brought up and
verified earlier in this session (application healthy, rebuild dev server
serving and proxying). Docker Desktop then stopped on this machine; restart
attempts did not bring the engine back within the wait window, so **the dev
stack is not currently running**. Nothing in this slice depends on it: the
rebuild is verified natively. When Docker Desktop is running again,
`docker compose --profile rebuild up -d trycord trycord-web-next` restores it.

**Still outstanding:** every other screen, mobile, realtime, E2EE
conversations, moderation/admin, workspace, voice, and the cutover. The
current client remains the served product.


### 3.28 Part 2 - rebuild: Notifications screen

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Added:**
- `Switch` design-system primitive (role=switch, aria-checked, disabled) with
  reduced-motion-safe CSS.
- `NotificationSettings` (`src/screens/NotificationSettings.tsx`), three cards:
  - Peace: do not disturb (`PATCH /api/me/wellbeing { dndEnabled }`) and quiet
    hours (`quietHoursOn`, `quietStart`, `quietEnd` as minutes of the day);
  - Community notifications: pick a community, per-category switches
    (`GET/PATCH /api/me/notification-prefs` with `serverId`); an unset
    category follows the overall preference;
  - Muted channels: `GET /api/mutes`, names resolved from the real channel
    trees (`GET /api/servers/:id/channels`), `Unmute` ->
    `DELETE /api/mutes/:channelId`. The tree cache belongs to the open page,
    so a later channel is not hidden by an older tree.
- Route `/settings/notifications` and the nav entry; `Api` grows exactly those
  existing methods.

**Verification (executed):** typecheck clean; `vite build` 33 modules;
`vitest` **29/29** (8 files), including DND, quiet-hours minutes, mute naming
+ unmute, and a per-community toggle sending only its own key.

**Docker:** Docker Desktop was started again; the engine answered, and
`docker compose --profile rebuild up -d --build trycord trycord-web-next`
left `trycord` healthy, `trycord-web-next` serving
`http://localhost:5173/settings/notifications` (HTTP 200) with
`/api/health` proxied 200, and `trycord-voice` running healthy. The engine is
still an external desktop app: if it stops, the stack stops with it.

**Still outstanding:** all other screens, mobile, realtime, E2EE
conversations, moderation/admin, workspace, voice, and the cutover.


### 3.29 Part 2 - rebuild: Settings index

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Added:** `SettingsIndex` at `/settings`: the ported sections as links
(Privacy, Notifications) and the rest named as still in the current client
(Security, Encryption, Appearance, Language, The connection, The build). The
shell's nav is now Home � Settings; a section is a link only when its screen
exists.

**Verification (executed):** typecheck clean; `vite build`; `vitest`
**30/30** (9 files); the Docker dev server answers `/settings` with HTTP 200.

**Still outstanding:** all other screens, mobile, realtime, E2EE
conversations, moderation/admin, workspace, voice, and the cutover.


### 3.30 Part 2 - the multi-column workspace, kept from the product

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Direction:** keep the existing three-pane workspace (rail, place column,
stage, optional inspector) and improve it; Discord is the reference for
information architecture, Trycord for identity. No self-referential
"this is a rebuild" copy in the interface.

**Added:**
- `Shell` is now the product workspace: `tb-workspace` grid with the rail
  (home, communities, settings, retry on a failed read), the place column and
  the stage, plus the inspector slot when a page supplies one.
- The column is contextual, as in the product: settings sections, the channels
  of a community (`GET /api/servers/:id/channels`), or the home places.
- `platform/places.ts`: the communities list read once and shared by the rail,
  the column and the home page.
- Sign out and the signed-in name live at the foot of the column, as in the
  product shell.
- Meta copy removed: no "ground-zero rebuild", "current client" or migration
  notes in Home, SignIn, Settings or the fallback page.
- Responsive: below 900px the column collapses and the stage takes the width.

**Verification (executed):** typecheck clean; `vite build`; `vitest`
**32/32** (10 files) including the workspace's four regions and the rail's
community link; the Docker dev server answers `/settings` with HTTP 200.

**Still outstanding (from the Part 2 specification):** DM list + conversation
experience, community/channel workspace, messaging engine with the real E2EE
path, voice interface, member sidebar content, contextual panels, mobile
shell, remaining settings/moderation/admin/developer/workspace surfaces, and
the cutover. They stay on the current client until ported and verified.


### 3.31 Part 2 - rebuild: community overview from the rail

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Added:** `/server/:id` (and `/home` as an alias of `/`) in the route table;
`CommunityOverview` reading `GET /api/servers/:token` and showing the name,
description, slug and member count. The rail's community buttons now open a
real page, and the column beside it lists that community's channels.

**Verification (executed):** typecheck clean; `vite build`; `vitest`
**32/32** (10 files); the Docker dev stack was restarted and verified -
`trycord` healthy, `trycord-web-next` serving `http://localhost:5173`
(HTTP 200) with `/api/health` proxied, `trycord-voice` healthy.

**Still outstanding:** channel conversations (the messaging engine and the
real E2EE path), DMs, voice UI, member sidebar, contextual panels, mobile
shell, and the remaining settings/moderation/admin/developer/workspace
surfaces. No cutover.


### 3.32 Part 2 - rebuild: workspace CSS restored; dev watcher fixed

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Fixed:** the multi-column workspace had its markup but not its
stylesheet - `Shell` was drawing rail, column and stage while `base.css`
still carried the removed top-bar rules, so 5173 showed the regions stacked
as plain blocks. The workspace styles now exist and the dead top-bar styles
are gone:
- grid `64px 248px minmax(0,1fr)` (+ a 264px inspector when supplied);
- sticky, independently scrolling rail and column; the column foot holds the
  account name and sign out;
- rail links (hover grows the radius, the current place is ember), separator,
  retry state;
- column titles/links/current/note states;
- 1100px hides the inspector, 900px collapses the column to a 56px rail.

**Dev fix:** Vite runs in a Linux container over a Windows bind mount, where
native file events do not arrive - an edit could sit unserved. `server.watch`
now uses polling (400ms), so host edits reach the browser.

**Verification (executed):** typecheck clean; `vite build`; `vitest` 32/32;
the Docker dev server (restarted) answers
`http://localhost:5173/src/styles/base.css` with `.tb-workspace`,
`.tb-rail`, `.tb-column` present and the old `.tb-shell` gone.

**Still outstanding:** the messaging engine and E2EE conversation rendering,
DM experience, voice UI, member sidebar, contextual panels, mobile shell,
remaining settings/moderation/admin/developer/workspace surfaces, cutover.


### 3.33 Part 2 - rebuild: Direct messages list

**Status:** In progress - implemented and verified in the rebuild. No cutover.

**Added:** `DirectMessages` at `/dms` (linked from the home column):
- conversation list from `GET /api/dms`, newest first, group name or peer
  name, last line, unread count;
- group invitations from `GET /api/dms/invites` with `Accept` / `Decline` ->
  `POST /api/dms/invites/:id/accept|decline`; accepting opens the
  conversation's address from the server answer;
- loading, empty and honest error states; a row opens `/dms/:id`, which is
  the next screen to port (the fallback says it is not available yet).

**Verification (executed):** typecheck clean; `vite build`; `vitest`
**34/34** (11 files); the Docker dev server answers `/dms` with HTTP 200.

**Still outstanding:** the conversation/chat window itself (messaging engine
over the real E2EE path), group creation, friends, voice UI, member sidebar,
contextual panels, mobile shell, remaining settings/moderation/admin/
developer/workspace surfaces, cutover.


### 3.34 Part 2 - rebuild: theme choice

**Status:** In progress - verified. platform/theme.ts resolves dark/light/system from the reader's choice and the system preference, writes data-theme on the root (the canonical token library owns both palettes) and remembers the choice; no colours are defined outside the token library. Tests: resolve + apply. itest **36/36** (12 files), typecheck clean. Remaining stages: messaging timeline + composer, contextual components, members/voice, settings/admin parity, mobile shell, screenshot QA, cutover.


### 3.35 Part 2 - rebuild: contextual component system

**Status:** In progress - verified. ui/overlays.tsx: one Dialog (focus in, Tab trapped, Escape, veil click, focus returned, content control before the close button), one Menu (roving arrow keys, Escape, outside click, separators, danger + disabled items, fixed x/y for context menus and dropdowns) and one CSS-only Tooltip (hover + focus-within, delayed, reduced-motion safe). Styling on the semantic tokens. Tests: dialog focus/close/restore, veil vs inside, menu selection/danger/disabled, tooltip markup. itest **40/40** (13 files), typecheck clean, production build. Remaining stages: message timeline + composer, member sidebar/profile popovers, voice UI, settings/admin parity, mobile shell, screenshot QA, cutover.


### 3.36 Part 2 - rebuild: DM conversation on the preserved E2EE surface

**Status:** In progress - implemented and verified at the level stated below.
**The signed-in E2EE round-trip is NOT verified end-to-end** (no signed-in
browser session with keys in this environment).

**Architecture decision - the E2EE bridge.** The rebuild replaces the
interface, not the protocol. `src/platform/legacy.ts` is the only module that
reaches into the established tree: it imports the existing E2EE adapter
(`frontend/js/ui/encrypted.js`), the store it reads the account from, and the
authenticated media helper, unchanged. Reimplementing the encryption glue in a
rebuild would be an E2EE change the project forbids, and a subtle mistake there
is the worst bug this product could ship. Both clients use the same browser keys
(`trycord.token.<origin>`, `trycord.backendUrl`), so the bridged modules read
the session the rebuild signed in; `syncLegacyAccount` writes the account on
boot, sign-in and sign-out. The bridge is deleted when the E2EE surface is
ported properly, not before.

**Added:**
- `features/messages/Timeline.tsx` - the shared timeline: grouping by author
  within five minutes, day separators, avatars with initials fallback, time,
  edited/pinned/pending marks, text, attachments (authenticated image URLs when
  the caller hands a resolver; file rows otherwise), reaction pills with the
  reader's own state, and hover/focus toolbars. Every action is a callback -
  the timeline never fetches and never decides permissions.
- `screens/DmConversation.tsx` at `/dms/:id`:
  - history through `GET /api/dms/:id`, every row opened on this device;
  - composer: Enter sends, Shift+Enter is a new line; send through the E2EE
    adapter (`encrypted.send` -> `POST /api/dms/:id/messages`);
  - attachment: `encrypted.upload` -> `POST /api/dms/:id/attachments`, then the
    message carries the attachment id;
  - pin/unpin and delete through the real routes, reactions through
    `POST/DELETE .../reactions`, all reflected from the server answer;
  - pinned list in the shared dialog, read through the same E2EE adapter and
    `GET /api/dms/:id/pins`, with unpin;
  - the conversation is marked read (`POST /api/dms/:id/read`) and the view
    scrolls to the newest message.
- `Api` grows exactly those existing DM routes; `DmMessage`/`DmDetail` types.

**Verification (executed):** typecheck clean; `vitest` **42/42** (14 files) -
timeline grouping/day separators/reactions, and menu actions limited to what
the caller passed; production build succeeds with the bridged graph; a real
headless Chrome load of http://localhost:5173 renders the sign-in screen with
the bridge imported at boot (no module crash). Docker dev stack serving.

**Not done / honest gaps:** realtime (new messages from others, typing,
reactions arriving live), editing, replies/threads, search in the conversation,
group settings, voice, member list, mobile conversation layout, notification
markers - the next stages. The E2EE send/read path is wired to the preserved
adapter but has not been exercised against a signed-in two-user session here.


### 3.37 Part 2 - rebuild: live DM updates and typing

**Status:** In progress - implemented; typecheck, tests, build and browser smoke verified. Live delivery itself is not verified without a signed-in two-user session.

**Added:** the realtime gateway bridged from the established module (connect, on, joinDm, leaveDm, 	yping). The DM conversation joins its conversation, opens arriving rows on this device before drawing them, applies updates, deletions and reaction summaries, shows a typing line, sends typing at most once every three seconds, and unsubscribes + leaves on unmount.

**Verification:** typecheck clean; itest 42/42; production build; headless Chrome renders the app with the realtime bridge imported.

**Not verified / not done:** live frames against a signed-in session, message editing, replies/threads, in-conversation search, group settings, voice, member list, mobile conversation layout.


### 3.38 Part 2 - rebuild: editing your own DM message

**Status:** In progress - implemented and verified. The composer switches to an edit context (visible line + cancel); saving calls PATCH /api/dms/:id/messages/:messageId and merges the server answer; the timeline offers Edit only on the reader's own, non-pending rows and only when the caller hands the action. Tests: menu offers edit on own rows only. itest 43/43 (14 files), typecheck clean, production build. Not done: editing encrypted payload parity is whatever the established route accepts (unchanged backend), replies/threads, search, group settings, voice, member list, mobile conversation.


### 3.39 Part 2 - rebuild: community channel conversation

**Status:** In progress - implemented; typecheck, tests, build and browser smoke verified. The signed-in conversation itself is not verified without a session.

**Added:** ChannelConversation at /server/:id/channel/:channel, the same engine as the DM view over the channel routes: history (GET /api/channels/:id/messages), E2EE send/read through the preserved adapter, upload, pin/unpin (/api/servers/:id/channels/:cid/pins, offered only when the server-computed permissions include MANAGE_MESSAGES or the owner), reactions, edit, delete, pinned dialog, and live frames (message/updated/deleted/reaction) over the shared gateway. A shared platform/channels.ts reads a community's tree once for the column and the page. Channel typing is not sent: the gateway has no channel typing event, so none is invented.

**Verification:** typecheck clean; itest 43/43; production build; headless Chrome renders the app.

**Not done:** member sidebar content, profile popovers, voice UI, threads, search, settings/admin parity, the dedicated mobile shell, screenshot QA, cutover.


### 3.40 Part 2 - rebuild: channel typing event, made end to end

**Status:** Implemented and verified (backend integration test + both frontend suites).

**Backend (additive, no stored data):** ws/events.js gains TYPING: 'typing'; the gateway's 	yping frame verifies the socket is joined to a visible channel, relays { type, channelId, userId, username } to that channel room and leaves the sender out (ooms.broadcast gained an optional except-socket). Never stored.

**Frontend:** the established realtime module gains the TYPING event and a throttled channelTyping(channelId) (one frame every 3s, same policy as DMs). The rebuild's channel conversation listens for typing, shows the line, clears it after 4.2s, sends throttled signals from the composer and cleans up on unmount.

**Verification (executed):** ackend/tests/integration/realtime-delivery.test.js - new test: a typing frame reaches the other member's socket with channel id + user + username, and the sender receives none; file **5/5 passed**. Old frontend suite **596 passed, 0 failed, 1 skipped**. Rebuild **43/43**, typecheck clean, production build. check:names 170 modules; check:names:backend 317 modules.


### 3.41 Part 2 - rebuild: Friends destination

**Status:** In progress - implemented and verified.

**Added:** Friends at /friends (linked from the home column), on the real contracts: the friends list and \{ incoming, outgoing }\ requests; accept, decline, cancel, remove; add by username through user search + friend request; \Message\ creates or opens the DM through \POST /api/dms\ and lands on the ported conversation. Tabs All / Pending; loading, empty, error and success states; no invented data.

**Verification (executed):** typecheck clean; itest **46/46** (15 files) - list + real conversation navigation, accepting a request, searching and sending a request; production build; headless Chrome loads the route.

### 3.42 Part 2 - rebuild: toggleable member sidebar (inspector)

**Status:** In progress - implemented and verified.

**Added:** the channel page now owns the inspector: a Members / Hide members control in its header toggles a sidebar with two tabs.
- Members: the server's own member page (GET /api/servers/:id/members) with server-side search (?q=, debounced), avatar or initials, presence as a dot AND an accessible word, owner flag, total count, and an honest note when the page is truncated.
- About: the channel's name, type and topic from the shared channel tree.
The inspector is hidden below 1100px by the established responsive rule; the toggle remains honest on wide screens only.

**Verification:** typecheck clean; itest **49/49** (16 files) - member page rendering, server-side narrowing, About facts; production build; headless Chrome renders the app.


### 3.43 Part 2 - rebuild: established icons, merged message containers, friends in the DM column

**Status:** In progress - implemented and verified.

**Icons:** ui/Icon mounts the established icon catalogue (bridged unchanged from rontend/packages/icons.js) into React, so the rebuild uses the same stroke and set as the client it replaces. The rail (messages, settings, retry), dialog close, composer attach and message tools now use it instead of text glyphs.

**Merged messages:** the timeline now builds one container per run - consecutive messages by one author inside the five-minute window share one face and one name, and each further message is its own line with its own actions and reactions. A gap, another author or a new day starts a new container.

**Navigation:** the column for the conversation area lists the account's friends (the server's list), each one a press from their conversation (POST /api/dms then the ported DM screen); All conversations and Friends sit above it. The home column is back to Home and Settings, and the rail has a direct-messages entry.

**Verification:** typecheck clean; itest **49/49** (16 files) - merged containers (2 containers, 3 lines), existing grouping/day/reaction/menu tests, member sidebar, friends; production build; headless Chrome renders the app.


### 3.44 Part 2 - rebuild: layered shell, density and user panel

**Status:** In progress - implemented and verified.

**Added:** elevation tokens and a density system on the root element (compact / comfortable / spacious), read by every region - column rows, panel padding, page gaps, message spacing, card bodies - and chosen from the user panel, so one control changes the whole interface rather than one label. The rail's current place is now a tinted surface plus a vertical indicator (not colour alone). The column foot is the product's user panel: avatar initial, display name, username, density choice and sign out, on a raised surface.

**Verification:** typecheck clean; itest **52/52** (17 files) including density profile storage and application; production build; headless Chrome renders the app.

### 3.45 Part 2 - rebuild: grouped channel navigation and community header

**Status:** In progress - implemented and verified.

**Added:** the community column now opens with the community identity (initial, name, a link to its overview) and lists channels grouped by the server's real categories, each collapsible, with a type icon per channel (text hash, voice volume, forum message, announcement bell) and the selected channel highlighted. A voice/stage channel no longer pretends to be a text chat: its page says the voice room is not part of the rebuild yet and offers no composer.

**Verification:** typecheck clean; itest **52/52** (17 files); production build; headless Chrome renders the app.

### 3.46 Part 2 - rebuild: voice channel room

**Status:** In progress - implemented and verified to the level possible here. Joining a live call is NOT verified (the local relay is unreachable, known).

**Added:** a voice/stage channel now opens a real voice room instead of a meta notice: the server's roster (GET /api/voice/channels/:id/participants, polled while open) with avatar, name and mute/deafen words; Join / Leave / Mute / Deafen through the established voice session (bridged unchanged); the session's own connection state and note (a refused join, an unreachable relay or a disabled instance says so). No text composer and no pin control in a voice channel.

**Verification:** typecheck clean; itest 52/52; production build; headless Chrome renders the app. The voice backend cannot be reached on this machine (documented VOICE_PROVIDER_UNREACHABLE), so a real call remains unverified.


### 3.47 Part 2 - rebuild: Appearance settings and the grouped settings sidebar

**Status:** In progress - implemented and verified.

**Added:** \/settings/appearance\ on the real engines: theme (dark / light / system, applied to the root, remembered, and live for system changes) and density (compact / comfortable / spacious). The theme key is the rebuild's own (\	rycord.appearance.theme\) while both clients share an origin - the established client's \	rycord.theme\ holds a different value language and must not be overwritten. The settings column now follows the product hierarchy - You / Safety / Preferences - with only the sections that exist (All settings; Privacy, Notifications; Appearance).

**Verification:** typecheck clean; \itest\ **54/54** (18 files) - theme and density applied to the root and persisted from the screen; production build; headless Chrome renders the app.


### 3.48 Part 2 - rebuild: Language, Connection, Updates + screenshot harness

**Status:** In progress - implemented and verified.

**Added:**
- `/settings/language`: the instance's locales (`GET /api/localisation/locales`), the account's current choice (`GET /api/localisation/preference`), and choosing one (`PUT /api/localisation/preference { locale }`), with the in-use locale marked and nothing unserved offered.
- `/settings/backend` (Connection): the backend address and where it came from, the instance's name and build, and its health answer (`GET /api/instance`, `/api/health`).
- `/settings/updates`: the running version and instance, and the honest statement that updates come from whoever runs the instance.
- The settings column now carries an icon per entry, and every section above is in the index.
- `frontend/rebuild/scripts/shots.mjs` (ignored output): a visual-QA harness that drives the installed Chrome over the DevTools protocol with Node's own WebSocket, registers a throwaway account, writes its token where the client reads it, captures the required routes and viewports into `shots/`, and prints the measured geometry of each.

**Verification (executed):** typecheck clean; `vitest` **54/54** (18 files); production build; harness run at 1920, 1440, 1280, 1024, 768 and 390 wide: **overflowX 0 everywhere**, rail 64 px (56 below 900), column 248 px (0 below 900), stage takes the remainder. Screenshots written to `frontend/rebuild/shots/` for the owner to inspect.


### 3.49 Part 2 - rebuild: Trycord geometry, rounder than the raw scale

**Status:** In progress - implemented and verified.

**Change:** the radius scale is now a deliberate adjustment of the canonical values: controls and navigation stay crisp (`6+3` px), while panels open up (`10+4`), cards sit at `14+6`, and floating surfaces - dialogs, popovers - at `22+8`. Menus use the card radius. The canonical token library remains the source; the rebuild states its own geometry on top of it.

**Why it is not Discord's shape:** Discord mixes very small control radii, circular server icons and pill buttons. Trycord keeps rounded rectangles throughout - avatars stay the only circles - with a clear hierarchy from crisp controls to generous floating panels.

**Verification:** production build; `vitest` **54/54** (18 files); headless Chrome renders the app.


### 3.50 Part 2 - rebuild: context menus, density out of the user panel

**Status:** In progress - implemented and verified.

**Changed:**
- The user panel no longer carries a density select. Right-clicking it (or its
  `...` button) opens one account menu: appearance settings, the three
  densities with the current one marked, and sign out.
- The menu primitive supports marked choices (`checked`, said as
  `aria-checked` as well as drawn).
- Right-click menus with real actions: a community in the rail (open, copy
  link), a channel (open, copy link), a message line (the same actions the
  button offers), a member (message, copy username - the message opens a real
  DM).
- Every context menu is a shortcut, not the only door: the same menu opens
  from a visible control with the keyboard.

**Verification:** typecheck clean; `vitest` **54/54** (18 files); production
build; headless Chrome renders the app.


### 3.51 Part 2 - rebuild: DM conversation rows carry their menu

**Status:** In progress - verified. Right-clicking a conversation in the DM list opens the same real actions as its own tools (open conversation, copy link), matching the rail, channel, message and member menus. Typecheck, 54/54 tests and the production build are clean.


### 3.52 Part 2 - rebuild: Security settings (sessions + password)

**Status:** In progress - verified. \/settings/security\ lists the server's sessions, ends one, signs out the others (applying the server's replacement token so this device survives), signs out everywhere (which leaves for sign-in), and changes the password through the route that ends the other sessions. Two-step status is read and stated; its enable/disable flow is the next port. Settings column and index carry the entry. Typecheck, 54/54 tests and production build clean.


### 3.53 Part 2 - frontend parity: conversation actions and narrow navigation

- Channel rows normalize the existing REST and gateway shapes. This restores author attribution and ownership actions. Realtime shares the signed-in session and the Vite gateway forwards the actual single-use ticket handshake.
- Channel and DM threads use their existing read, reply, and encryption adapter paths. Message tools work with a keyboard and display on touch. Attachment upload unwraps the real response; downloads reuse the authenticated media adapter.
- Group DMs can be created from friends. Current-session outgoing invites can be sent and cancelled; incoming accept and decline and membership updates use the existing gateway.
- The narrow workspace exposes a section menu and Channels' Members/About dialog; desktop settings retains its sidebar. Security is reachable from the index. Channel actions respect effective posting permissions and moderator removal uses existing enforcement routes.
- Verified on a new loopback SQLite instance with synthetic accounts at desktop and touch-phone sizes. Realtime channel posting, channel thread re-open after reload, file byte equality, pin, independent community notification settings, navigation, owner timeout, and live group invite transitions passed. Existing full moderation/admin surfaces, search, live voice, discovery, and all unported settings are not claimed. No backend changes or deploy.

### 3.54 Part 2 - frontend page, embed and thread polish

- Ember chat now renders safe, server-returned link previews. Threads dock beside the channel on wide screens and use a focused view on phones. Account and community routes, discovery, search, inbox, collections, and workspace pages use the existing API. Workspace now includes boards and files alongside spaces, documents, events and polls.
- Verified on disposable local SQLite and independent desktop and 390px mobile Chromium sessions. The channel preview test seeded metadata separately; stock channel generation still has a conversation foreign-key bug. Direct-message preview handling ran through the ordinary queue with deterministic test metadata. No changes were made to backend code, live data or deployment.
- Full platform admin, federation, extension/developer consoles, richer role/permission and workspace administration, mail completion and live voice remain outside the verified scope. No private preview URL was available in this workspace.

### 3.55 Part 2 — frontend parity expansion

- Restored contextual chat find and existing read-state behavior; forum topic views, channel/category/role and member administration; and permission-scoped platform operation screens. Added account authenticator setup, mandatory enrollment and recovery flows, privacy/account actions and local appearance preferences.
- Wired developer and Continuum routes, browser voice device controls, role-scoped workspace spaces, revisions, and poll management. Integration is frontend-only. Preserve the existing backend and require route-level verification rather than counting a successful build as complete parity.
- Open work includes encryption/device management, real outgoing screen/video and multi-party relay validation, remaining legacy admin/community/settings controls, complete federation publishing and work beyond responsive web. No live deployment was changed.

### Hosted endpoint selection and source cleanup

- Removed process notes from the React and public sources. Design and CSS reviews
  remain in `docs/audit/` and no longer ship with the public site.
- The web app exposes Automatic and manual endpoint selection only when the
  deployment opts in. Automatic checks health before loading the session.
  A choice applies to both the React client and its shared realtime modules.
  Session tokens stay scoped to their issuing origin.
- Verification: frontend build, 175 frontend tests, 14 route/auth tests, and a
  local Chromium check with a simulated primary outage and manual pinning.
  Live API health and Cloudflare rollout were not verified.

### Public showcase captures

- Replaced both homepage images and all three demo posters and clips with
  captures from the current web app on a disposable instance.
- Verified a live reply from a phone-sized session, in-conversation search,
  and workspace document revision history. The 98 public-site tests passed.
  Chromium loaded both responsive captures and played all three clips on tap.

### Repository hygiene

- Added ignore rules for local signing material, SQLite files, and dependency
  symlinks. Environment templates and source directories remain tracked.
- Made audit examples independent of individual checkout paths.
- Checked the public-site suite and deployment-file validation; both passed.
  A redacted pattern scan of both published histories found only example
  placeholders. No Git history was rewritten.
