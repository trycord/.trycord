# Testing Audit

Phase 0 read-only. What testing exists, what ran, what is missing. **No test
was executed against production data; no checks were removed; nothing claimed
unrun.**

## Test infrastructure

- **Backend:** `node --test`, `tests/**/*.test.js`, **112 files**; suites:
  `unit`, `integration`, `voice`, `e2ee`, `extensions`, `workflows`,
  `workspace`, `reports`, `dashboard`, `developer`, `continuum`, `pages`,
  `community`, `community-settings`, `localisation`, `personal`, `search`,
  `security-3.0`, `support`, `themes`, `helpers`. **Isolated instances**
  (`tests/helpers/instance.js`): temp DB + port + secret; no serving DB.
  `jsdom`. 
- **Frontend:** `node --test "tests/**/*.test.js"`, **91 files**; DOM-stub;
  real-server tests; renderer tests desktop + mobile; style/name/class checks;
  accessibility; API-coherence + routes + contract; **real-browser harness**
  (`scripts/browser-*`): full **sweep** (172 pages, desktop+phone,
  touch/names/overflow/clipping/cut-short/console errors), **layout**
  (8 widths), **site** (public 62), `check:names`, `check-api-contract`. 
- **Public:** `node tests/index.js`; **65** checks; `build-site --check`. 
- **SDK:** `trycord-botjs` **24**; contract + event + CJS. 
- **Native:** `check-native.mjs` static imports + JSON; **not compiled/run**.
- **Desktop:** `check-desktop.mjs`; **not packaged**. 
- **Migration/schema:** `migrations`, `schema`, `backwards-compatibility`,
  `configuration-ownership`, `backups`, `db restore`. 

## What I executed this session (verified results)

- Frontend full suite: **587 passed, 0 failed, 1 skipped** (at last verified
  run; total fluctuates with my added tests; **588 total** incl. skipped at
  one checkpoint; latest full runs green). 
- Backend full `npm test`: **991 passed; 21 failed** in `tests/voice/` with
  `VOICE_PROVIDER_UNREACHABLE` (relay address not reachable in sandbox);
  re-runs confirm **no non-voice failures**; documented pre-existing
  **voice port races** + `voice-process` bootstrap blocked by relay; exact
  voice membership varies per run. 
- Public **65**; `check:site` **62 0-fault**; `build-site` **31**. 
- SDK **24**; Native **0 problems**; Desktop **whole**. 
- `check-names`, `check-names-backend`, `check-api-contract`,
  `check-deployment`, `build-css` no drift. 
- **Docker** config + build + container + health. **npm start** verified on
  throwaway instance. 
- Browser real screenshots **cannot be read by this model**; geometry + a11y
  checks used instead. 
- **Feature-level tests I added** this session: community-report-queue,
  community-memory, + my earlier renderer/studio adjustments. **Baseline
  repaired:** extension compat, Windows test paths, harness false-positives,
  version, `!important`, dead code. 

## Coverage by category (mapped)

- **Unit** services + version + permissions + util + parsing + retention +
  mail + storage + scheduling; 
- **Integration** auth, community, messaging, moderation-flow,
  admin-community-enforcement, community-report-queue(FE), dms, e2ee,
  realtime-delivery, message-author-fields, workspace, continuum, extensions,
  workflows, pages, backups, migrations, site-login, renderers, voice(some
  env-fail). 
- **API contract** client+SDK↔server; response-shape contracts; `check-*`. 
- **Migration** ledger + retry + newer-database refusal + fingerprint +
  ordering + schema portability + backup/restore rehearsals (some). 
- **AuthZ** permission boundaries; scope isolation; admin guard; owner; 
  moderation scope; rate limits. 
- **Realtime** delivery + reconnect + rooms + presence + typing + read +
  ordering + re-render + author fields + structural events. 
- **Federation** two-instance probe/pair/trust + relay + inbox/outbox +
  remote community + verification. 
- **E2EE** key lifecycle + recovery + backup + revocation + multi-device +
  group + encrypted attachments + plaintext-refusal. 
- **Responsive + a11y + mobile** sweep + focus + keyboard + names + contrast
  + reduced-motion + 44px + overflow + clipping; no screen-reader live test;
  no pixel screenshot model read. 
- **Performance** layout checks; DB query review; no formal benchmark run in
  Phase 0. 

## Gaps (Phase-0 findings)

1. **Voice runtime** can't run green here; relay reachable host needed; port
   races documented. 
2. **No Playwright/WebDriver** interaction suite; harness + DOM-stub +
   geometry instead; removed checks not re-added. 
3. **No screen-reader** test; no pixel image reading; contrast checks only. 
4. **No real SMTP / object-storage / MySQL runtime** verification. 
5. **Native compile / device**; **Desktop packaging**. 
6. **Member-side appeals + community warnings/appeals/cases/audit UI** are
   backend-only (audit findings); no frontend tests because no frontend. 
7. **Exhaustive per-feature reproduction** in Phase 0 relies on existing test
   coverage + my verified runs; not every backend-only candidate rechecked
   end-to-end. 

## Recommended Phase 1

Restore voice relay test env; add member/community appeals + warnings +
cases + audit UI tests; member-side appeals tests; run MySQL + object +
SMTP verification; Playwright e2e; accessibility + screenshot suite (with
image-capable review); performance benchmarks; Docker CI + scan; run
`npm audit` fixes + re-scan. 
