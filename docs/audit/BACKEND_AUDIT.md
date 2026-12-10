# Backend Audit

Read-only. Concrete findings reference actual files. Full per-route table:
`API_ROUTE_CATALOGUE.md`. Strengths noted; risks flagged; unknowns marked.

## Structure & quality

- `backend/src/server.js` (~950 lines) boots; mounts routers; wires realtime;
  migrations; jobs; static; admin; origins; rate-limits; logging; health
  (`/api/health`, `/health`, `/ready`); `serve-client`. Route modules are
  generally thin; business logic in `services/`. 
- **Name integrity:** `scripts/check-backend-names.mjs` clean (317 modules);
  `check-api-contract` client+SDK calls ⊆ server routes (109); `check-deployment`.
- **Errors:** `errors.js` `fail`, `serviceError`, `bad`, `conflict`,
  `notFound`; `ApiError` shape `{code,message,details}`; consistent `VALIDATION_
  ERROR` / `NOT_FOUND` / `CONFLICT` / `UNAUTHENTICATED` / `FORBIDDEN` /
  `RATE_LIMITED` families; many routes `next(e)`; no silent swallows in my
  scan. (Per-route exhaustive review not performed.)
- **Validation:** explicit checks per route/service; `upper(...,validSet,
  ...)`; maxlengths; id patterns; `jsonwebtoken`; origins; CORS `corsDelegate`
  + `corsOptions` + `originCovers`; `netguard` SSRF guard; upload `mime`/
  size restrictions; `middleware/upload`.
- **Rate limiting:** `ratelimit` per route (e.g. `/api/reports` 10/min,
  moderation 300/min, `/api/demo` removed, auth limits); single-process
  caveat documented. **Unknown:** full per-route rate-limit matrix not
  extracted.
- **Logging:** structured `[info]/[warn]/[security]/[migrate]`; `[security]`
  audit lines; `audit` hash chain; no secret printing; no `console.log` debug
  slop in shipped paths (scan). 

## API contracts

- Public API **routes preserved**; `check-api-contract`; `docs/api/`;
  `docs/api/deprecation.md`; OpenAPI `/api/v1/openapi.json` tested vs actual;
  `API_VERSION=1`, `PROTOCOL_VERSION`, extension API versioning with
  backwards-compat test. **Note:** extension app-version alias fix applied;
  RC1 `VERSION=1.0.0-rc1` vs `EXTENSION_API=3.0` reconciled.
- Response shapes per `services/...toPublic/toPublicX`, `shapeReport`,
  `shapeAppeal`, `shapeAction`, `cases.shapeCase`, `communityMemory.toPublic`;
  aliases preserved in places (e.g. enforcement `type` + `actionType`;
  admin `actor_name`,`target_name`,`target_type`; DM author fields). 
- `GET /api/reports/mine`; `GET /api/reports`; `POST /api/reports`. 

## Database interactions

- `db/` dialect `sqlite` + `mysql`; `db.get/db.all/db.run/db.transaction`;
  `uuid`, `now`, ids; FKs + cascade where safe; `db.insert`; indexes in
  schema + migrations; `schema.test` portability checks for MySQL + sqlite;
  `schema_migrations` + `schema_fingerprint`. 
- **Concurrency:** join-race test; versioned preconditions in workspace
  documents/boards; invite collision `CONFLICT`; `indexDocument` transaction
  + dedup + ordering; `db.transaction`. 
- **Encryption-at-rest?** E2EE at the **message** layer; not blanket DB
  encryption. Secrets `secrets.js` vault for instance secrets; profile/upload
  files on disk/object. **Unknown:** disk-level encryption is deployment-side.
- **Data integrity risks (findings, not modifications):**
  - historical `removeMembership` + ban restore on unban; roles not restored
    automatically (documented);
  - `progress.md` contains contradictory version numbers from append-only
    history (7.2.0-rc1 vs 1.0.0-rc1); **doc slop**, append-only retained;
  - `docs/verification-matrix` may retain references to removed items in
    append-only sections; key stale refs corrected earlier;
  - `GITIGNORETHIS-REQUIREMENTS.md` tracked duplicate; flagged.
  - **orphan/duplicate check** not exhaustive in Phase 0; earlier removals
    applied. 

## Background jobs

`services/jobs` workers (`JOBS_WORKERS`); retention re-queue; scheduled
maintenance; federation delivery queue; search-index backfill; `workflows`
async runs; `accountDeletion`; `moderationExpiry`. 

## External integrations

- Mail: `services/mail` providers (SMTP, API, log; config); verification +
  recovery; `MAIL_MODE`. 
- Storage: `services/storage` local + object(S3-style?) driver selection
  (`storage.provider`); profile + server + emoji + attachment media. **Unknown:
  only local driver exercised here.**
- Voice relay: in-house STUN/TURN; external relay address must be reachable;
  no mandatory external voice. 
- Federation: only peers operator trusts; `netguard`; no mandatory central
  Trycord service. 

## Verified testing

Backend ~991 passing + 21 environmental voice; `tests/integration`,
`tests/unit`, `tests/e2ee`, `tests/continuum`, `tests/extensions`,
`tests/workflows`, `tests/workspace`, `tests/reports`, `tests/dashboard`,
`tests/developer`, `tests/security-3.0`, `tests/pages`. 

## Findings / risks

1. `VOICE_PROVIDER_UNREACHABLE` environmental; voice runtime unverified.
2. MySQL not runtime-verified here (schema portability tests only); SQLite
   runtime verified incl. Docker. 
3. S3-style storage driver presence vs verification status **unknown**.
4. Cryptographic soundness of custom E2EE not re-verified in Phase 0; relies
   on vendored `noble-curves` + reviewed-pattern protocol; needs expert
   review (directive says don't invent crypto; implementation appears to use
   established libs but claims must be verified).
5. No CSRF token layer shown; cookie-less Bearer token model reduces CSRF;
   CORS allowlist; **must verify** if any cookie session exists. **Unknown.**
