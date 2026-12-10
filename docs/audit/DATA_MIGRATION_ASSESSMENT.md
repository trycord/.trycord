# Data Migration Assessment

Phase 0. Assessment only; nothing migrated. Target architecture not yet
approved. Requirement from directive: preserve existing API + user data,
reversible, backed up, repeatable, tested on copies, no production run without
explicit approval.

## Requirement check

- **Preserve identifiers** — current `uuid` ids, `servers.id`, `users.id`,
  `channels.id`, `messages.id`, etc.; FKs; recommend preserving ids in any
  migration. 
- **Preserve relationships** — roles, memberships, channels/categories,
  reactions, replies (`thread_root_id`), pins, attachments, friendships,
  case/report linkage, `case_id`, `sourceMessageId`, e2ee session refs. 
- **Ownership** — `author_id`, `reporter_id`, `assigned_admin_id`,
  `owner_id`, `server_members`, `created_by`, `uploader`. 
- **Attachments** — `attachments` + files on disk/object; `profile_media`;
  `server_media`; `workspace_files`; `e2ee_attachments`; `conversation_media`;
  `document_*`. Storage migration (`storage-migrate`, `db:import`) exists for
  some moves; **not** exhaustively verified. 
- **Encryption-related records** — `e2ee_*`, `secrets`, `revoked_tokens`,
  `e2ee_backups`, `e2ee_recovery`. Keys cannot be discarded; E2EE backups +
  recovery key must carry over; sessions may need re-establishment only with
  explicit acceptance. 
- **Permissions** — `roles`, `member_roles`, `*_permission_overrides`, baseline
  roles, owner, platform `admins`. 
- **Moderation history** — `reports`, `moderation_cases`, `case_*`,
  `moderation_actions`, `appeals`, `audit_logs`, `user_restrictions`,
  `server_bans`, `member_notes`, `admin_user_notes`. Append-only chains must
  remain verifiable (`audit.verify`); don't drop historical records. 
- **Historical records** — messages incl. edited/deleted semantics, DM,
  revisions, event logs, search index (rebuildable), `continuum_*`. 
- **Configuration** — `settings`, `instance`, `continuum_keys`, `secrets`,
  env. Secrets never printed. 

## Target schema

No new schema is proposed in Phase 0. If reconstruction proceeds, produce a
field-by-field mapping from each existing table to the target, marking
1:1, transformed, merged, dropped(explicit approval), or unknown. Must keep
SQLite + MySQL export. 

## Conversion

Repeatable migration tooling (`migrations.js` pattern; `db:backup` +
`db:restore` + verifying restore; test against copies). Validation: record
counts per table, PK/FK integrity, orphan checks, per-domain counts, content
checksums for immutable rows, attachment byte verification, permission parity,
audit-chain `verify`, E2EE backup/recovery smoke on a copy. 

## Recovery

`db:backup` snapshot + `db:restore` verify; uploads backup; `.env`/`secrets`
backup; WAL checkpoint. Stop-the-world or staged cutover. Rollback: restore
backup + old image + revert env; keep old impl until verified; close rollback
window deliberately. 

## Cutover

Only after acceptance + explicit approval + rehearsal + backup + parity check
+ route-compat test + E2EE check + rollback ready. **No irreversible production
migration.** 

## Risks

1. Schema is mature + append-only in places; **migrating append-only audit /
   e2ee / revision data incorrectly destroys provability**, not just UX.
2. **E2EE key + backup + multi-device portability** is the hardest; can't
   "just" recreate. 
3. SQLite vs MySQL SQL portability; historical schemas on older DBs;
   `schema_fingerprint`; legacy status normalization (`INVESTIGATING`→
   `UNDER_REVIEW`); `community_memory_revisions` + other migration-added
   tables. 
4. Removed repo changelogs don't affect app data; **append-only `progress.md`
   history retained**. 
5. User said remove historical changelogs + preserve data; these don't
   conflict.
