# Technical Debt

Phase 0. Honest inventory; no rewrite claimed; nothing removed in Phase 0
beyond prior verified cleanups. Severity marked.

## Corrections already made this session (verified)

- Fixed extension backwards-compatibility regression from RC1 version bump.
- Fixed Windows cross-platform test path bugs. 
- Fixed two harness measurement false-positives (+one scan legitimately). 
- Fixed `.stage` grid blank-desk; `--context-w`, removed `!important`. 
- Mobile 44px touch targets; desktop 24px; overflow; avatar/icon. 
- Motion + reduced-motion. 
- Removed orphan `conversation-browser` + rule. 
- Public a11y + mobile + overflow + copy + stale `seed`/`demo` + version +
  headings + `sr-only`. 
- Version sync `trycord-desktop`; SDK lock license; kilo.jsonc duplicates. 
- **Removed historical changelogs** (`CHANGES`,`reports`,`docs/release`,
  `V10-AUDIT-REPORT`); kept `progress.md`, public `/changelog`. 
- **Added** community moderation queue + community memory (desktop + mobile);
  mobile parity. 

## Remaining debt (ranked)

### High value / low risk
1. **Backend dep `npm audit` fixes** (6 fixable; re-test). 
2. **Sync `docs/` vs reality** spot-checks; `docs/verification-matrix` /
   `docs/architecture` references; my Phase 0 found some stale; append-only
   `progress.md` history retained. 
3. **Prune orphan CSS + `Api.*`** — accurate scan shows **70 unused `Api.*`
   wrappers**; verify which are truly backend-only vs reserved public API vs
   missed calls before removing (my earlier claim "no unused" was too broad). 
4. **Backend-only feature completion** (see FEATURE_INVENTORY): community
   warnings + appeals + cases + audit + settings; member-side appeals; DM
   invites; DM pin? session revoke-others/all; per-community notifications;
   admin case + DB-admin + announcement + voice + page-block + revision
   ops; `mailValidate`; `exportTheme`, etc. 
5. **`GITIGNORETHIS-REQUIREMENTS.md`** tracked duplicate + `.gitignore` it
   or remove after confirming no consumers. 
6. **`docs/release/3.0` removal impact** on external links verify. 

### Architecture debt
- **Custom frameworkless app** — coherent + deliberate, but Phase 0 noted
  directive suggests React/Vite/TS; **not justified to rebuild**; verify
  pain points. 
- `progress.md` **append-only + contradictory old version numbers**; required
  record, not trivial to clean; don't rewrite shared history. 
- Voice subsystem environmental + complexity; test robustness re: port
  races. 
- E2EE **cryptographic review** not done; don't invent; verify vendored
  `noble-curves` version + protocol review. 
- **Mobile renderer duplication** intentional boundary; not slop. 
- **Generated CSS** committed; rebuild + check in CI. 

### Quality / safety
- CSRF verification. 
- Secret history scan. 
- `docs/audit/LICENSING` refresh. 
- `npm audit` recurring CI. 
- `MySQL` runtime test + object store + SMTP + voice + native + packaging. 
- **Screen-reader + pixel + interaction e2e**. 
- **Memory: append-only revision** `community_memory_revisions` currently
  stores prior state on edit; verify retention. 

## Explicitly NOT debt / not removing
- Features because design differs. 
- Historical `progress.md`. 
- Public `/changelog`. 
- Established API routes. 
- E2EE + federation opt-in features. 
- **Native + desktop wrappers** independent. 
