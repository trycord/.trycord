# Interface evolution: audit and delivery log

Baseline source: stable-track snapshot `8f07a939320909483857abdeb0b80fa37623d54b`. This is a separate development checkout, not a change to the stable candidate or a deployment. No feature in this document is a release announcement. Assessment combines route and source inventory with targeted checks; "present" below means a code path exists, not that every browser or backend configuration passed a live test.

Inventory: 238 tracked files in the modern source tree, 178 legacy/mobile/shared files, 31 public HTML documents, and 58 statically discovered backend route families. The route inventory generates 540 listed declarations, not a count of all dynamically mounted endpoints.

## What to build on

The default web app is React/TypeScript under `frontend/src`, with explicit mounted paths, browser History integration, a registry of lazy routes and route-shaped Suspense fallbacks. The separate vanilla client, mobile compatibility shell and shared `frontend/packages` are still relevant; some production contracts, real-time transports and tests are shared with them. The public HTML/CSS/JS and standalone developer portal are separate entry points. Do not repair a modern gap by routing users into an unrelated legacy screen. Keep one backend contract and retain old bookmarked paths.

Session boot is instance-scoped (`platform/session.ts`, `token.ts`, `config.ts`), with endpoint-aware API helpers and compatibility wrappers; the React state store uses external subscriptions and the transport reconnects through the shared realtime package. Before modifying subscriptions check cleanup on route/account/instance changes and the event/initial-snapshot race. Scope new persisted state by instance and account, and invalidate protected state on revocation/sign-out. Do not persist encrypted draft plaintext.

## Completion matrix

| Area | Present / partial / missing | Next work and acceptance |
| --- | --- | --- |
| Design tokens and shared controls | Present: Ember/Manrope, graphite, CSS tokens, appearance presets, common primitives and overlays. Some overrides are duplicated across base, frosted, responsive, legacy and public styles. | Prefer token-level fixes over replacement; check Solid/Frosted/Custom, light/dark and high contrast on actual pages. |
| Theme Studio V2 | Partial: import/export and preview for a validated four-colour palette, appearance presets, glass, density and contrast preferences. Not the requested component editor, edit history, library or scheduling. | Extend the existing bounded schema. Imported packages must stay data-only; keep trusted local CSS separate and never fetch remote assets merely to preview a theme. |
| Layout Studio | Partial: visibility toggles and CSS breakpoints; missing resize controls and custom preset persistence. | Implement desktop splitters with keyboard and touch alternatives and storage validation first; reject unsafe dimensions, store device overrides. |
| Shell, tabs, split view and history | Partial: rail/column/main workspace, multiple contextual tools and a thread dock; router uses browser history. No unified resource panel, shared tab lifecycle, dual conversation layout or general scroll restoration. | Unify panel ownership before tabs/split view; one active subscription per resource, separate draft and scroll keys, explicit narrow-window fallback. |
| Message rendering and timeline | Partial: shared Timeline, grouped messages and mobile DM bubbles; mention/reaction/reply/attachment affordances, paging, anchor preservation, jump to latest. Missing general display modes and virtualization. | First lock down pagination and live-scroll behavior; record row growth, then preserve IDs, focus and anchors when windowing varying-height messages. |
| Composer | Partial: shared textarea, channel mention completion, file picker, reply/edit and busy/feedback; identity-bound drafts are in memory. | Keep one composer model, add retry/progress against actual capabilities; expanded editor shares state. Never persist encrypted plaintext, never queue fake scheduled or voice sends. |
| Context interactions | Partial: shared Menu and Dialog, mobile context hold, viewport clamping, keyboard arrows and Home/End. No shared nested-menu architecture. Keyboard focus can advance outside the visible menu on short viewports. | Verify and correct focused-item visibility without scrolling the conversation, then use the same menu across entry points rather than adding another system. |
| Atlas | Partial: existing mobile dock, trigger, directional gestures and full dialog with contextual view. Not four expansion states and not the full recents/favorites/actions system. | Build on existing Atlas; keep gestures scoped to dedicated handles, test keyboard, back, safe areas and reduced motion. |
| Command palette and shortcuts | Legacy palette exists under `js/shell/palette.js`; modern shell links to Search, not a unified modern Ctrl/Cmd+K registry. Shortcuts are feature-local. | Port behavior and ranking into one deterministic registry shared with the keyboard reference and mobile Atlas. No duplicate browse/palette state. |
| Inbox and notifications | Partial: modern DM inbox/preference and read-state UI, notification settings, backend notification routes; notification surfaces vary by shell. | Verify server support for each filter, mutation and real-time update before showing controls; snooze and cross-device status require explicit durable contracts. |
| Profile Studio | Partial: real profile editor, avatar/banner, decorations, badges and profile surfaces; global and server profiles have distinct permissions. | Reuse the read components for previews; mark unsaved changes and protect visibility across contexts. |
| Community Studio | Partial: separate branding, media, onboarding and management routes; no cohesive multi-context preview. | Preview without unintended writes or external requests; keep community changes separate from personal appearance. |
| Media viewer | Partial: attachment layout and per-type rendering/download; no common gallery with zoom/touch/navigation lifecycle. | Reuse authenticated/decrypted media resolver, honor expiry and revoke object URLs; no private public-link shortcut. |
| Focus Mode | Not found as the requested reversible timed mode. | Overlay focus state on existing layout and notification policy; do not overwrite saved preferences. |
| Motion | Partial: scattered CSS transitions, preset controls and reduced-motion behavior. | Inventory durations/easings; use tokens for shared interactions and avoid animation-induced layout shift. |
| Loading/error/recovery | Partial: route and conversation skeletons, backend notices, app-level boundary, API errors and sign-in return. | Check per-screen retry and draft preservation; isolate optional panels and preserve navigation during ordinary loads. |
| Accessibility Centre | Partial: visual preferences and contrast/reduced-motion hooks plus existing keyboard/dialog tests. No application-wide WCAG conformance evidence. | Audit to [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/), including focus not obscured, drag alternatives and target size; screen reader and real touch checks are separate from Chromium emulation. |
| Performance and reconnect | Partial: lazy modules, paginated history, shared realtime reconnect; no message virtualization in the current shared timeline (loaded pages append rows). | Benchmark before/after with fixed fixtures, sample points and viewports. Add long-history, large-community, event replay/reconciliation and reconnect checks before performance claims. |
| Connection Centre | Partial: endpoint picker, connection settings and backend availability; no comprehensive trustworthy gateway/pending operation/Continuum panel. | Represent unknown vs disconnected vs reconnecting and report only measured state. |
| Responsive and public consistency | Existing breakpoints, mobile compose/Atlas, shared brand; separate public/auth/app styles still need mapped regression coverage. | Check phone/tablet/desktop/ultrawide, iOS keyboard, screenshots, links and layout shifts. No site reconstruction or updated claims for unfinished features. |

## Sequence and stop conditions

1. Measure the unmodified hosted-style app on a disposable instance, then address reproduced regressions in shared components. Keep the stable candidate and core expansion untouched. No release promotion while critical issues remain.
2. Messaging comes next: cursor/scroll and retries before presentation variants; media viewer after checking authenticated/encrypted lifecycles.
3. Establish contextual panel and layout ownership before tabs, split view or per-surface theme controls.
4. Extend the existing settings/preset systems; build the command registry before expanding Atlas shortcuts and Focus Mode. Confirm backend support before presenting persistent inbox actions.
5. Cross-browser and device checks, permission/recovery cases, public copy, and release sign-off remain independent gates.

## Measurement protocol

Synthetic test accounts and API-seeded DMs on disposable local SQLite, packaged app mounted at `/app`. One DM has 160 variable-length messages and a second has one. Test fresh browser contexts and real in-app navigation at 320, 390, 768, 1440 and 2560 CSS px. Report browser version, samples, first usable history, warm conversation switch, JavaScript resources, loaded/rendered rows, layout shift, Chromium heap and scripted scroll frame intervals. This is a local controlled workload, not RUM, production timing, large-community or physical-device evidence. Record any measurement not yet run rather than substituting a pass.

Reproduce from the repo with the frontend built, backend dependencies installed, Playwright Core on the Node module path, and a Chromium executable:

```sh
CHROME_BIN=/path/to/chrome NODE_PATH=/path/to/qa/node_modules BASELINE_OUT=/tmp/trycord-baseline \
  bash frontend/scripts/qa/run-interface.sh baseline
CHROME_BIN=/path/to/chrome NODE_PATH=/path/to/qa/node_modules \
  bash frontend/scripts/qa/run-interface.sh menu
```

Chromium 159.0.8154.59, three fresh contexts per width. The table shows medians except layout shift (maximum across the three histories). Memory is observed V8 used heap, not whole-process memory.

| Width | Cold history before → after (ms) | Inbox → DM before → after (ms) | Heap before → after (MiB) | Layout shift before → after (max) | Scroll P95 before → after (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 320 | 998 → 922 | 65 → 62 | 14.2 → 14.2 | 0.0021 → 0.0000 | 16.8 → 16.7 |
| 390 | 926 → 964 | 85 → 57 | 14.2 → 14.2 | 0.0000 → 0.0000 | 16.8 → 16.7 |
| 768 | 923 → 928 | 57 → 71 | 16.5 → 14.1 | 0.0008 → 0.0008 | 16.7 → 16.7 |
| 1440 | 919 → 987 | 84 → 108 | 14.5 → 14.5 | 0.0002 → 0.0002 | 16.7 → 16.7 |
| 2560 | 938 → 916 | 79 → 72 | 14.5 → 14.4 | 0.0001 → 0.0001 | 16.7 → 16.7 |

Cold history loaded 648,495 → 648,689 decoded JavaScript resource bytes in this fixture. It rendered 50 message rows initially and 150 after two fetches both before and after; DOM grows with history instead of being windowed. No horizontal overflow or uncaught page error occurred in this sampled flow. Layout shift is an observed entry sum over first-history rendering, not a full-session field CLS metric. These are small local samples; the menu fix does not claim a speed improvement.

## Verified changes

- Shared context menu: in a 1440 × 260 Chromium window, End focused “Delete message” behind the bottom menu edge with no scroll. After the fix, End and Home reveal the focused action by moving only the menu; Escape restores the opener. The focus indicator is visible inside the item box. The fix does not add actions or bypass permissions. Tested via a direct regression and the real packaged DM route. Before/after screenshots use synthetic accounts and messages.
- Production bundle built successfully; a build on its own is not a stability verdict.

Next gate: scroll anchors during incoming messages/pagination and reconnect in the same fixture; then composer failure recovery. Screen readers, real iOS/Android, larger community fixtures, broader public-site performance, and comprehensive WCAG checks remain open. No production rollout or changes to the stable candidate.

## Messaging batch: pagination and reconnect

The packaged client could reconnect to the gateway and receive new broadcasts while silently omitting messages sent during the outage. Forward pagination already existed in both backend APIs; the React client wasn't using it. It now remembers the last visible conversation's sequence checkpoint when the gateway drops and fetches missing rows after reopening. It uses the same server-side permission checks and existing on-device message decoding. Overlapping gateway/HTTP copies are merged by message ID with the live copy preserved. Reopening retains the same scroll behavior instead of replacing the timeline. Long catch-ups are bounded to 250 rows per attempt with a visible continuation/retry action; stale responses never replace the loaded history.

Older history now anchors to a visible message instead of a potentially off-screen first row whose layout can change when author groups merge. The browser test forces a real gateway close, sends genuine messages through the local API, verifies a new broadcast after the connection returns, and checks that the original row stays within two CSS pixels.

```sh
CHROME_BIN=/path/to/chrome NODE_PATH=/path/to/qa/node_modules \
  bash frontend/scripts/qa/run-interface.sh timeline
```

This is forward recovery of newly missed messages, not an event replay protocol for edits, reactions, or deletes that happened completely offline. No real mobile-device or production-network test, encryption-specific reconnect rehearsal, or rollout was done. No changes were required to the wire format or backend.

Verified on the packaged frontend against local SQLite: DMs and channels at 390 and 1440 CSS pixels held the same visible message during paging, live arrival, and reconnect. A desktop DM recovered 55 missed messages across two forward pages, without duplicates. The production build and 415 modern plus 607 legacy frontend tests passed.

## Composer delivery: response lost after saving

Reproduced a duplicate on the mobile DM route: the server saved the message, the browser never received the reply, and manually sending the unchanged draft created a second copy. Trycord already had author- and conversation-scoped submission IDs on its channel and DM APIs. The modern composer now uses a fresh random ID for each text draft submission. Manual retries of the same draft use the same ID even after an in-app round trip. A confirmed send clears only the matching draft; a deliberately repeated, newly composed message gets a new ID. A synchronous local lock prevents a keyboard/form event pair from starting two writes before disabled controls paint.

Account and instance boundaries still clear drafts; the prepared request is not posted if the active account or instance changed. The ID is attached only after the existing encryption adapter prepares the body, and no new plaintext persistence or automatic retry was introduced. The retry ID, like the draft, does not survive reloading the document. This covers top-level text in DMs and channels, not a guarantee of attachment or thread-reply deduplication. No new backend endpoint or migration was needed.

```sh
CHROME_BIN=/path/to/chrome NODE_PATH=/path/to/qa/node_modules \
  bash frontend/scripts/qa/run-interface.sh composer
```

Packaged-browser checks passed on DM and channel routes at 390 and 1440 CSS pixels: two synchronous submits issued one request; a definite rejection preserved the draft; a lost acknowledgement did not auto-resend; an explicit retry after navigation left one persisted message; a deliberately retyped duplicate remained a separate message. The production frontend bundle and all 419 modern frontend tests passed.

## Composer sizing and scroll position

The mobile composer was already capable of growing in recent browsers, but typing could leave the latest message below the viewport. The desktop composer stayed at one row. The shared field now grows with line breaks or wrapping, then scrolls within a height cap that leaves room for the conversation and keeps attachment and Send controls visible. Older webviews without CSS field sizing use a separate measurement field so measuring the draft does not resize the live textarea. Conversation history follows a composer resize only when it was already following the latest message.

Run the packaged-browser check against the disposable local backend:

```sh
CHROME_BIN=/path/to/chrome NODE_PATH=/path/to/qa/node_modules \
  bash frontend/scripts/qa/run-interface.sh sizing
```

Set `QA_COMPOSER_FALLBACK=1` to exercise the measured sizing path in the same browser. Browser checks cover DMs and channels at 390 and 1440 CSS pixels, in-app draft restoration, keyboard access to Send, and preserving an older reading position. A physical phone keyboard and native webviews were not tested.

## Reply recovery, attachment sharing, and keyboard menus

- Thread drafts are isolated by conversation, thread, account and instance. Closing a thread or switching chats does not discard its unsent reply. Drafts remain in tab memory and do not survive a full reload. Reply submission uses the existing server nonce: if a reply is saved but the acknowledgement is lost, retrying the same draft sends no duplicate. Acknowledgements clear only their original draft, including when the thread has been reopened. Thread reads have an explicit retry and temporary connection errors no longer discard a loaded thread.
- Attachment controls show preparation and message submission as separate states. Cancel sharing prevents the message POST if it hasn't started. It does not abort, delete, or roll back an upload already underway. Upload errors are surfaced and users can reselect the file. Once the message POST starts, an unconfirmed delivery is not automatically repeated.
- In message menus, Tab and Shift+Tab now dismiss the menu and move to the next or previous control in one press. Escape restores the opener, and arrow/Home/End still navigate actions without moving the conversation. Releasing a touch hold no longer activates the item under the finger; the next deliberate tap selects the action.

Run the disposable local browser checks with `frontend/scripts/qa/run-interface.sh reply`, `attachment`, `menu`, or `composer`. The messaging browser checks block non-loopback HTTP and WebSocket requests. There is no backend migration. Encrypted transport and on-device screen readers were not independently exercised in these checks.

## Web build identity

Service Status shows the installed web app's product code above its exact
release version, apart from the connected server's reported version. Vite
embeds the product version from `backend/package.json` when it builds the
frontend; the browser doesn't need the API or a second version setting.
Release preparation must bump the canonical version before rebuilding the
web app. A published web client may legitimately be newer than its server.
