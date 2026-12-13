# Trycord frontend route audit

Reviewed the Express mounts and their route declarations against the React
router, visible navigation, API wrappers and relevant classic screens. Run
`node frontend/scripts/audit-route-families.mjs` from the repository root to
rebuild the static inventory, or pass `--json` for the machine-readable view.
The inventory finds 54 router registrations, including the split invite
mounts and the Continuum router, and 510 literal declarations at this revision.
Those are source-level candidates, not 510 missing pages. The script does not
execute routers, expand generated routes, inspect deployment configuration, or
assert that any frontend action works.

## Restored in this pass

| Workflow | Native UI | Stock-server verification |
|---|---|---|
| Community custom emoji | `/server/:id/emojis` and classic settings alias; member gallery, manager upload/remove, shortcode rendering, channel composer picker and custom reactions | Manager uploads, member reads without write controls, real message/reaction display, removal falls back to the original text |
| Community artwork | `/server/:id/settings/branding`; permission-gated icon/banner upload, replacement and confirmed removal | Real banner upload and removal persisted |
| Community onboarding | `/server/:id/settings/onboarding` manager editor, `/server/:id/onboarding` member experience | Manager saves rules/questions; phone member answers a required question and opens a suggested channel |
| Blocked terms | `/server/:id/settings/blocked-terms`; permission-gated add/remove | Harmless test word rejected by the backend, then accepted after confirmed removal |

## Next native gaps

- **Community operations:** Community Memory writes and history (read restored; stock SQLite is missing the revisions table), scoped member notes,
  ownership transfer and export; several integration and moderation controls
  remain in the classic UI or are only partly exposed in React.
- **Instance operations:** public-page editor, provider settings, operator role
  assignments, GDPR decisions, full database/backup actions, and mail
  administration still need native permission-aware workflows. Existing
  incident and status views do not cover those screens.
- **Messaging and member activity:** standard Unicode is still rendered with
  the browser's fonts. A self-hosted emoji asset set, stickers, push-device
  controls and fuller activity/discovery views remain separate. Custom emoji
  are scoped to their community, not silently mapped in private DMs.
- **Federation and voice:** peer/operator management, real cross-instance
  delivery, and outgoing screen sharing remain incomplete or unverified.
  No fake controls were added for missing transport support.
- **Already native, not certified end to end:** major auth/account, search,
  notifications, channels/forums, workspaces, developer, extensions,
  permissions and moderation families have React entry points. That does not
  imply every action in those families has parity.

Authentication callbacks, binaries and media reads, REST gateway/bot
operations, health metadata, voice tickets, and test-only endpoints are not
standalone navigation destinations. Signed or permission-scoped actions remain
server-enforced.
