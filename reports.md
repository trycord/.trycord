# Trycord Audit Report

**Date:** 2026-11-08
**Status:** Ongoing Audit

---

## Executive Summary

The codebase shows a solid foundation with:
- ✅ Frontend tests: 619 passing, 0 failing
- ✅ Site sign-in workstream: Implemented and verified
- ⚠️ Backend integration tests: Several failures detected
- 🔴 Several high-priority issues identified

---

## TO FIX — work in progress (halted 2026-11-08)

**RESOLVED 2026-11-09.** The blocking test failure and the P0 admin enforcement UI are both done — see the P0 completion note below. Remaining open items are the P1/P2 sections further down.

**Blocking issue:** `backend/tests/integration/moderation-flow.test.js` — subtest *"a suspended community is inaccessible to members and restorable by the platform"* (line 249) fails. After the platform admin lifts a suspension (`POST /api/admin/servers/:id/lift`), the member's `GET /api/servers/:id/channels` returns `403 NOT_A_MEMBER` instead of `200`. **Expected rule: members stay in a suspended community; only a *removed* community loses members.**

**Already fixed this session (suite re-run: 9/11 pass — the one real failure is this subtest, plus its parent aggregate):**
- `backend/src/util.js` line 74 — `visibleChannel` now blocks only `enforcement_state === 'removed'`, not any enforcement state, so a lifted community resolves again.
- `backend/tests/integration/moderation-flow.test.js` — three test-side property mismatches: case events use `kind` not `type` (`REPORT_FILED`, `COMMUNITY_BAN`); audit verify returns `valid` not `ok`.

**Next steps:**
1. Trace `GET /api/servers/:id/channels` in `backend/src/routes/servers.js` — find what returns `NOT_A_MEMBER` ("you are not a member of this server") *after* the lift; `visibleChannel` is not on this path.
2. Check the access chain (`resolveServer` — per `memberships.js:192-194`, "Existing members are handled by the access chain") for an overly broad `enforcement_state` check.
3. Confirm nothing deletes `server_members` rows on suspension (`grep server_members backend/src/services/enforcement.js` currently returns nothing).
4. Re-run: `cd backend && node --test tests/integration/moderation-flow.test.js` — target 11/11.

**Resolution (2026-11-09):**
- Root cause found: not the access chain — the moderation-flow test's earlier subtest has the **owner ban the member** from the community, and `memberships.ban()` calls `removeMembership()` (deleting the `server_members` row). `unban()` — including the appeal-approval path in `trustsafety.js:790` — deleted the ban but never restored the membership, so an overturned ban left the person outside with no invitation. Fixed in `backend/src/services/memberships.js`: lifting a community ban now re-inserts the member inside the same transaction (only if absent; roles stay removed — an operator grants those back on purpose).
- `moderation-flow.test.js`: **11/11 pass**. All three suites now green: frontend 619/619, backend integration 312/312.

---

## P0 COMPLETE — Admin enforcement UI (2026-11-09)

**Objective:** From the admin dashboard, an administrator can actually enforce against communities — the Communities page was a read-only list.

**What exists now** (`frontend/js/features/adminSurfaces.js`, rebuilt `adminCommunities()`):
- **Row actions menu** per community (and right-click): *Suspend for one day*, *Suspend permanently*, *Remove the community*, plus *Lift the suspension* while a suspension stands and *Restore the community* while a removal stands — the menu never offers an action the server would refuse.
- **Reason dialog** for every decision: the server requires a reason (audit chain + the owner is notified), so the console asks for real words instead of filing a canned line. Backing out sends nothing.
- **Inspector record** on row click: facts (status/members/channels/owner), the standing enforcement with its reason and expiry, the actions history, and the same decisions as buttons.
- **Search + Enforced filter** on the list (server supports `q` and `state=ENFORCED`); enforced communities show a chip and a shield icon.
- Correct field contracts read from the server (`enforcementState`, `memberCount`, `openReportCount` — the old UI read a nonexistent `s.suspended`).

**Server-side fixes made alongside:**
- `backend/src/services/memberships.js` — lifted community bans restore the member (above).
- `backend/src/util.js` — `visibleChannel` blocks only `removed` communities, not lifted suspensions.
- `backend/src/services/continuum/moderation.js` — restored the missing `now` import a previous refactor removed (three latent `ReferenceError` paths; the static name scanner `check-backend-names.mjs` now reports clean).
- `backend/src/routes/demo.js` — `const { db } = require('../db')` destructured a name the db module does not export (`undefined`); fixed to the plain import every other route uses.

**Verification (all actually executed):**
- New contract suite `backend/tests/integration/admin-community-enforcement.test.js` — **11/11 pass**: the four decisions end-to-end on an isolated instance, member reachability before/through/after each state, the server's refusals (no reason, removal without `confirm`, lift with nothing standing), the list field names the console reads, the Enforced filter, and audit-chain verification naming every action. Plus a dedicated regression: an approved appeal hands the banned member their place back without an invitation.
- `cd backend && node --test tests/integration/` — **312 passed, 0 failed**.
- `cd frontend && node --test "tests/**/*.test.js"` — **619 passed, 0 failed** (accessibility: every button named; style contract: no invented class names).
- `node scripts/check-backend-names.mjs` — clean, 316 modules.
- Live: `pm2 restart trycord-api --update-env` → `/`, `/app`, and the modified `adminSurfaces.js` all serve `200`; no new startup failures (the historical crash-loop lines in the error log predate this session and trace to an old `demo.js` revision).

**Known environment note (not a code bug):** the API log shows `refused origin http://192.168.1.146:9971 (not matched by CLIENT_ORIGIN)` — a LAN client is being refused by the origin allowlist. Deployment config matter (`CLIENT_ORIGIN` in `backend/.env`), left to the operator.

---

## Highest Priority Issues

### 1. Backend Integration Test Failures (P0)

**Location:** `backend/tests/integration/moderation-flow.test.js`

**Failures Found:**
- Line 37: Backend names test failing (1 !== 0)
- Line 48: Report freezing test failing
- Line 73: Report case event missing
- Line 90: Community action case event missing
- Line 249: Suspended community accessibility test failing (403 vs 200)
- Line 272: Audit chain verification failing

**Impact:** Critical - Moderation workflow is not working correctly

**Recommended Fix:**
1. Examine the moderation-flow test failures
2. Fix the backend moderation logic
3. Ensure report freezing, community actions, and audit chains work correctly
4. Verify suspended communities are inaccessible to members

---

### 2. Missing Messaging Test Coverage (P1)

**Location:** `backend/tests/integration/`

**Issue:** No dedicated integration tests for messaging API

**Missing Tests:**
- Message composition and sending
- Message retrieval and rendering
- Message editing and deletion
- Thread and reply functionality
- Attachment handling
- Reaction handling
- Search functionality
- Unread message tracking

**Impact:** High - Core messaging functionality not verified

**Recommended Fix:**
1. Create comprehensive messaging integration tests
2. Test message CRUD operations
3. Test thread and reply workflows
4. Test attachment upload and display
5. Test message search and retrieval
6. Test read receipts and unread tracking

---

### 3. DM Conversation API Implementation (P1)

**Location:** `frontend/js/messaging/conversation-browser.js`

**Issues Found:**
- Line 84: API call to `/api/dms` exists in `packages/api.js`
- Lines 155-158: `markConversationAsRead()` calls endpoint that may not exist
- Line 240: Same endpoint call in `onConversationsUpdate`

**Question:** Does `/api/dms/:id/read` endpoint actually exist?

**Impact:** Medium - DM conversation reading may not work

**Recommended Fix:**
1. Verify `/api/dms/:id/read` endpoint exists in backend
2. If missing, create the endpoint
3. Test DM conversation list and read receipts
4. Verify real-time DM updates

---

### 4. Real-time WebSocket Connection (P1)

**Location:** `frontend/packages/realtime.js` and `backend/src/ws/`

**Issue:** Not verified in current session

**Missing Verification:**
- WebSocket connection establishment
- Message delivery notifications
- Typing indicators
- Presence updates
- Read receipts
- Reconnection behavior

**Impact:** High - Real-time features are core to the platform

**Recommended Fix:**
1. Test WebSocket connection in isolated instance
2. Verify message delivery through WebSocket
3. Test typing indicators
4. Test presence updates
5. Test reconnection and message replay

---

### 5. Attachment Upload System (P2)

**Location:** `backend/src/routes/messages.js` and `backend/src/services/uploads.js`

**Issues Found:**
- Line 233: `uploads.sanitizeIds()` called but implementation not verified
- Line 372: `uploads.attachToMessage()` called but not tested
- Attachment preview and display not verified

**Impact:** Medium - File sharing is a core feature

**Recommended Fix:**
1. Test attachment upload and validation
2. Test attachment access and security
3. Test attachment previews
4. Test file type and size restrictions
5. Test attachment deletion

---

### 6. Message Edit and Delete Permissions (P1)

**Location:** `backend/src/routes/messages.js`

**Issues Found:**
- Edit permissions (line 98-105): Checks `SEND_MESSAGES` permission
- Delete permissions (not fully visible in snippet): Should check author/admin permissions

**Question:** Are edit and delete permissions working correctly?

**Impact:** High - Message moderation is critical

**Recommended Fix:**
1. Test message editing by author
2. Test message editing by moderators
3. Test message deletion by author
4. Test message deletion by moderators
5. Test message edit history

---

### 7. Message Search Functionality (P2)

**Location:** `backend/src/routes/search.js` and `frontend`

**Issues Found:**
- Search integration not verified
- Search results display not verified
- Search permissions not verified

**Impact:** Medium - Search is a helpful feature but not core

**Recommended Fix:**
1. Test search API endpoint
2. Test search permissions
3. Test search result formatting
4. Test search with filters (time range, author, etc.)
5. Test message indexing

---

### 8. Message Pinning (P2)

**Location:** `backend/src/routes/messages.js`

**Issue:** Pinning functionality exists but not tested

**Missing Verification:**
- Can users pin messages?
- Can moderators pin messages?
- Are pinned messages displayed correctly?
- Can pinned messages be unpinned?

**Impact:** Medium - Pinning helps organize conversations

**Recommended Fix:**
1. Test user message pinning
2. Test moderator message pinning
3. Test pinned message display
4. Test unpinning functionality

---

### 9. Voice and Presence System (P2)

**Location:** `backend/src/routes/voice.js` and `frontend/js/features/voice.js`

**Issue:** Not verified in current session

**Missing Verification:**
- Voice channel joining
- Voice channel leaving
- Participant list updates
- Presence indicators
- Permission checks

**Impact:** High - Voice is a key feature for many users

**Recommended Fix:**
1. Test voice channel join/leave
2. Test participant presence
3. Test permission-based access
4. Test voice disconnect handling

---

### 10. Accessibility Compliance (P3)

**Location:** Various components and frontend tests

**Current Status:** Some accessibility tests pass, but not comprehensive

**Missing Verification:**
- Keyboard navigation
- Screen reader compatibility
- Focus management
- Contrast ratios
- Live regions for updates

**Impact:** Medium - Accessibility is important for broad usability

**Recommended Fix:**
1. Conduct comprehensive accessibility audit
2. Test keyboard-only navigation
3. Test with screen reader
4. Verify all interactive elements are accessible
5. Check ARIA labels and roles

---

## Prioritized Fix List

### Must Fix (P0 - Blocking)
1. ✅ **Backend integration test failures** - Fix moderation workflow
2. ✅ **Regression foundation verification** - Confirm all tests pass

### Should Fix (P1 - Core Features)
3. **Missing messaging test coverage**
4. **Real-time WebSocket verification**
5. **Message edit and delete permissions**

### Could Fix (P2 - Important Features)
6. **DM conversation API**
7. **Attachment upload system**
8. **Message search functionality**
9. **Message pinning**
10. **Voice and presence system**

### Nice to Have (P3 - Improvements)
11. **Accessibility compliance audit**

---

## Next Steps

1. Run full backend test suite to get complete picture
2. Fix P0 issues (backend integration test failures)
3. Implement P1 messaging and real-time tests
4. Verify all core features end-to-end
5. Document verification results
6. Update progress.md with findings

---

## Testing Commands

```bash
# Frontend tests
cd frontend && node --test "tests/**/*.test.js"

# Backend integration tests
cd backend && node --test tests/integration/

# Specific test suites
cd backend && node --test tests/integration/moderation-flow.test.js
cd backend && node --test tests/integration/site-login.test.js
```

---

## Conclusion

Trycord has a solid foundation but needs:
1. Critical bug fixes in moderation workflow
2. Comprehensive messaging and real-time feature testing
3. Better test coverage for core functionality

The most urgent work is completing the P0 fixes to ensure moderation and authentication work correctly, followed by P1 messaging and real-time feature verification.