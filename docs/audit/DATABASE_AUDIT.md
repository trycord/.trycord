# Database Audit

Read-only. Schema sourced from `backend/src/db/tables/*.js`, `schema.js`,
`migrations.js`. Runtime DB not inspected (isolated; my verification DBs
removed). **~130 tables.**

## Engines

- **SQLite** (`better-sqlite3`) default, `DB_FILE`, WAL sidecars; 
- **MySQL** (`mysql2`), `DB_*`, pool sized against account connection limit;
- shared SQL written for both; `schema.test` asserts column legality + FK
  order + portability. 

## Tables by domain (verified names from baseline + migrations)

**Identity & accounts:** `users`, `admins`, `user_sessions`, `revoked_tokens`,
`password_resets`, `email_verifications`, `totp_*`, `profile_media`,
`privacy_settings`, `wellbeing_settings`, `account_deletion_requests`,
`push_devices`, `revoked tokens`, `session`, `notification_prefs`.
**Friends/social:** `friends`, `friend_requests`, `friendships`, `user_blocks`,
`presence`, `muted_channels`, `saved_*`, `reader_locale_settings`.
**Servers/communities:** `servers`, `channels`, `categories`, `roles`,
`member_roles`, `server_members`, `server_membership_events`, `invites`,
`category_permission_overrides`, `channel_permission_overrides`, `server_bans`,
`server_media`, `emojis`, `blocked_terms`, `community_onboarding*`.
**Messaging:** `messages`, `message_search_words`, `message_embeds`,
`message_templates`, `pinned_messages`, `reactions`, `muted_channels`,
`channel_read_cursors`, `attachments`, `conversation_media`, `dm_conversations`,
`dm_members`, `dm_messages`, `dm_reactions`, `dm_pins`, `dm_invites`,
`community_memory_entries`, `community_memory_revisions` (migration-added).
**Moderation/Trust & Safety:** `reports`, `moderation_cases`, `case_events`,
`case_evidence`, `case_notes`, `moderation_actions`, `appeals`, `member_notes`,
`admin_user_notes`, `user_restrictions`, `audit_logs`, `cross_instance_reports`.
**Continuum:** `continuum_instances`, `continuum_keys`, `continuum_events`,
`continuum_inbox`, `continuum_*`, `continuum_publications`,
`continuum_memberships`, `continuum_communities`, `continuum_relay_*`.
**E2EE:** `e2ee_devices`, `e2ee_prekeys`, `e2ee_sessions`, `e2ee_group_*`,
`e2ee_backups`, `e2ee_attachment*`, `e2ee_keys`.
**Extensions:** `extensions`, `extension_versions`, `extension_grants`,
`extension_storage`, `extension_policy`, `extension_registry_cache`, `bot_*`,
`webhooks`, `webhook_deliveries`.
**Workflows:** `workflows`, `workflow_runs`, `workflow_run_steps`.
**Developer:** `developer_api_keys`, `developer_key_usage`,
`developer_subscriptions`, `bot_applications`, `bot_commands`.
**Workspace:** `spaces`, `space_items`, `documents`, `document_revisions`,
`document_search_words`, `document_comments`, `document_links`, `boards`,
`board_columns`, `cards`, `card_activity`, `card_labels`, `card_links`,
`card_milestones`, `milestones`, `events`, `event_rsvps`, `polls`,
`poll_options`, `poll_votes`, `poll_ballots`, `poll_results`, `workspace_files`.
**Pages:** `pages`, `page_blocks`, `page_revisions`.
**Ops:** `jobs`, `notifications`, `incidents`, `announcements`, `pages`,
`localisation_packs`, `settings`, `schema_migrations`, `schema_fingerprint`,
`voice_provider_sessions`, `collections`, `saved_collections*`, `saved_searches`,
`search_history`, `themes`, `theme_*`, `instance`, `onboarding`. 
(List derived by scanning `CREATE TABLE IF NOT EXISTS`.)

## Fields, types, constraints (sampled + verified, not every column)

- IDs mostly `VARCHAR(64)` primary keys; app `uuid()`; `created_at`/
  `updated_at` VARCHAR(64) timestamps; `seq INTEGER`; `content TEXT`; FK
  `ON DELETE CASCADE` where safe; FKs to `users`, `servers`, `channels`,
  `messages`, `cases`. `NOT NULL`, `UNIQUE`, `PRIMARY KEY`; JSON `metadata`
  stored as text + `parseJson`. 
- `community_memory_entries`: id, server_id, channel_id, title(255),
  body, author_id, source_message_id, revision_count, status
  ('published'/'archived'), created_at, updated_at. `community_memory_revisions`:
  id, entry_id, revision, title, body, author_id, created_at.
- Reports: `target_type`(user/server/message/channel/dm/attachment), `target_
  id`, `target_snapshot`(frozen JSON), `reason`, `category`, `severity`,
  `priority`, `status`(OPEN/UNDER_REVIEW/ASSIGNED/ESCALATED/RESOLVED/
  DISMISSED + legacy INVESTIGATING normalized to UNDER_REVIEW), `case_id`,
  `reporter_id`, `server_id`, `assigned_admin_id`, `resolution`,
  `resolution_note`, `created_at`, `updated_at`, `resolved_at`, `last_activity`.
- Full per-column audit not performed exhaustively in Phase 0. **Unknowns**
  marked; sampled shapes verified against `toPublic` shapers + `migrations`. 

## Migration history

- Versioned `schema_migrations` ledger; sequential `version` + `name`; applied
  at boot; `migrate.js`; `schema_fingerprint`; baseline `CREATE TABLE IF NOT
  EXISTS` no-op on existing DBs; conditional `ADD COLUMN` etc.; repeatability
  tests (`migrations.test.js`); "newer-database refusal"; separate identity;
  `npm run db:backup` + `db:restore` (verified); rollback documented in
  `docs/backups.md`. Current HEAD applies `[migrate] N ... applied`. 

## Data integrity findings

- Historical restore-on-unban gap fixed (`memberships.unban` re-inserts
  membership); roles intentionally not restored.
- Revisioned data: `document_revisions`, `page_revisions`,
  `community_memory_revisions`, `card version`/`document version`
  preconditions + `CONFLICT`. 
- Search index `message_search_words` copies permission columns; `search-index`
  follows writes/edits/deletions + backfill; words deduped + sorted +
  transaction. 
- Append-only audit chain `audit_logs` + `audit.verify`; case events; event
  sourcing in `continuum`. 
- Stale comments in `progress.md` (historical version numbers) flagged.
- `reports.md`/`CHANGES`/`docs/release` historical changelogs removed per
  instruction. 
- DB rows themselves not inspected in this sandbox; no production data read.