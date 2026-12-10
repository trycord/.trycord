# Dependency Audit

Phase 0 read-only. Cross-reference `docs/audit/LICENSING.md`. Versions from
lockfiles; vulnerabilities from `npm audit` (network reachable); **nothing
upgraded or removed in Phase 0**. Classifications marked inferred where not
exhaustively verified.

## Runtime vs. dev vs. optional

### Backend (`backend/package.json`, Express 5 / Node ≥22)
**Runtime:** `bcrypt`, `better-sqlite3`, `cors`, `dotenv`, `express`,
`jsonwebtoken`, `multer`, `mysql2`, `nodemailer`, `ws`. 
**Dev:** `eslint-scope`, `jsdom`. 
**Storage/mail/db optional:** `mysql2`, `nodemailer`, object-store driver(if
present; verify); `mysql` not required for sqlite. 

### Frontend
**No runtime dependencies.** **No `package-lock` in `frontend`.** Vendored
`packages/vendor/noble-curves.js`. (No UI kit, no React, no bundler, no
Tailwind.) 
**Shared assets** `frontend/assets/trycord-assets`. 

### `sdk/trycord-botjs`
**No runtime dependencies.** Dev `typescript`, `@types/node`. Build emits
ESM + CJS. **0 vulnerabilities.** 

### `trycord-desktop`
Runtime `electron-updater`. Dev `electron`, `electron-builder`, others;
`electron ^44.0.0`, `electron-updater ^6.6.0`. 

### Native
No `native/package.json` in Phase 0 scan; native app under `native/app`;
licence references `SEE LICENSE IN ../../LICENSE`. Static check ok. 

### Root
`kilo.jsonc`, `ecosystem.config.js`, `Dockerfile`, `docker-compose*`. No
mandatory hosted services. `docs` no deps. 

## Vulnerabilities (`npm audit`, executed; read-only `fix --dry-run` tested)

### Backend — **6 total (4 high, 2 moderate); fixes available; runtime deps**
| Package | Installed | Sev | Fix target (audit-fix dry-run) | Issue |
|---|---|---|---|---|
| `body-parser` | 2.3.0 | high | 2.4.0 | DoS via trailing bytes after compressed body (GHSA-27r3-jxmh-p828) |
| `multer` | 2.4.0 | high | 2.5.0 | upload DoS/field handling advisory; check details |
| `undici` | 8.11.2 | high | 8.14.1 | HTTP client advisories (multiple) |
| `ws` | 8.21.3 | high | 8.23.2 | WebSocket advisory; check details |
| `nodemailer` | 10.0.10 | moderate | 10.6.6 | mail advisory(s) |
| `qs` | 6.16.0 | moderate | 6.17.2 | query-string advisory |
Recommendation: run `npm audit fix`, re-run full + voice-independent tests,
check Express 5 + multer + ws compatibility; re-scan. **Not applied** (Phase 0). 

### trycord-desktop — **13 total (1 critical, 1 high, 11 moderate); packaging/build-time chain**
- `cross-spawn` 7.0.0–7.1.0 **critical** Windows command injection + argument
  injection; `fix available`.
- `tar` ≤8.0.1 **high** symlink-containment + PEND/UNPEND issues; `fix available`.
- `electron-builder` chain moderate (`@electron/asar`, `@electron/universal`,
  `app-builder-lib`, `dmg-builder`, `electron-builder-squirrel-windows`,
  `electron-winstaller`, `glob`, `minimatch`, `rimraf`, `temp`, ...); suggested
  `electron-builder@25.1.0` (major). 
**App runtime** `electron`, `electron-updater`, shipped product not flagged.
Recommendation: verify `electron-builder` major upgrade path + safe packaging
on Windows/macOS/Linux; isolate packaging CI. 

### Frontend / SDK / Native
- Frontend no lock + no runtime deps; `npm audit` no data; vendored
  `noble-curves` version not re-checked against upstream advisory. **Unknown.**
- SDK `npm audit` **clean**. Native not scanned. 

### Maintenance status / replaceability (marked unknown where not verified)
- All scanned backend runtime deps widely used + maintained; `better-sqlite3`
  + `bcrypt` native modules require toolchain or prebuilds; `mysql2` +
  `nodemailer` optional; `ws` core; `jsonwebtoken`,`express`. 
- **No `Abandoned` / `Vulnerable-and-no-fix` found in scan**; fixes available.
- **Duplicated** dependencies: not exhaustively checked. 
- **Unknown:** exhaustive per-package changelog review; `npm audit` reports
  known advisories only, not all risk. 

## Licensing

- Scanned `backend/node_modules` top-level incl. scoped: **MIT 117, BSD-2
  Clause 6, ISC 6, BSD-3-Clause 4, MIT-0 3, Apache-2.0 3, BlueOak-1.0.0 1,
  CC0-1.0 1; no GPL/AGPL encountered in this scan.** 
- **Project:** MIT (`LICENSE`). 
- **Caution:** my earlier `sdk` `package-lock` sync corrected stale
  `AGPL-3.0-or-later` in the lock to `MIT`, matching `package.json`. 
- `docs/audit/LICENSING.md` is existing thorough artifact; not reproduced.
