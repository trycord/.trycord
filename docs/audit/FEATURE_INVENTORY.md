# Feature Inventory

Phase 0 feature-discovery. Statuses: **Complete** (end-to-end + tested),
**Partial**, **Broken**, **Backend-only**, **Frontend-only**, **Orphaned**,
**Missing**, **Unknown**. Everything below was traced at least to its layer;
"Complete" requires verification I actually ran. The full per-route map is
`API_ROUTE_CATALOGUE.md`; per-feature tracing in `FEATURE_TRACEABILITY_MATRIX.md`.
Global suites + real-browser sweep + renderer checks pass. **Not** every
feature's runtime was reproduced in isolation in Phase 0.

## Identity & accounts
| Feature | Status | Notes |
|---|---|---|
| Registration | Complete | `auth.register`, legal acceptance versions, verification flags; tested |
| Login / logout | Complete | session token per instance origin; `auth`; `logout`; sign-out confirm |
| Password change | Complete | server revokes others + re-issues current |
| Account recovery (email) | Complete (email env permitting) | `password_resets`, `recovery`, mail; tested; `MAIL_MODE=log` |
| Email verification | Complete (email env permitting) | `email_verifications`, `auth.requireVerified`; tested |
| Two-factor (TOTP) | Complete | enrol/verify/recovery; `twofactor`, `twoStep`; tested |
| Sessions / device mgmt | Complete | list + revoke one; `sessions`, `user_sessions`, `revoked_tokens`; tested |
| Session revoke others/all | **Backend-only** | `Api.revokeOthers`, `Api.revokeAllSessions`, `POST /api/auth/sessions/revoke-others|all`; password change revokes all; no UI button |
| Account settings / profile | Complete | bio, status, avatar, banner, display name; `profileMedia`; fixed pfp |
| Account deletion | Complete | request + cancel? `accountDeletion`, `deletionStatus` API wrapper exists **Backend-only listing**; admin `adminGdpr`; tested erasure |

## Social
| Feature | Status | Notes |
|---|---|---|
| User profiles | Complete | `/users/:id` desktop + mobile; actions; tested |
| Friends + requests | Complete | add/accept/decline/remove; `friends`, `friend_requests`, `friendships`; tested |
| Blocking | Complete | `user_blocks`; `Api.block`; tested |
| Presence | Complete | `presence`, status/dnd; tested |
| Discovery / find people | Complete | `Api.searchUsers`, `discover`; tested |
| Social interactions (reactions/messages to friends) | Complete | |

## Messaging
| Feature | Status | Notes |
|---|---|---|
| DM 1:1 + group | Complete | `dm_conversations`, `dm_members`, `dm_messages`; create/rename/members; tested |
| History paging | Complete | cursors; history mappers carry author+avatar |
| Edit / delete | Complete | author + `MANAGE_MESSAGES` server checks; tested |
| Reactions | Complete | emoji incl. custom; `reactions`, `dm_reactions`; tested |
| Reply + threads | Complete | `thread_root_id`, `threads`; tested |
| Mentions | Complete | `mentions`, autocomplete; tested |
| Pins | Complete | `pinned_messages`, `dm_pins`; tested; `pinDm` API **Backend-only**? pin for community + DM pin backend; check `pinDm` unused on client → **Backend-only for DM pin** |
| DM invites | **Backend-only** | `dm_invites`; `dmInvites`, `acceptDmInvite`, `declineDmInvite`, `cancelDmInvite`; no member UI |
| Read state / unread | Complete | `channel_read_cursors`, `dm_read`, notifications; tested |
| Typing indicators | Complete | ws; tested |
| Attachments + uploads | Complete | upload + adoption; `mime`, size; drop/paste; attachment delete; tested; drop-to-send |
| E2EE | Complete (protocol; env-independent) | X3DH + ratchet + multi-device + recovery + group + encrypted attachments; `tests/e2ee`, `integration/e2ee-messaging`; **crypto soundness needs expert review** |
| Search | Complete | `message_search_words`, filters, saved + history; permission-filtered; tested |
| Templates / saved | Complete | `message_templates`; `saved_*`; `collections`; `saved-search` |
| Message delivery/recovery | Complete | persist + realtime re-render; reconnect; tested |

## Communities
| Feature | Status | Notes |
|---|---|---|
| Create / discover / join / leave | Complete | invites + join code + public; tested |
| Membership + roles | Complete | `server_members`, `roles`, `member_roles`, `memberName`, baseline; tested |
| Roles + permissions (17) | Complete | `permissions`, `requirePerm`, `requireAnyPerm`, `effective*`, overrides; tested |
| Channels + categories + order | Complete | `channels`, `categories`, reorder; tested |
| Channel permissions + overrides | Complete | `channel_permission_overrides`, `category_permission_overrides`, `visibleChannel`; tested |
| Invites | Complete | `invites`, chosen/rolled codes, max uses, expiry; tested |
| Community settings | Complete | overview/appearance/emojis/rules/onboarding/voice + `MANAGE_*`; tested |
| Community memory | **Complete (added)** | `community_memory_entries/revisions`, `MEMORIZE`; desktop + mobile + revisions + edit; tested |
| Community moderation queue | **Complete for reports (added); Partial overall** | reports + evidence + notes + investigate/uphold/dismiss; `MANAGE_REPORTS`; desktop + mobile; tested. **Not** warnings/appeals/cases/audit/settings |
| Community warnings | **Backend-only** | `moderation_warnings`, `warnMember`, `liftMemberWarning`, `moderationWarnings`, `COMMUNITY_WARNING`, `overview.activeWarnings`; no UI |
| Community appeals | **Backend-only** | community `moderation/appeals`, `moderationAppeal`, `updateAppealStatus`, `addAppealNote`, `listAppeals`, `decideAppeal`, `eligibleAppeals`(platform member), `submitAppeal`, `listMine`, `listEligible`, member `POST /api/appeals`; **member + community appeal UI not built** (platform admin appeals UI exists) |
| Moderation cases (community) | **Backend-only** | `moderation/cases`, `moderationCases`, `moderationCase`, `updateModerationCase`, `addModerationCaseNote`, `addModerationCaseEvidence`, `cases.*`. Platform admin uses `adminCase`. My queue shows linked case notes/evidence on report detail but no standalone cases screen |
| Moderation history/audit (community) | **Backend-only** | `moderation/history`, `moderation/audit`, `moderationMember`, `moderationHistory`, `moderationAudit`, `moderation/members/:userId`; platform `adminAudit` exists, community audit not surfaced |
| Moderation settings (community) | **Backend-only** | `GET/PATCH moderation/settings`, `moderationSettings`, `setModerationSettings`, `getModerationSettings`, `setModerationSettings`; requires `MANAGE_SERVER`; no UI |
| Moderation overview counts | **Partial** | `moderationOverview`; my queue shows openReports/openCases/openAppeals/activeWarnings; other fields `activeBans/activeTimeouts/settings` available |
| Onboarding | Complete | `community_onboarding*`, welcome, rules acceptance; tested |
| Analytics | Complete | `analyticsSection`, `GET moderation/analytics?`, `services/analytics`, counts; tested renders; depth **partial** |
| Integrations / webhooks / apps | Complete | `webhooks`, `bot_applications`, `bot_commands`, `webhook_deliveries`, `check`, `integrationsSection`; tested |
| Theme / emoji | Complete | `themes`, `emojis`, community + personal, export/import; tested |
| Federated communities | Complete (Continuum optional) | `continuum`, `federated.community`, remote; tested two-instance |

## Voice & realtime
| Feature | Status | Notes |
|---|---|---|
| Voice rooms + presence + participants | Complete (code); **runtime env-unverified** | `voice`, `voice-mesh`, `voiceSession`, `voice_provider_sessions`, `CONNECT`, `MUTE_MEMBERS`, `MOVE_MEMBERS`; tests env-fail on relay |
| Voice screen sharing | Partial | `VOICE_VIDEO_SCREEN_SHARING`, `STREAM`, `voiceScreen`, `requestSpeak`, `voiceSpeakRequests`, `requestSpeak`; `requestSpeak` API **Backend-only**? `requestSpeak` unused; runtime unverified; `voiceScreen` passed to relay by voiceSession? verify in Phase 1 |
| Video camera | Partial | `VIDEO` perm; `voiceScreen`/mesh; runtime unverified |
| Stage channels | Partial | `VOICE_VIDEO_STAGE_CHANNELS`, `voiceSpeakRequests`, `requestSpeak`, `stage`; runtime unverified |
| Audio controls / device selection | Complete (code) | mic/cam/screen; `voiceSession`; `muted`; runtime unverified |
| Connection recovery | Complete (code) | voice mesh reconnect; runtime unverified |

## Notifications & discovery
| Feature | Status | Notes |
|---|---|---|
| Notifications + inbox | Complete | `notifications`, `notification_prefs`, `activity` API **Backend-only `activity`**; inbox reading+mark; `notificationPrefs`/`setNotificationPrefs` **Backend-only per-community prefs**; push `push_devices`; tested |
| Notification preferences | Partial | instance `notificationPrefs`? per-community API unused; user `wellbeing` + muted + `notification_prefs`; `notificationPrefs` server + api wrapper not called |

## Moderation & Trust & Safety (platform + member + community)
| Feature | Status | Notes |
|---|---|---|
| Member reports (all targets) | Complete | snapshot + case; report dialogs in message/user/community/dm/attachment; `POST /api/reports`, `GET mine`; tested |
| Platform admin queue + cases + evidence + notes + appeals + audit + GDPR + restrictions + enforcement + history + audit-chain verify | Complete | `adminSurfaces`, `admin*`; tested |
| Admin case ops `adminCases/adminUpdateCase/adminAddCase*` | **Backend-only** | `adminCase` used; plural `adminCases`, `adminUpdateCase`, `adminAddCaseNote`, `adminAddCaseEvidence`, `adminUpdateAppealStatus` unused; `adminWarnUser`, `adminRestrictUser`, `adminUserActions` unused while `adminEnforce`/`adminLift`/`adminRestrict?`... admin uses `adminEnforceUser`/`adminLiftUser`; verify |
| `memberNote` API `GET` member note | **Backend-only** | `Api.memberNote`; `memberNote` used `setMemberNote`,`deleteMemberNote`,`memberNotes`; `memberNote` getter unused |
| `notifyInvite` | **Backend-only?** | `Api.notifyInvite`, `POST invites.notify`; community invites may cover; verify Phase 1 |

## Administration
| Feature | Status | Notes |
|---|---|---|
| Installation settings | Complete | catalogue + types + sources + `writesOnSave` + `TRYCORD_ENV_AUTHORITY` + confirm + secrets vault + `.env` writer + concurrency; tested |
| Database admin + backup + restore + diagnostics + migrations + providers + mail + incidents + pages + announcements + localisation + themes + voice + retention + status-monitor | Complete/Partial | `adminInfra`, `adminCfg`, `adminPages`, `adminIncidents`, `adminMail`, ...; tested renders; runtime per-subsystem varies |
| **DB admin write ops (`testDatabaseConfig`,`saveDatabaseConfig`,`clearDatabaseConfig`,`rollbackDatabaseConfig`,`applyDatabaseConfig`)** | **Backend-only / verify** | API wrappers exist; not called in scan; separate `adminDatabase` uses read + `testDatabaseConfig`? verify Phase 1 |
| **Mail validate (`mailValidate`)** | **Backend-only** | API wrapper; `adminMail` uses test send? verify Phase 1 |
| **Announcement edit (`updateAnnouncement`)** | **Backend-only** | `Api.updateAnnouncement`, `PATCH admin/announcements/:id`; `adminAnnouncements` may only create/delete/toggle; verify Phase 1 |
| **Voice admin `updateVoiceSettings`,`resetVoiceSetting`** | **Backend-only** | `Api.updateVoiceSettings`,`resetVoiceSetting`,`PUT/PATCH admin/voice/settings`, `DELETE admin/voice/settings/:key`; `adminVoice` uses `setVoiceSettings`? verify Phase 1 |

## Pages admin
`adminPages`; `pages`; `page_blocks`; `page_revisions`; compare? `comparePageRevisions` **Backend-only**; `pageBlocks`,`createPageBlock`,`updatePageBlock`,`deletePageBlock` **Backend-only** (blocks editing via `pageBlocks` service + admin `page-editor`? verify); publish/revision/conflict tested. 

## Extensions, developer, API
| Feature | Status | Notes |
|---|---|---|
| API keys + apps + webhooks + scopes + docs + SDK + events + OpenAPI | Complete | `developer`, `apiKeys`, `bots`, `docs/api`; SDK `trycord-botjs`; `check-api-contract`; tested |
| Extensions + workflows + capabilities + sandbox + policy + registry + storage + packages + backwards-compat (fixed) | Complete | `services/extensions`, `workflows`; `EXTENSION_API*`; tested |
| Themes package import/export + theme packages + activations | Complete | `themes`, `exportTheme` API **Backend-only**; `theme` API **Backend-only** while `themes`/`applyTheme`/`exportTheme`... verify Phase 1 |

## Infrastructure & operations
Self-hosting (npm + Docker + compose + env + nginx + reverse proxy + TLS
guidance + backups + restore + retention + updates + health + diagnostics +
logging + monitoring + mail + storage + incident + localisation + audit),
single-server, no Kubernetes. **Voice + E2EE + native + packaging runtime
caveats** as elsewhere. 

## Appearance
Light/dark/system; glass; density; accents; custom colours; backgrounds;
theme editor; community themes; import/export; reduced motion; per-user prefs.
**Unknown exhaustive per-token audit.**
