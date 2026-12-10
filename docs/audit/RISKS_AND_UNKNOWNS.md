# Risks and Unknowns

Phase 0. Separate **verified facts**, **assessed risks**, **assumptions**,
**unknowns**. Nothing here is claimed verified beyond evidence.

## Verified facts
- Builds + full test suites (except documented environmental voice + Native
  + packaging + SMTP + MySQL + object + pixel + screen-reader + production
  checks). 
- 577 routes; ~130 tables; 101 pages; ~317 backend modules; Docker healthy;
  npm start; printed here accurate from scans. 

## Assessed risks (likely; not exploit-tested)
1. Dependency advisories (backend 6; desktop packaging 13; fixable). 
2. Shared-history event: remote `main` was force-rewritten + replaced by me
   on instruction; **backups exist locally + remotely `backup-remote-main`,
   `backup-main-pre-remake`, `prod-polish`.** 
3. **Embedded GitHub token** removed from `.git/config`; **must revoke.** 
4. Historical changelogs removed; check external links. 
5. Reconstruction scope huge; conflicts already encountered; don't blindly
   rewrite. 

## Unknowns (couldn't establish in Phase 0)
- Whether remote `origin/main` `577ed46` restyle + my replacement loses
  remote-only features not in my backups unless restored; remote backup
  preserved `backup-remote-main`. 
- Whether any external integrations rely on removed `docs/release`, `CHANGES`,
  `reports`, `V10`. 
- Whether member/community `appeals`, `warnings`, `cases`, `audit`, `DM`,
  `session`, `pages`, `mail`, `voice`, `admin` backend-only candidates are
  intentional reserved API or true gaps (each needs verify; I listed them
  honestly, not confirmed consumers). 
- Whether per-community `notificationPrefs`, `activity`, `memberNote`,
  `discoverServer`, `notifyInvite`, `pinDm`, `cancelDmInvite`,
  `acceptDmInvite`, `declineDmInvite`, `revokeOthers`, `revokeAllSessions`,
  `deletionStatus`, `cancelDeletion`, `updateAnnouncement`, `updateVoiceSettings`,
  `resetVoiceSetting`, `mailValidate`, `pageBlocks`, `createPageBlock`,
  `updatePageBlock`, `deletePageBlock`, `comparePageRevisions`, `theme`,
  `exportTheme`, `incident`, `federationReport`, `voice*`, `requestSpeak`
  wrappers have external SDK consumers. 
- Whether check-api-contract's 109 calls + 577 routes reflect runtime
  behaviour per route; only client+server presence verified, not every status
  code + response + error + permission + rate-limit + persistence per route.
- **DB live contents** not read; only schema + migration source + test DBs. 
- **Voice** runtime + media + TURN + SFU + browser permissions + NAT + UDP
  reachability unverified. 
- **E2EE** content-vs-metadata matrix not fully documented; **cryptographic
  soundness not re-verified**; `noble-curves` version vs upstream advisory
  unknown. 
- **Native** build + device + packaging. 
- **MySQL** runtime; **S3**; **SMTP**; **S3**; **malware**; **rate-limit
  distributed**; **horizontal scale**. 
- **Secrets-in-history** scan not run; `.gitignore` says historical leak
  fixed but repo history itself not scrubbed in Phase 0. 
- **CSRF**; **CSP** full; **SAST/DAST**; **fuzz**; **load**; **accessibility
  screen reader**; **pixel**; **cross-browser** beyond Chromium harness; 
  **offline/PWA**; **i18n** content completeness; **SSR** none. 
- Whether any code is `abandoned/legacy/orphan` beyond verified removals;
  full dead-code scan limited. 
- Whether `docs/audit/LICENSING` + `SECURITY` stale claims need refresh
  (this Phase 0 doesn't alter them). 

## Assumptions
- Directive's React + Vite + TypeScript targets are *preferences*; Phase 1
  must verify concrete pain before reconstructing. 
- Current verified architecture is a legitimate existing baseline; reconstruction
  scope choice belongs to human review. 
- No production data inspected; no external operator constraints known. 
