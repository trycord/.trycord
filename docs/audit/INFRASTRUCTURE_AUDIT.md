# Infrastructure Audit

Phase 0 read-only. References `docs/selfhosting.md`, `docs/backups.md`,
`docs/production-readiness.md`, `docs/instances.md`, `docs/desktop.md`,
`docs/launcher.md`, `docs/status-monitor.md`, `docs/voice.md`. Container
**build + run + health verified** in this session. 

## Installation

- **Node** ≥22; npm; `cd backend; npm install; cp .env.example .env; npm run
  migrate; npm start`. JWT_SECRET + SERVER_HOST_TYPE + DB profile required.
  `npm run check` removed; verification `docs/verification-matrix`. 
- **Docker:** root `Dockerfile`, `docker-compose.yml`,
  `.env.docker.example`, `.dockerignore`; `docker compose config` **ok**;
  `docker compose build trycord` **ok**; container **healthy**; `PORT=9971`;
  `SERVER_HOST_TYPE=express`; `DB_CLIENT=sqlite`, `DB_FILE=/data/trycord.db`;
  `UPLOAD_DIR=/app/uploads`; `/data`, `/app/uploads` volumes; `tini`;
  `HEALTHCHECK` `/api/health`; `USER node`; `NODE_ENV=production`;
  optional `trycord-voice` UDP relay service + `TRYCORD_TURN_*`; optional
  `docker-compose.monitor.yml`. 
- **Verified Docker fixes applied earlier:** image copies repo + `frontend` +
  `public` + `backend`; `check-deployment`. 
- **Not verified:** `ghcr` published image; `release-desktop`; Cloudflare
  deploy (excluded); Kubernetes (not required); image scan; reproducible
  build; signing; SBOM; `.env.docker.example` completeness re-check in
  Phase 1. 
- **Docker is optional;** `npm start` verified on stock checkout with temp
  env + temp DB; no mandatory Trycord infrastructure. 

## Configuration

- `.env.example`; `backend.json`; `settings` catalogue + types + sources +
  `writesOnSave`; secrets; `TRYCORD_ENV_AUTHORITY`; concurrency guard;
  `.env` writer; `settings` + `secrets`; `quick-setup`. 
- Required: `JWT_SECRET`, `SERVER_HOST_TYPE`, DB profile. 
- `CLIENT_ORIGIN`, `PUBLIC_URL`, `TRYCORD_PUBLIC_URL`, `TRYCORD_APP_MOUNT`,
  `TRYCORD_CLIENT_DIR`, `CLIENT_URL`, `APP_URL`, `TRYCORD_INSTANCE_ID`,
  `TRYCORD_NAME`, `PORT`, `HOST`, `TRUST_PROXY`, `MAIL_*`, `SMTP_*`,
  `DB_*`, `DB_SSL`, `DB_POOL`, `REGISTRATION_ENABLED`, `*_ENABLED`, 
  `VOICE_VIDEO_*`, `TRYCORD_TURN_*`, `TRYCORD_VOICE_PUBLIC_URL`, `STUNKEY`,
  `CONTINUUM_*`, `EXTENSION_*`, `RETENTION_*`, `JOBS_WORKERS`, `DASHBOARD_*`,
  `ADMIN_USERNAMES`, `TRYCORD_*`, `STORAGE_*`. 
- `environment-template` test checks vars documented + read. **Unknown:** full
  security review of every setting; sane production defaults per setting. 

## Reverse proxy / networking

`SERVER_HOST_TYPE=nginx`, `TRUST_PROXY=1` loopback-only, `X-Forwarded-*`
(1 trust), `originCovers`, `same-origin`, `CLIENT_ORIGIN`, `PUBLIC_URL`,
TLS guidance in `docs/selfhosting`. `CORS`. Port `9971`. Voice UDP not proxied. 

## Storage

Local upload dir; `storage` driver `local` + provider `in-house`; object/S3
possible `storage.provider`; `profile_media`, `server_media`, `attachments`,
`conversation_media`, `workspace_files`, `e2ee_attachments`, `emojis`. 
**Verify backups include uploads**; `docs/backups`. 

## Backups & restoration

`db:backup`, `db:restore`, verifying restore; `services/backup`; `retention`;
`.env` + secrets backup; uploads; WAL; `docs/backups`. `db:backup` read-only
dump; `db:restore` verify + name confirm. **My Docker test used + removed
temp volumes.** 

## Updates & release

`docs/` updates; `version`, `CHANGES` removed; `release-desktop`; Docker
image upgrades; migration at boot; `schema_migrations` + `schema_fingerprint`
+ "newer-database refusal"; `db:backup` before upgrade; **retain old image +
data until verified**. **Historical changelogs removed** per instruction;
`public/changelog` page kept. 

## Health, logs, monitoring, diagnostics

`/api/health` (db), `/ready`, `/health`, `HEALTHCHECK`, `adminDiagnostics`,
`services/diagnostics`, `incidents`, `status-monitor`, `logging`,
`[info]/[warn]/[security]/[migrate]`, `retention`, `audit`, `jobs`,
`Docker log rotation`. 

## Operator ease

Single server; practical `.env`; `MAIL_MODE=log` safe default; `JWT_SECRET`
generate command; no Kubernetes; SQLite default; `docker compose up -d`; 
`npm start`. 

## Risks

1. **Embedded GitHub token removed from `.git/config`; revoke.** 
2. **Voice public reachability** needs explicit operator setup + UDP + DNS +
   `TRYCORD_VOICE_PUBLIC_URL`; not proxied; unverified runtime here. 
3. **SMTP** + object storage verify. 
4. **Backups** verify uploads + DB + `.env` + secrets + retention. 
5. **Docker secrets** must come from `.env`/deployment, not committed. 
6. `GITIGNORETHIS-REQUIREMENTS.md` tracked duplicate flagged. 
7. `docs` references to removed historical changelogs cleaned; verify
   `build-site` + links. 
