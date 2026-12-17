# Emberframe workspace architecture

The signed-in app owns one route-level shell. A route selects a workspace
family and width through `resolveWorkspace`. Only chat and community routes
mount the community rail and contextual navigation; Settings uses its own
sidebar. Discovery and Continuum browsing, the template marketplace,
Activities, full profiles and Profile Studio use the open workspace. The
existing administration and developer interfaces own their chrome; Aether
games use the existing independent immersive viewport and mount no app chrome.

A desktop chat can register an inspector without converting it into a
destination. The channel list and inspector can be resized with a pointer
or arrow keys, Home and End. Widths are stored on the device. Narrow channels
show member details in a sheet. Voice rooms resolve the same permitted channel
URL into the voice workspace. A shared connection exposes a return-to-call
link even after leaving that workspace, without a new join attempt.

Quick profiles remain in the current document. “Open full profile” goes to
the bookmarkable Personal Space and browser Back returns to the last
conversation. Existing drafts are not rewritten; the most recent message
anchors are bounded in memory and scoped to the current account and instance.
A reading position can be restored while its anchor is in the fetched window.
Direct links, new-tab modifier clicks, existing permission checks and native
history are unchanged.

Run against a disposable authenticated instance:

    npm --prefix frontend run build
    CHROME_BIN=/path/to/chromium node frontend/scripts/qa/emberframe.cjs
    CHROME_BIN=/path/to/chromium node frontend/scripts/qa/personal-space.cjs
    CHROME_BIN=/path/to/chromium node frontend/scripts/qa/emberglass.cjs

The scripts require `playwright-core`. This release candidate extends
existing functionality; it does not add a generic background game/session
manager, split conversations, detachable windows, cross-device layout sync,
a theme storefront, or new server permissions. Bridge can resume an existing
permitted crew; recently opened titles are not represented as running games.
Only the existing supported Profile Studio components are offered. Browser
emulation is not a substitute for physical device and assistive-technology QA.
