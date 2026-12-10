# Reconstruction Recommendation

Phase 0 output for human review. **No reconstruction started; implementation
freeze still in effect pending explicit approval.**

## Blunt assessment

Trycord is **not** a slop pile. It's a large, mature, internally consistent,
heavily tested product whose architecture (custom registry-driven frameworkless
frontend; thin Express + service + DB backend; custom E2EE; optional Continuum;
self-hosted) is **reasonable**. My verified anti-slop + polish + correctness
work improved it; full green baseline + prod-readiness + container + sweeps +
checks all pass. **Given that, a ground-up reconstruction would mostly create
risk.**

The directive says treat existing app as source of knowledge/functionality/
data, not constraint, and build from ground up *where reasonable*. Whether it
is reasonable depends on actual product pain not shown in repo. 

## Recommendation

**Do NOT** rebuild frontend + backend + database from scratch onto
React/Vite/TypeScript/Nest/Fastify in one move. **Do** consider an incremental
modernisation *if* you can name concrete blockers. Preserve:

- **All API routes + contracts** (`check-api-contract` proves current client+
  SDK parity); 
- **Existing data** (~130 tables; append-only audit; revisioned docs; E2EE
  keys; attachments; community/messaging/moderation; continuum; backups); 
- **Functionality inventory** incl. **Backend-only** capabilities; 
- **E2EE key + backup + multi-device + recovery** compatibility; 
- **Continuum** protocol + signed history + relay + identity; 
- **Self-hosting** simplicity; no mandatory Trycord infra. 

## What would justify reconstruction

1. Concrete verified blockers (perf ceilings measured, hiring constraints,
   framework needs, test debt actually slowing work, not aesthetics). 
2. A **feature-parity target** incl. backend-only + my discovered gaps. 
3. **Data migration rehearsal** on copies incl. E2EE + attachments + append-
   only + permissions + orphans + backups + rollback. 
4. **API compatibility shim** + contract test reuse. 
5. **Crypto review** before touching E2EE. 
6. **Voice + federation + realtime** protocol compatibility. 

## Recommended tracks (incremental, not full rewrite)

**A — Stabilise + verify (fastest value, lowest risk)** *(mostly done; Phase 1
candidates)*
- `npm audit` fix + re-test. 
- Voice relay reachable env + verify. 
- MySQL + SMTP + object-store + backup/restore verification. 
- Voice test robustness (port races); Native compile + desktop package. 
- Security review + history scan; rotate token; CSRF verify; E2EE review. 
- Browser-driver interaction + a11y + screenshot + perf. 

**B — Complete backend-only features (high user value, low architecture risk)**
- **Member-side appeals** (frontend for `POST /api/appeals`, `myAppeals`,
  `eligibleAppeals`, `submitAppeal`, `listMine`, `listEligible`); 
- **Community warnings** (`warnMember`, `liftMemberWarning`,
  `moderationWarnings`, `COMMUNITY_WARNING`, UI); 
- **Community appeals** (`moderationAppeals`, `updateAppealStatus`, `decideAppeal`,
  `addAppealNote`, `listAppeals`, `listEligible`, `listMine`, member link); 
- **Community cases** (`moderationCases`, `moderationCase`, `updateModerationCase`,
  `addCaseNote`, `addCaseEvidence`, `cases`, `events`, `evidence`, `notes`,
  `audit`, `history`, `members`); 
- **Community moderation settings** (`get/setModerationSettings`); 
- **Community audit + history + member dossier**; 
- **Session revoke-others/all**; 
- **Per-community notification prefs**; 
- **DM invites accept/decline/cancel** + **DM pin** verification; 
- **Admin ops** `adminCases`, `adminUpdateCase`, `adminAddCase*`, `adminWarnUser`,
  `adminRestrictUser`, `adminUserActions`, `adminUpdateAppealStatus`, 
  `updateAnnouncement`, `mailValidate`, `test/save/clear/rollback/apply
  DatabaseConfig`, `updateVoiceSettings`, `resetVoiceSetting`, `pageBlocks`,
  `create/update/deletePageBlock`, `comparePageRevisions`, `activity`,
  `memberNote`, `exportTheme`, `notifyInvite`, `discoverServer`, etc. 
- Keep my added **community reports queue + Community Memory** + **mobile
  parity**. 

**C — Selective frontend + CSS polish** *(done core; Phase 1 remainder)*
- Prune orphan selectors + truly unused API wrappers (verify external
  consumers first). 
- Exhaustive light-theme contrast + screenshot + reduced-motion + keyboard +
  screen-reader + mobile real-device. 
- Motion audit (mine added purposeful short motion + reduced-motion; verify
  nothing noisy). 

**D — Housekeeping**
- Remove `GITIGNORETHIS-REQUIREMENTS.md` duplicate if unneeded. 
- Clean `progress.md` old append-only version noise only if you want to break
  append-only convention. 
- Keep `docs/`, `SECURITY`, `CONTRIBUTING`, Docker accurate; restore any
  removed changelog items only if wanted. 

## Phase 1 asks

1. **Confirm replacement strategy** for my replaced remote `main`** vs.
   restore `backup-remote-main` / merge.** 
2. Confirm reconstruction scope = A/B/C/D tracks vs. anything truly requiring
   full rewrite. 
3. Confirm hard requirements beyond repo (deployment scale, DB, offline,
   mobile packaging, voice, E2EE, federation, compliance, licensing, visual
   brand). 

**Stop. Await explicit approval.**
