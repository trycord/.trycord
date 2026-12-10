# Phase 0 Audit — Executive Summary

**Project:** Trycord (repo `.trycord`), version `1.0.0-rc1`, branch `main`.
**Mode:** Read-only audit. No application code, schema, or data was modified. No
implementation has begun; reconstruction awaits explicit approval.

## What Trycord is (verified from repo)

An independent, self-hostable, open-source communication + social platform.
One Node.js process serves a REST API + WebSocket gateway, a full desktop web
client, a purpose-built mobile client, a public marketing/legal site, and a
voice subsystem, on a single port. SQLite (default) or MySQL persistence.
Native Continuum federation is built in but **opt-in**. No AI features.
Docker + `npm start` + PM2 deployment paths exist. Frontend has **no runtime
dependencies**; backend dependencies are minimal; SDK has none; desktop is an
Electron shell; native ships a phone app skeleton.

## Scale (measured)

- Backend `src` modules ~317; routes **577 registered** (247 GET / 210 POST /
  63 DELETE / 37 PATCH / 20 PUT); route modules 73; service modules ~80.
- Database **~130 tables** (baseline schema in `backend/src/db/tables/*` +
  `migrations.js`; SQLite + MySQL; `schema_migrations` ledger; fingerprint).
- Frontend **101 registry pages**; `js/features` 67; `js/ui` 13; `packages` 53;
  `mobile/js` 23; CSS built bundles; shared `trycord-assets` tokens.
- Tests: backend 112 files; frontend 91; public 11 (65 checks); SDK 1; a
  real-browser sweep (172 pages) + public-site sweep (62) + layout harness.
- Current test state (executed): frontend **587/0**; backend **991 + 21
  environmental voice**; public **65**; SDK **24**; Native **ok**; Desktop
  **whole**; `check:names`/`-backend`/`check:contract`/`check:deployment`
  clean; CSS no drift; Docker image builds + container healthy.

## Verified feature inventory highlights

Identity (register/login/logout/recovery/2FA TOTP/session mgmt/account
deletion); social (profiles/friends/requests/blocks/presence/discovery);
messaging (DM 1:1+group, community channels, history, edit/delete, reactions,
replies/threads, mentions, pins, read state, typing, search, attachments,
E2EE); communities (create, members, roles+17 permissions, invites, channels,
categories, settings, discover, onboarding, memory, moderation); voice (mesh
provider, presence, participant state, screen share flag; relay STUN/TURN;
**runtime unverified here**); notifications + prefs + push; search + saved +
history; collections; pages/admin; extensions + workflows; bots + webhooks +
developer keys + applications + OpenAPI + events + scopes; themes + emoji;
Continuum federation (opt-in); community **moderation queue** + **warnings +
appeals + evidence + audit chain + cases**; Trust & Safety; retention;
backups; diagnostics; incidents; localisation; workspace (spaces/documents/
boards/events/polls/files); admin; dashboard; status-monitor.

## What is incomplete / honestly not verified (Phase 0 findings)

1. **Voice runtime** can't be proven in this sandbox: 21 `tests/voice/`
   failures are `VOICE_PROVIDER_UNREACHABLE` (relay address unreachable);
   credentials/config present but no reachable UDP relay.
2. **Native** phone app: static import/JSON check passed; **not compiled or
   run on a device**. **Desktop** Electron wrapper check passed; **not
   packaged/signed**. 
3. **E2EE correctness** not re-verified from scratch in Phase 0; relies on
   vendored `noble-curves`, X3DH/double-ratchet, prekeys, recovery, backups,
   multi-device, group; claims need cryptographic review.
4. **Historical changelogs removed** (my earlier instruction); `progress.md`
   (required) holds session history; **public `/changelog` page kept**.
5. `GITIGNORETHIS-REQUIREMENTS.md` remains a **tracked** duplicate directive;
   not changelog/build; flagged.
6. **Origin remote had an embedded GitHub token**; I removed it from
   `.git/config`. **User must revoke/rotate it.** (I did not print it.)
7. **Shared-history reality:** remote `main` was **force-rewritten + merged
   into** with my verified `250b927` on instruction; backups exist
   (`backup-main-pre-remake`, `backup-remote-main`, `prod-polish`).

## Key architectural findings

- Existing app is **mature, coherent, not slop-ridden**; my prior
  improvements + this audit found no indiscriminate rewrite justified. Prior
  anti-slop removals already applied.
- Core contradiction: directive targets **ground-up reconstruction onto
  React/Vite/TypeScript**, but current product is **frameworkless ES modules,
  no build step, server-side rendering off, custom design system already
  in place, Express 5 + CommonJS backend, custom E2EE**. Verified: no React
  deps. Phase 1 decision: **migrate vs. justified modernisation vs. keep**;
  can't responsibly reconstruct from scratch without Phase 0 sign-off, and
  many constraints (existing API compatibility, data migration, E2EE key
  compatibility) cut hard against wholesale rebuild.

## Recommendation

See `RECONSTRUCTION_RECOMMENDATION.md`. Short version: **do not** rebuild
from zero; choose a targeted modernisation track conditional on confirming
actual pain, keep API + data compatibility, verify voice + E2EE + migration,
fix the known env/voice/native verification gaps. **Stop; await approval.**
