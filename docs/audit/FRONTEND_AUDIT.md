# Frontend Audit

Read-only. Desktop + mobile + public + native + desktop-shell references.
Automated renderer/name/style checks are green. Findings marked verified /
inferred / unknown; not every screen was pixel-tested (this model cannot read
images; real-browser geometry + a11y checks were run).

## Application shell

- **Desktop shell** `frontend/js/shell.js`, `shell/frame`, `shell/context`,
  `shell/inspector`, `shell/palette`, `shell/drawer`, `shell/sheets`; one
  `.ws` root; command strip, rail, context column, stage, inspector; grid
  columns `rail context 1fr`; **grid blank-desk bug found+fixed earlier**;
  context hidden → `--context-w:0`; reduced motion; density; glass; scroll
  regions; keyboard (Escape, Ctrl/Cmd-K, skip link); focus trap in dialogs;
  scrim; menu + context menus. 
- **Mobile shell** `frontend/mobile/js/shell.js`; app bar + title + actions +
  mark; connection banner; screen; composer slot; bottom dock (Chats/Places/
  You); drawer; **44px touch targets; 0 overflow; keyboard viewport**;
  heading-first focus; sheets + confirm + toast + long-press; connection
  states. 
- **Public site** `public/`; shared generated masthead + footer (31 pages);
  site door `/login`; account pages; community directory; docs; status;
  changelog; legal; 0 faults; reduced motion; a11y landmarks + heading
  order + contrast + focus; copy reviewed (anti-slop removed generic marketing
  phrases per directive; check my own claims per page not exhaustive). 

## Navigation & routing

Registry-driven; `scopeNav`; grouped; hidden + alias + legacy; community
resolution; settings sections (desktop+mobile incl. **moderation + memory
added**); admin rail; account studio; lazy renderers; renderer-completeness
tests; dead-link checks. 

## Screens (registry 101)

**App:** home, dms (+conversation +group), notifications, discover, friends,
menu(palette), communities, you, search + saved + history, collections,
extensions, developer(+keys/applications/documentation), applications(+*),
federation reports, status, community(+channel +pins +members +roles +invites
+categories +settings +onboarding +workspace*), profile, community.new, support,
legal, invite, login/register/reset/forgot/verify/2FA, instances.
**Community settings (15 +2 added=17? my added 'memory'; total shown ~17):**
overview, appearance, emojis, channels, categories, members, roles, invites,
moderation, **memory**, rules, voice, ownership, analytics, integrations +
(onboarding separate route).
**Admin (17):** overview, users, approvals, communities, reports, appeals,
audit, gdpr, announcements, pages, settings, database, voice, diagnostics,
continuum, incidents, federation.
**Account (9):** profile, security, privacy, notifications, encryption,
appearance, language, backend, updates.
**Workspace:** spaces, documents, boards, events, polls, files + per-item
screens.
**Bound renderers desktop + mobile** (automated); **mobile renderers invoke
tests**; not-found/fault fallbacks; empty/loading/fault states per patterns. 

## Forms, dialogs, menus, interactions

- `el()` constructor; `field`, `input`, `textarea`, `select`, `switchControl`;
  forms real submit + validation + server errors; `confirmDialog`, `openDialog`
  + `askReason`, `errorToast`, `toast`; `openMenu`, `openContextMenu`,
  `attachContextMenu`, `attachLongPress`; `menu()`, `sheet()` phone. 
- Message: compose + attachments + drop/paste + pending + reactions + reply +
  thread + edit + delete + pin + copy + report + formatting + emoji + mentions
  + mention autocomplete + links + embeds; `renderMessage`. 
- Context-menu matrix checks every entity's required actions; report entries
  (message/dm/user/server/channel/attachment); permission-aware; honest
  disabled/reason where server would refuse. 

## State, realtime, encryption

- `store` single source; `realtime` websocket + reconnect + rooms + event
  vocabulary + re-fetch; presence + typing + read + unread; drafts; optimistic
  DM; `e2ee` device + session + recovery + backup + multi-device + encrypted
  attachments; `voiceSession`. 
- **No fabricated fields:** `check-client-names`, `api-coherence`,
  `check-api-contract`, field-contract tests. 

## Styling

Custom tokens; typography; hierarchy; spacing; density; semantic colours;
Ember `#FF4D24`; charcoal; **ΔΓΟ mark**; Manrope; light/dark/system; glass
optional; custom themes + import/export; `@media` breakpoints; mobile intent
not squeezed desktop; `prefers-reduced-motion`. Remaining (not verified):
exhaustive orphan-selector pruning; exhaustive light-theme contrast re-audit;
pixel screenshot review (model cannot read images; harness checks only). 

## Accessibility

Semantic HTML; ARIA roles/names; labelled icon-only buttons; focus-visible;
focus trap + restore; keyboard order; dialog escape; live regions; heading
order; contrast checks; reduced motion; touch targets 44px phone / 24px mouse;
screen-reader output not independently tested in this sandbox. 

## Findings

1. **Backend-only gaps discovered** (see FEATURE_INVENTORY): member-side
   appeals; community warnings/appeals/cases/audit; community moderation
   settings; session revoke-others/all; per-community notification prefs;
   DM pin/invite accept/decline; etc. **My added moderation queue covers
   reports + notes/evidence + decisions, not warnings/appeals/cases.**
2. Stale docs corrected; append-only history retained. 
3. No new framework; matching my claim rejecting React/Vite rebuild without
   justification; directive's React target noted for Phase 1. 
