# Existing Architecture

Phase 0 read-only snapshot. Facts are read from `docs/architecture.md`, source,
and tests; inferences are marked. See `docs/architecture.md` for narrative.

## One process, two clients, one API

```
                         ┌─────────────────────────────────────────────┐
                         │  One Node process (backend/src/server.js)   │
                         │  PORT (9971); SERVER_HOST_TYPE express|nginx│
                         │  ├─ REST API /api/*        (Express 5)      │
                         │  ├─ Developer API /api/v1  + /api/v1/events │
                         │  ├─ WebSocket gateway      (ws/)            │
                         │  ├─ Realtime events        (services/events)│
                         │  ├─ Background jobs        (services/jobs)  │
                         │  ├─ Static web client      frontend/  → /app│
                         │  ├─ Mobile web client      mobile/  → /mobile│
                         │  ├─ Public site            public/  → /     │
                         │  └─ Admin console / dashboard (bundled/     │
                         │      separate)                              │
                         └─────────────────────────────────────────────┘
                                   │             │
                        SQLite (default) or MySQL│ local / object storage
                                   │             │
                        optional separate Voice process (port 9973 + TURN 3478)
                        optional Continuum peers (signed federation)
```

## Backend shape

- **Transport vs logic:** Express routes are thin; business logic in
  `services/`; DB access in `db/`. `middleware/` handles auth, permissions,
  rate limiting, uploads, server access. `services/events` emits realtime
  events; `ws/` delivers; server-room + per-channel rooms; presence; tickets;
  frames.
- **Authorization:** server-side authoritative. `middleware/serverAccess`
  `resolveServer` + `requireMember` + `requirePerm`/`requireAnyPerm`;
  `services/permissions` `effectivePermissions*`, `hasPermission`,
  `hasChannelPermission`, channel/category overrides; baseline roles; owner;
  platform `adminGuard`. Frontend permission display is not authorization.
- **Permission catalogue (17):** MANAGE_SERVER, MANAGE_CHANNELS, MANAGE_ROLES,
  MANAGE_INVITES, KICK_MEMBERS, BAN_MEMBERS, MANAGE_REPORTS, MANAGE_MESSAGES,
  SEND_MESSAGES, MEMORIZE, CONNECT, VIDEO, STREAM, MOVE_MEMBERS, MUTE_MEMBERS,
  MANAGE_LOCALISATION, MANAGE_THEME.
- **Identity & sessions:** local accounts; `jsonwebtoken`; `sessions`
  (list/revoke/revoke-others/revoke-all; `revoked_tokens`); `user_sessions`;
  bcrypt passwords; TOTP `twofactor` + recovery codes; recovery + verification
  tokens; account deletion; sessions keyed per instance origin.
- **Trust & Safety:** `trustsafety` reports (message/dm/user/server/channel/
  attachment snapshots), `cases` + evidence + notes + events + audit, warnings,
  timeouts, kicks, bans, `memberships.ban/unban` (membership restore on lift),
  `user_restrictions`, `user_blocks`, `cross-instance-reports`, `audit`
  hash-chain + verify, `enforcement`, `moderationExpiry`, `member_notes`,
  `admin_user_notes`, incidents. **Community queue + Community Memory added.**
- **Federation (Continuum):** `services/continuum/*`, `services/continuum.js`,
  `continuum_*` tables; installation key persistence; trust; inbox/outbox;
  relay; remote communities; cross-instance; version/protocol negotiation
  (`PROTOCOL_VERSION='trycord-continuum/1.0'`, `API_VERSION=1`,
  `EXTENSION_API_VERSION='3.0'`, `EXTENSION_API_FLOOR='3.0'`). Opt-in;
  standalone fully functional. **Not Matrix/ActivityPub.**
- **E2EE:** `frontend/packages/e2ee/*` + `backend/src/services/e2ee/*`;
  X3DH-style key agreement; double ratchet; prekeys; sessions; group keys/
  sessions; multi-device; backups + recovery key; attachment keys; revocation;
  `e2ee_*` tables. Vendored `noble-curves`. (Phase 0 did not re-verify
  cryptographic soundness; needs expert review.)
- **Extensions:** `services/extensions/*`; packages validated against
  `packages.compatibilityReport` (app-version alias + extension API range +
  min/max instance); capabilities; sandbox; grants; storage; versions; registry
  cache; `extension_grants`, `extensions`, `extension_versions`, ... 
- **Workflows:** triggers/actions/conditions/placeholders; `workflow_runs`,
  `workflow_run_steps`; loop prevention; idempotency.
- **Bots & developer:** `bot_applications`, `bot_commands`, `bots`, webhooks +
  `webhook_deliveries`, `developer_api_keys`, `developer_key_usage`,
  `developer_subscriptions`, apiKeys, scopes; OpenAPI generated + tested;
  event vocabulary; SDK `trycord-botjs`.
- **Moderation data:** `reports`, `moderation_cases`, `case_events`,
  `case_evidence`, `case_notes`, `moderation_actions`, `appeals`, `server_bans`,
  `user_restrictions`, `member_notes`, `audit_logs`, `community_memory_*`.
- **Messaging data:** `messages`, `message_search_words`, `message_embeds`,
  `message_templates`, `pinned_messages`, `reactions`, `threads`, `attachments`,
  `conversation_media`, `muted_channels`, `channel_read_cursors`, `mentions`,
  `dm_*`, `dm_messages`, `dm_reactions`, `dm_pins`, `dm_invites`, `emojis`,
  `community_memory_*`.
- **Community data:** `servers`, `channels`, `categories`, `roles`,
  `member_roles`, `server_members`, `server_membership_events`, `invites`,
  `category_permission_overrides`, `channel_permission_overrides`,
  `community_onboarding*`, `spaces`, `documents`, `document_revisions`,
  `document_*`, `boards`, `board_columns`, `cards`, `card_*`, `milestones`,
  `events`, `event_rsvps`, `polls`, `poll_*`, `workspace_files`, `pages`,
  `page_*`, `saved_collections*`, `saved_searches`, `search_history`.
- **Personal/social:** `users`, `profile_media`, `friends`, `friend_requests`,
  `friendships`, `user_blocks`, `presence`, `notifications`, `notification_prefs`,
  `privacy_settings`, `wellbeing_settings`, `push_devices`, `saved_*`,
  `reader_locale_settings`, `user restrictions`.
- **Voice:** `voice_provider_sessions`, `muted/...`, presence voice state;
  `voice-mesh`, `turn`, `relay`, `sfu`, `adapters`; per-session TURN
  credentials; `VOICE_VIDEO_*`; separate process; `CONNECT`/`VIDEO`/`STREAM`/
  `MOVE_MEMBERS`/`MUTE_MEMBERS`.
- **Ops:** `jobs`, `retention`, `backup`, `diagnostics`, `incidents`, `audit`,
  `schema_migrations`, `schema_fingerprint`, `settings`, `envfile`, `secrets`,
  `quick-setup`, `clientLinks`, `serve-*`, `status-monitor`, `dashboard`.

## Frontend shape

- **Registry-driven routing.** `packages/registry.js` = source of truth for
  every page + route + nav + grouping + access + permissions; renderers bound
  for **desktop + mobile** (automated). Custom router; longest-prefix match;
  community resolution. 
- **Desktop shell** (`js/shell.js`, `js/shell/frame.js`, inspector, context,
  palette, drawer, sheets) + feature renderers + shared `js/ui/*` kit + packages
  (api/store/realtime/e2ee/themes/media/profileMedia/icons/nav/dom...).
- **Mobile shell** (`mobile/js/shell.js` 3 doors + screen + composer + bell;
  sheets/confirm/toast/long-press; `m-` CSS; own renderers; boundary test
  keeping shared packages shared but no desktop-mobile cross imports).
- **State:** custom `store`; realtime event reducer; presence; unread; drafts;
  prefs; theme; e2ee client; voiceSession; per-instance token storage.
- **CSS:** custom tokens + layered CSS built once; light/dark/system; glass;
  density; custom themes; `@media (prefers-reduced-motion)`; no Tailwind; no
  external UI kit. 

## Transport & data flows

REST `Api.*` → backend services → DB; realtime `services/events` → `ws` →
client `realtime` → store reducer → re-render; optimistic pending for DM;
uploads (multer → storage → attachment adoption); permission checks per
request server-side; rate limits per route; `conditional` migrations at boot;
retention sweep; backups.