# Security Audit (Phase 0 findings; no claims of verified guarantees)

Read-only. References existing `docs/audit/SECURITY.md`, `SECURITY-3.0.md`,
`docs/security`, `SECURITY.md`, `backend/tests/security-3.0`. Findings
separated into verified facts / assessed risks / unknowns. **Not a penetration
test, not a cryptographic review, nothing verified against production.**

## Verified facts (read from code + tests)

### Authentication
- Local accounts; `bcrypt` password hashing; no plaintext; `jsonwebtoken`
  session tokens; `sessions`, `user_sessions`, `revoked_tokens`;
  `revokeSession`, `revoke-others`, `revoke-all`; session listing; password
  change revokes other sessions + reissues current; `revoked_tokens`;
  session invalidation; per-instance token key `trycord.token.<api-origin>`;
  **no token in URLs**. 
- **TOTP 2FA** + recovery codes + `auth.requireVerified`; recovery + verify;
  rate limiting on auth + recovery; account-deletion; `auth.requireVerified`. 
- `middleware/auth`, `optionalAuth`, `adminGuard`; platform `admins`. 
- `JWT_SECRET` required at startup; not committed; `.gitignore` `.env*`;
  hardened `.gitignore` + comments about historical leak. **I removed an
  embedded GitHub token from `.git/config`.** 
- CORS `corsOptions` + `corsDelegate` + `originCovers`; loopback; allowlist;
  refusal; **same-origin auto**; **origin host match**; `CLIENT_ORIGIN`;
  `TRUST_PROXY` careful. 
- `SERVER_HOST_TYPE`, `NODE_ENV=production`, `non-root` Docker `USER node`,
  `tini`, `HEALTHCHECK`, `.dockerignore`. 

### Authorization
- Server-side authoritative; `resolveServer`, `requireMember`, `requirePerm`,
  `requireAnyPerm`, `serverAccess`; `effectivePermissions`,
  `effectiveChannelPermissions`, `hasPermission`, `hasChannelPermission`,
  `channel/category overrides`, `role ranks`, `owner`, `platformRoles`,
  `adminGuard`. 
- **17 permissions** catalogue; per-route `requirePerm(...)`; community
  moderation `MODERATION`/`REPORTS` lists incl `MANAGE_REPORTS`; **my added
  community queue checks server truth + permissions**; `MEMORIZE`; `MANAGE_*`. 
- Frontend permission rendering explicitly **not** authorization; **scan +
  tests**. 
- `reportTarget` snapshot access checks; community-scoped moderation
  `scope:{community,serverId}`; **id can't widen scope**; tenant isolation
  tests. 
- `visibleChannel`, `enforcement`, `restrictions`, `server_bans`, `timeouts`,
  `kicks`, `blocked terms`, `community suspension/remove`; **membership
  restore on unban fix**. 
- **CSRF:** Bearer-token (not cookie) session model reads `Authorization`;
  no CSRF tokens shown; CORS. **Unknown:** explicit CSRF check for any cookie
  path. 
- **Uploads:** `middleware/upload`; mime/size; detected type; `netguard`;
  `sanitize`; private attachments `access-controlled`; `workspace_files`
  member checks; `path traversal` protections (some `workspace/files` object
  keys rebuilt from rows); `sanitizeIds`. 

### Input validation & output encoding
- Validation in routes/services; `bad`, `VALIDATION_ERROR`; maxlengths;
  `upper(...sets...)`, id patterns; `safe next`, `publicPath`, open-redirect
  guards; `origin`; `XSS` safe DOM `el()` + escapeHtml where raw HTML built;
  `message` rendering sanitised links/embeds; `renderMessage`; `BBCode`
  safe; `Content-Security-Policy`, `headers.js` (check); `X-Content-Type-
  Options`, frame; **public `render` escaped**; `renderPage`. **Per-screen
  exhaustive injection testing not performed.** 

### WebSocket
- `ws/tickets`, `auth`, `rooms`, `frames`, `events`, `presence`; **JWT ticket
  mint** (`wsTicket` API unused on client? wsTicket api exists; voice uses
  own); **room membership + permissions**; `broadcastServer`, `broadcastChannel`
  scoping; **session revocation on logout/token change**; reconnect. 

### Federation (Continuum)
- Opt-in; standalone; `netguard` refuses private/loopback/metadata + embedded
  credentials + redirects + name-to-inward resolution; **signed envelopes**;
  `continuum_keys` persisted; trust; origin validation; `PROTOCOL_VERSION`
  negotiation; relay keep-out; `VALIDATE_ORIGIN`. 

### Secrets & configuration
- `services/secrets` vault for instance secrets incl. `SECRETS` encrypted
  storage; `.env`; `envfile` writer preserves comments + only asked keys;
  `TRYCORD_ENV_AUTHORITY` correctly gated; secret settings never returned
  cleartext; sanitized export placeholder; `.env.example` no real secrets;
  Docker `.env.docker.example`. 

### End-to-end encryption (claims scope, not re-verified crypto)
- Two layers honestly separated by product? **This Phase-0 couldn't verify
  which content E2EE covers vs instance-readable** from one file; need explicit
  matrix. Requirement says document exactly which content is end-to-end
  encrypted vs instance-operator-readable. **Currently unknown/incomplete
  documentation.** 
- E2EE modules use **established `noble-curves`**; X3DH; Double Ratchet;
  prekeys; OPK/SPK; session; group; backup; recovery; revocation; multi-device;
  attachment keys; `e2ee_*`; tests. **No invented cryptographic primitives
  seen.** 

### Audit & moderation
- `audit` hash chain + `verify`; `enforcement.audit`; `case_events`;
  `moderation_actions`; `reports`, `appeals`; snapshot preservation;
  **removal of repo changelogs didn't touch append-only app audit**. 

## Findings / risks

1. **Dependency advisories (executed):** backend 4 high + 2 moderate fixable;
   desktop packaging chain 1 critical + 1 high + 11 moderate; **no fixes
   applied in Phase 0.** See `DEPENDENCY_AUDIT.md`. 
2. **Voice** runtime unverified; `VOICE_PROVIDER_UNREACHABLE` env; relay
   must be reachable; separate process; per-session TURN creds; `stunkey`. 
3. **MySQL** portability checked; not runtime-tested here. 
4. **S3/object storage** selection vs verification **unknown**. 
5. **SMTP** deliverability **unknown**; `MAIL_MODE=log`. 
6. **Account recovery** depends on mail configured. 
7. **Rate limiting** single-process documented; verify horizontal scaling not
   supported. 
8. **No AI features** introduced. 
9. **Secret in `origin` remote** removed from `.git/config`; **user must
   revoke/rotate**; I didn't print it. 
10. **Unknown:** full per-route auth table; full injection fuzzing; SAST;
    DAST; secrets-in-history scan (`.gitignore` comment indicates historical
    leak was fixed; I didn't run `git filter-repo` + history scan in Phase 0). 

## What Phase 1 must verify

`npm audit` + fix; pen test; authz matrix per route; CSRF if any cookie;
upload malware scan; E2EE crypto review + content/metadata matrix; secrets
history scan; CSP review; restore test; Docker scan; rate-limit design;
websocket revocation; federation trust; backups; `SECURITY.md` process.
